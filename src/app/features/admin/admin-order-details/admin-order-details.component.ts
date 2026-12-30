import { Component, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminApiService } from '../admin-api.service';
import { AdminOrder, canAdminCancel, canAdminDeliver, canAdminShip } from '../admin-api.model';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { PRODUCT_IMAGE_PLACEHOLDER, handleImageError } from '../../../shared/image-fallback';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';
type Action='ship'|'deliver'|'cancel'|'approve'|'reject'|'receive';
@Component({selector:'app-admin-order-details',standalone:true,imports:[FormsModule,DatePipe,CurrencyPipe,RouterLink,ConfirmationDialogComponent],
  templateUrl:'./admin-order-details.component.html',styleUrl:'./admin-order-details.component.css'})
export class AdminOrderDetailsComponent {
  private route=inject(ActivatedRoute);private router=inject(Router);private api=inject(AdminApiService);
  private toast=inject(ToastService);private destroy=inject(DestroyRef);
  private id=Number(this.route.snapshot.paramMap.get('id'));
  order:AdminOrder|null=null;loading=true;error='';busy=false;target:Action|null=null;
  cashCollected=false;restockable=false;cashRefunded=false;
  canShip=canAdminShip;canDeliver=canAdminDeliver;canCancel=canAdminCancel;
  placeholder=PRODUCT_IMAGE_PLACEHOLDER;handleImageError=handleImageError;
  constructor(){this.load();}
  load(){
    this.loading=true;this.error='';this.cashCollected=false;this.restockable=false;this.cashRefunded=false;
    this.api.orderDetails(this.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:o=>{this.order=o;this.loading=false;},error:e=>{this.error=apiErrorMessage(e);this.loading=false;}
    });
  }
  allowed(action:Action):boolean{
    const o=this.order;if(!o)return false;
    switch(action){
      case 'ship':return canAdminShip(o);
      case 'deliver':return canAdminDeliver(o)&&(o.paymentMethod!=='COD'||this.cashCollected);
      case 'cancel':return canAdminCancel(o);
      case 'approve':case 'reject':return o.status==='ReturnRequested'&&o.paymentStatus==='Paid';
      case 'receive':return o.status==='ReturnApproved'&&o.paymentStatus==='Paid'&&this.restockable&&(o.paymentMethod!=='COD'||this.cashRefunded);
    }
  }
  ask(action:Action){if(!this.busy&&this.allowed(action))this.target=action;}
  get confirmationMessage(){
    switch(this.target){
      case 'deliver':return this.order?.paymentMethod==='COD'?'Confirm actual delivery and cash collected in full.':'Confirm the order has actually been delivered.';
      case 'receive':return this.order?.paymentMethod==='COD'?'Confirm all items were received and are restockable, and the full cash refund was actually completed.':'Confirm all items were received and are restockable. The server will process the online refund.';
      case 'cancel':return 'Cancel the entire order. The backend will decide the final cancellation and refund status.';
      case 'approve':return 'Approve this whole-order return request.';
      case 'reject':return 'Reject this whole-order return request.';
      default:return 'Confirm that the order has been shipped.';
    }
  }
  confirm(){
    const o=this.order,action=this.target;if(!o||!action||this.busy||!this.allowed(action))return;
    this.target=null;this.busy=true;
    let req:Observable<AdminOrder>;
    switch(action){
      case 'ship':req=this.api.shipOrder(o.id);break;
      case 'deliver':req=this.api.deliverOrder(o.id,o.paymentMethod==='COD'&&this.cashCollected);break;
      case 'cancel':req=this.api.cancelOrder(o.id);break;
      case 'approve':req=this.api.approveReturn(o.id);break;
      case 'reject':req=this.api.rejectReturn(o.id);break;
      case 'receive':req=this.api.receiveReturn(o.id,this.restockable,o.paymentMethod==='COD'&&this.cashRefunded);break;
    }
    req.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:updated=>{this.order=updated;this.busy=false;this.cashCollected=false;this.restockable=false;this.cashRefunded=false;this.toast.show('Order #'+updated.id+': '+updated.status+' · Payment: '+updated.paymentStatus);},
      error:e=>{this.busy=false;this.toast.show(apiErrorMessage(e));this.load();}
    });
  }
  back(){void this.router.navigate(['/admin/orders']);}
}
