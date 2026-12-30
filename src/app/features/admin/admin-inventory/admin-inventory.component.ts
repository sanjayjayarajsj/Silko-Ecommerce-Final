import { Component, DestroyRef, PLATFORM_ID, inject } from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { loadProducts } from '../../../store/products/products.actions';
import { AdminApiService } from '../admin-api.service';
import { AdjustStock, InventoryDto, InventoryAdjustment } from '../admin-api.model';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
interface SavedAdjustment { productId: number; request: AdjustStock; rejected?: boolean; }
@Component({selector:'app-admin-inventory',standalone:true,imports:[FormsModule,DatePipe,RouterLink],
  templateUrl:'./admin-inventory.component.html',styleUrls:['../admin-products/admin-products.component.css','../admin-product-form/admin-product-form.component.css']})
export class AdminInventoryComponent {
  private api=inject(AdminApiService);private auth=inject(AuthService);private toast=inject(ToastService);private store=inject(Store);private destroy=inject(DestroyRef);
  private browser=isPlatformBrowser(inject(PLATFORM_ID));private userId=this.auth.getUserId();private version=this.auth.getSessionVersion();
  private key='silko.inventory-adjust.v1.'+this.userId;private read?:Subscription;
  search=inject(ActivatedRoute).snapshot.queryParamMap.get('search')??'';maxStock:number|null=null;
  items:InventoryDto[]=[];loading=true;error='';page=1;pageSize=10;totalCount=0;totalPages=1;
  selected:InventoryDto|null=null;quantity:number|null=null;reason='';busy=false;pending:SavedAdjustment|null=null;storageError='';
  historyId:number|null=null;history:InventoryAdjustment[]=[];historyLoading=false;historyError='';
  constructor(){
    if(this.browser&&this.userId){
      try{
        const raw=sessionStorage.getItem(this.key);
        if(raw){
          const p=JSON.parse(raw) as SavedAdjustment;
          if(!Number.isInteger(p.productId)||p.productId<1||!p.request||!p.request.adjustmentId||!Number.isInteger(p.request.quantity)||!p.request.quantity||Math.abs(p.request.quantity)>100000||typeof p.request.reason!=='string'||!p.request.reason.trim()||p.request.reason.length>500)throw Error('Invalid saved adjustment.');
          this.pending=p;
        }
      }catch{this.storageError='Cannot read the saved stock adjustment. Check inventory history before trying another.';}
    }
    this.load();
  }
  private active(){return this.browser&&this.userId!==null&&this.userId===this.auth.getUserId()&&this.version===this.auth.getSessionVersion();}
  load(){
    this.read?.unsubscribe();this.loading=true;this.error='';
    this.read=this.api.inventory({search:this.search.trim(),maxStock:this.maxStock??undefined,page:this.page,pageSize:this.pageSize})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:p=>{this.items=p.items;this.totalCount=p.totalCount;this.totalPages=Math.max(1,Math.ceil(p.totalCount/p.pageSize));this.loading=false;},
        error:e=>{this.loading=false;this.error=apiErrorMessage(e);}
      });
  }
  filter(){this.page=1;this.load();}
  goToPage(p:number){if(p>=1&&p<=this.totalPages){this.page=p;this.load();}}
  select(item:InventoryDto){if(!this.pending&&!this.busy){this.selected=item;this.quantity=null;this.reason='';}}
  get valid(){return this.quantity!==null&&Number.isInteger(this.quantity)&&this.quantity!==0&&Math.abs(this.quantity)<=100000&&!!this.reason.trim()&&this.reason.trim().length<=500;}
  private persist(p:SavedAdjustment){sessionStorage.setItem(this.key,JSON.stringify(p));this.pending=p;}
  private clear(){sessionStorage.removeItem(this.key);this.pending=null;this.selected=null;this.quantity=null;this.reason='';}
  adjust(){
    if(!this.active()||this.busy||this.storageError)return;
    try{
      if(!this.pending){
        if(!this.selected||!this.valid)return;
        if(!window.confirm(`Apply stock change of ${this.quantity} to ${this.selected.name}?`))return;
        this.persist({productId:this.selected.productId,request:{adjustmentId:crypto.randomUUID(),quantity:this.quantity!,reason:this.reason.trim()}});
      }
      this.persist({...this.pending!,rejected:false});
    }catch{this.storageError='Could not save the adjustment ID. No new adjustment was sent.';return;}
    const attempt=this.pending!;this.busy=true;
    this.api.adjustStock(attempt.productId,attempt.request).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:result=>{
        if(!this.active())return;this.busy=false;
        if(result.adjustmentId.toLowerCase()!==attempt.request.adjustmentId.toLowerCase()||result.productId!==attempt.productId){this.toast.show('Unexpected adjustment response. Check history.');return;}
        try{this.clear();}catch{this.storageError='Adjustment applied; could not clear the saved attempt. Check history.';}
        this.toast.show('Stock adjusted: '+result.previousStock+' → '+result.newStock);this.store.dispatch(loadProducts());this.load();this.showHistory(attempt.productId);
      },
      error:e=>{
        if(!this.active())return;this.busy=false;this.toast.show(apiErrorMessage(e));
        if(e instanceof HttpErrorResponse&&[400,409].includes(e.status)){
          try{this.persist({...attempt,rejected:true});}catch{this.storageError='Could not update saved adjustment.';}
        }
        this.load();this.showHistory(attempt.productId);
      }
    });
  }
  showHistory(id:number){
    this.historyId=id;this.historyLoading=true;this.historyError='';this.history=[];
    this.api.inventoryHistory(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:items=>{if(this.historyId!==id)return;this.history=items;this.historyLoading=false;},
      error:e=>{if(this.historyId!==id)return;this.historyError=apiErrorMessage(e);this.historyLoading=false;}
    });
  }
  // Verify the authoritative history before dropping an attempt. Ambiguous failures
  // with no matching record keep the ID; only a definite 400/409 can be reset.
  checkAttempt(){
    if(!this.active()||!this.pending||this.busy)return;
    const attempt=this.pending;this.busy=true;
    this.api.inventoryHistory(attempt.productId).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:items=>{
        if(!this.active())return;this.busy=false;this.historyId=attempt.productId;this.history=items;this.historyError='';this.historyLoading=false;
        const match=items.find(i=>i.adjustmentId.toLowerCase()===attempt.request.adjustmentId.toLowerCase());
        if(match){
          if(match.productId!==attempt.productId||match.quantityChanged!==attempt.request.quantity||match.reason!==attempt.request.reason){this.toast.show('Adjustment ID differs from the saved request. Review manually.');return;}
          try{this.clear();}catch{this.storageError='Could not clear the saved adjustment.';}
          this.toast.show('Adjustment already recorded.');this.load();this.store.dispatch(loadProducts());
        }else if(attempt.rejected&&window.confirm('This adjustment was rejected and is absent from history. Start a new adjustment?')){
          try{this.clear();}catch{this.storageError='Could not clear the saved adjustment.';}
        }else{this.toast.show('No matching adjustment found. Retry the same saved request.');}
      },error:e=>{this.busy=false;this.toast.show(apiErrorMessage(e));}
    });
  }
}
