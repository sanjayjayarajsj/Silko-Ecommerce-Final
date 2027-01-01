import { Component, DestroyRef, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PublicReview } from '../../products/review.service';
import { Product } from '../../products/product.model';
import { ProductService } from '../../products/product.service';
import { AdminApiService } from '../admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';
@Component({selector:'app-admin-reviews',standalone:true,imports:[FormsModule,DatePipe,ConfirmationDialogComponent],
  templateUrl:'./admin-reviews.component.html',styleUrl:'./admin-reviews.component.css'})
export class AdminReviewsComponent {
  private api=inject(AdminApiService);private catalog=inject(ProductService);private toast=inject(ToastService);private destroy=inject(DestroyRef);
  private read?:Subscription;
  products:Product[]=[];productId:number|null=null;reviews:PublicReview[]=[];loading=true;error='';busy=false;pending:PublicReview|null=null;
  stars=[1,2,3,4,5];currentPage=1;pageSize=10;totalPages=1;totalCount=0;
  constructor(){this.loadProducts();}
  loadProducts(){
    this.loading=true;this.error='';
    this.catalog.getProducts().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:p=>{this.products=p;this.loading=false;},error:e=>{this.error=apiErrorMessage(e);this.loading=false;}
    });
  }
  selectProduct(){this.currentPage=1;this.reviews=[];this.totalCount=0;this.totalPages=1;this.load();}
  load(){
    this.read?.unsubscribe();this.error='';
    if(!this.productId){this.loading=false;return;}
    this.loading=true;
    this.read=this.api.reviews(this.productId,this.currentPage,this.pageSize).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:p=>{this.reviews=p.items;this.totalCount=p.totalCount;this.totalPages=Math.max(1,Math.ceil(p.totalCount/p.pageSize));this.loading=false;},
      error:e=>{this.error=apiErrorMessage(e);this.loading=false;}
    });
  }
  goToPage(page:number){if(page>=1&&page<=this.totalPages){this.currentPage=page;this.load();}}
  askVisibility(review:PublicReview){if(!this.busy)this.pending=review;}
  confirm(){
    const review=this.pending;if(!review||this.busy)return;
    this.pending=null;this.busy=true;
    this.api.setReviewHidden(review.id,!review.isHidden).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:()=>{this.busy=false;this.toast.show(review.isHidden?'Review made visible':'Review hidden');this.load();},
      error:e=>{this.busy=false;this.toast.show(apiErrorMessage(e));this.load();}
    });
  }
}
