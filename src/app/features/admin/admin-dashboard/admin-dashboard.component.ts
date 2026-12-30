import { Component, DestroyRef, inject } from '@angular/core';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AdminApiService } from '../admin-api.service';
import { UserDashboard, ProductDashboard, OrderDashboard } from '../admin-api.model';
import { apiErrorMessage } from '../../../core/models/api-response';

const COLORS: Record<string, string> = { Pending:'#f5c451', Confirmed:'#4a7fe8', Shipped:'#8b5cf6', Delivered:'#2e9e52', Cancelled:'#e0554f', Failed:'#991b1b', Cancelling:'#d97706', ReturnRequested:'#0ea5e9', ReturnApproved:'#06b6d4', Returning:'#64748b', Returned:'#14b8a6' };
@Component({
  selector: 'app-admin-dashboard', standalone: true,
  imports: [RouterLink, CurrencyPipe, DatePipe],
  templateUrl: './admin-dashboard.component.html', styleUrl: './admin-dashboard.component.css'
})
export class AdminDashboardComponent {
  private api = inject(AdminApiService);
  private destroy = inject(DestroyRef);
  loading = true;
  loadError = '';
  users?: UserDashboard;
  products?: ProductDashboard;
  orders?: OrderDashboard;
  statusBreakdown: { status: string; count: number; color: string }[] = [];
  statusGradient = '';
  readonly lowStockThreshold = 5;
  constructor() { this.load(); }
  load() {
    this.loading = true; this.loadError = '';
    forkJoin({ users: this.api.userDashboard(), products: this.api.productDashboard(this.lowStockThreshold), orders: this.api.orderDashboard() })
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: ({ users, products, orders }) => {
          this.users = users; this.products = products; this.orders = orders;
          this.statusBreakdown = orders.ordersByStatus.filter(s => s.total > 0).map(s => ({ status: s.status, count: s.total, color: COLORS[s.status] ?? '#64748b' }));
          const total = this.statusBreakdown.reduce((sum, s) => sum + s.count, 0);
          let end = 0;
          this.statusGradient = total ? 'conic-gradient(' + this.statusBreakdown.map(s => {
            const start = end; end += s.count / total * 360; return `${s.color} ${start}deg ${end}deg`;
          }).join(', ') + ')' : 'var(--color-border)';
          this.loading = false;
        },
        error: e => { this.loadError = apiErrorMessage(e); this.loading = false; }
      });
  }
}
