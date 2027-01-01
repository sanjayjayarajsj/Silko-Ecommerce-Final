import { Component, DestroyRef, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CustomerDto } from '../admin-api.model';
import { AdminApiService } from '../admin-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';
@Component({ selector:'app-admin-user-details', standalone:true, imports:[RouterLink, ConfirmationDialogComponent],
  templateUrl:'./admin-user-details.component.html', styleUrl:'./admin-user-details.component.css' })
export class AdminUserDetailsComponent {
  private route=inject(ActivatedRoute); private router=inject(Router); private api=inject(AdminApiService);
  private toast=inject(ToastService); private destroy=inject(DestroyRef);
  loading=true; error=''; busy=false; user: CustomerDto|null=null; showStatusDialog=false;
  constructor(){ this.load(); }
  load(){
    const id=Number(this.route.snapshot.paramMap.get('id'));
    this.loading=true; this.error='';
    this.api.customer(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: user=>{ this.user=user; this.loading=false; if(!user) this.error='Customer not found.'; },
      error:e=>{ this.error=apiErrorMessage(e); this.loading=false; }
    });
  }
  isActive(){return this.user?.active === true;}
  openStatusDialog(){if(this.user && !this.busy) this.showStatusDialog=true;}
  closeStatusDialog(){this.showStatusDialog=false;}
  toggleActive(){
    if(!this.user || this.busy)return;
    this.busy=true; this.showStatusDialog=false;
    this.api.setCustomerActive(this.user.id,!this.user.active).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:user=>{this.user=user;this.busy=false;this.toast.show(user.active?'Customer unblocked':'Customer blocked');},
      error:e=>{this.busy=false;this.toast.show(apiErrorMessage(e));this.load();}
    });
  }
  back(){void this.router.navigate(['/admin/users']);}
}
