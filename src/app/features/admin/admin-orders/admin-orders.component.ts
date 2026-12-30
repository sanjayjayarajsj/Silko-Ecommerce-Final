import { Component, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DatePipe, CurrencyPipe } from '@angular/common';
import { Subscription, Observable } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminApiService } from '../admin-api.service';
import { AdminOrder, ADMIN_ORDER_STATUSES, ADMIN_PAYMENT_STATUSES, canAdminCancel, canAdminShip } from '../admin-api.model';
import { CheckoutPaymentMethod, CustomerOrderStatus, CustomerPaymentStatus } from '../../checkout/customer-order.model';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';
@Component({selector:'app-admin-orders',standalone:true,imports:[FormsModule,RouterLink,DatePipe,CurrencyPipe,ConfirmationDialogComponent],
  templateUrl:'./admin-orders.component.html',styleUrl:'./admin-orders.component.css'})
export class AdminOrdersComponent {
  private api=inject(AdminApiService);private toast=inject(ToastService);private destroy=inject(DestroyRef);private read?:Subscription;
  loading=true;error='';busy=false;pagedOrders:AdminOrder[]=[];totalCount=0;
  statuses=ADMIN_ORDER_STATUSES;paymentStatuses=ADMIN_PAYMENT_STATUSES;canCancel=canAdminCancel;canShip=canAdminShip;
  searchTerm='';statusFilter:CustomerOrderStatus|'All'='All';paymentFilter:CheckoutPaymentMethod|'All'='All';paymentStatusFilter:CustomerPaymentStatus|'All'='All';
  currentPage=1;pageSize=10;totalPages=1;target:{order:AdminOrder;action:'ship'|'cancel'}|null=null;
  constructor(){this.loadOrders();}
  loadOrders(){
    this.read?.unsubscribe();this.loading=true;this.error='';
    this.read=this.api.orders({search:this.searchTerm.trim(),status:this.statusFilter==='All'?undefined:this.statusFilter,
      paymentMethod:this.paymentFilter==='All'?undefined:this.paymentFilter,paymentStatus:this.paymentStatusFilter==='All'?undefined:this.paymentStatusFilter,page:this.currentPage,pageSize:this.pageSize})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({next:p=>{
        this.pagedOrders=p.items;this.totalCount=p.totalCount;this.totalPages=Math.max(1,Math.ceil(p.totalCount/p.pageSize));this.loading=false;
        if(this.currentPage>this.totalPages){this.currentPage=this.totalPages;this.loadOrders();}
      },error:e=>{this.error=apiErrorMessage(e);this.loading=false;}});
  }
  onFilterChange(){this.currentPage=1;this.loadOrders();}
  goToPage(page:number){if(page>=1&&page<=this.totalPages){this.currentPage=page;this.loadOrders();}}
  ask(order:AdminOrder,action:'ship'|'cancel'){if(!this.busy)this.target={order,action};}
  confirm(){
    const target=this.target;if(!target||this.busy)return;this.target=null;this.busy=true;
    const req:Observable<AdminOrder>=target.action==='ship'?this.api.shipOrder(target.order.id):this.api.cancelOrder(target.order.id);
    req.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:order=>{this.busy=false;this.toast.show('Order #'+order.id+': '+order.status+' · '+order.paymentStatus);this.loadOrders();},
      error:e=>{this.busy=false;this.toast.show(apiErrorMessage(e));this.loadOrders();}
    });
  }
}
