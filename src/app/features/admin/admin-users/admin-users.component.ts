import { Component, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminApiService } from '../admin-api.service';
import { CustomerDto } from '../admin-api.model';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';
@Component({ selector:'app-admin-users', standalone:true, imports:[FormsModule, RouterLink, ConfirmationDialogComponent],
  templateUrl:'./admin-users.component.html', styleUrl:'./admin-users.component.css' })
export class AdminUsersComponent {
  private api = inject(AdminApiService); private toast = inject(ToastService); private destroy = inject(DestroyRef);
  private read?: Subscription;
  loading = true; error = ''; busy = false;
  userToToggle: CustomerDto | null = null;
  pagedUsers: CustomerDto[] = []; totalCount = 0;
  searchTerm = ''; statusFilter: 'All'|'Active'|'Inactive' = 'All';
  currentPage = 1; pageSize = 10; totalPages = 1;
  constructor() { this.loadUsers(); }
  loadUsers() {
    this.read?.unsubscribe(); this.loading = true; this.error = '';
    this.read = this.api.customers({ search: this.searchTerm.trim(), active: this.statusFilter === 'All' ? undefined : this.statusFilter === 'Active', page: this.currentPage, pageSize: this.pageSize })
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: page => { this.pagedUsers = page.items; this.totalCount = page.totalCount; this.totalPages = Math.max(1,Math.ceil(page.totalCount/page.pageSize)); this.loading = false;
          if (this.currentPage > this.totalPages) { this.currentPage = this.totalPages; this.loadUsers(); } },
        error: e => { this.error = apiErrorMessage(e); this.loading = false; }
      });
  }
  onFilterChange() { this.currentPage = 1; this.loadUsers(); }
  goToPage(page: number) { if (page >= 1 && page <= this.totalPages) { this.currentPage = page; this.loadUsers(); } }
  isActive(user: CustomerDto) { return user.active; }
  openStatusDialog(user: CustomerDto) { if (!this.busy) this.userToToggle = user; }
  closeStatusDialog() { this.userToToggle = null; }
  toggleActive() {
    const user = this.userToToggle;
    if (!user || this.busy) return;
    this.busy = true; this.userToToggle = null;
    this.api.setCustomerActive(user.id, !user.active).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: updated => { this.toast.show(updated.active ? 'Customer unblocked' : 'Customer blocked'); this.busy = false; this.loadUsers(); },
      error: e => { this.toast.show(apiErrorMessage(e)); this.busy = false; this.loadUsers(); }
    });
  }
}
