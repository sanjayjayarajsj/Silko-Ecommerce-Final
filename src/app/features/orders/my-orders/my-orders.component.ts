import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, finalize } from 'rxjs';
import { CustomerOrder, canCancelCustomerOrder, canReturnCustomerOrder, canReconcileCustomerOrder,
  isConfirmedOrder } from '../../checkout/customer-order.model';
import { CustomerOrderService } from '../../checkout/customer-order.service';
import { CheckoutAttemptService } from '../../checkout/checkout-attempt.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { Store } from '@ngrx/store';
import { loadCart } from '../../../store/cart/cart.actions';
import { handleImageError, PRODUCT_IMAGE_PLACEHOLDER } from '../../../shared/image-fallback';
import { ReturnRequestDialogComponent, ReturnFormData } from './return-request-dialog/return-request-dialog.component';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';

type OrderTab = 'all' | 'active' | 'delivered' | 'cancelled' | 'returns';
const PAGE_SIZE = 5;
@Component({
  selector: 'app-my-orders',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, ReturnRequestDialogComponent, ConfirmationDialogComponent],
  templateUrl: './my-orders.component.html',
  styleUrl: './my-orders.component.css'
})
export class MyOrdersComponent {
  private orderService = inject(CustomerOrderService);
  private auth = inject(AuthService);
  private attempts = inject(CheckoutAttemptService);
  private toast = inject(ToastService);
  private store = inject(Store);
  private destroy = inject(DestroyRef);
  private userId = this.auth.getUserId();
  private version = this.auth.getSessionVersion();

  readonly orders = signal<CustomerOrder[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly tab = signal<OrderTab>('all');
  readonly search = signal('');
  readonly visibleCount = signal(PAGE_SIZE);
  readonly expanded = signal<ReadonlySet<number>>(new Set());
  readonly cancelTarget = signal<CustomerOrder | null>(null);
  readonly returnTarget = signal<CustomerOrder | null>(null);
  readonly busy = signal(false);
  readonly downloadingInvoiceId = signal<number | null>(null);

canDownloadInvoice = isConfirmedOrder;

  flow = ['Pending', 'Confirmed', 'Shipped', 'Delivered'];
  returnFlow = ['ReturnRequested', 'ReturnApproved', 'Returning', 'Returned'];
  canCancel = canCancelCustomerOrder;
  canReturn = canReturnCustomerOrder;
  canReconcile = canReconcileCustomerOrder;
  handleImageError = handleImageError;
  placeholder = PRODUCT_IMAGE_PLACEHOLDER;

  private active() { return this.userId !== null && this.auth.getUserId() === this.userId && this.auth.getSessionVersion() === this.version; }

  private matches(order: CustomerOrder, tab: OrderTab): boolean {
    switch (tab) {
      case 'active': return ['Pending', 'Confirmed', 'Shipped', 'Cancelling'].includes(order.status);
      case 'delivered': return order.status === 'Delivered';
      case 'cancelled': return ['Cancelled', 'Failed'].includes(order.status);
      case 'returns': return this.returnFlow.includes(order.status);
      default: return true;
    }
  }
  readonly tabs = computed(() => {
    const list: { key: OrderTab; label: string }[] = [
      { key: 'all', label: 'All' }, { key: 'active', label: 'In progress' },
      { key: 'delivered', label: 'Delivered' }, { key: 'cancelled', label: 'Cancelled / failed' },
      { key: 'returns', label: 'Returns' }
    ];
    return list.map(entry => ({ ...entry, count: this.orders().filter(order => this.matches(order, entry.key)).length }));
  });
  readonly filtered = computed(() => {
    const words = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    return this.orders().filter(order => this.matches(order, this.tab()) &&
      words.every(word => [String(order.id), ...order.items.map(item => item.productName)]
        .join(' ').toLowerCase().includes(word.replace('#', ''))));
  });
  readonly visible = computed(() => this.filtered().slice(0, this.visibleCount()));

  constructor() { this.loadOrders(); }
  loadOrders() {
    this.loading.set(true);
    this.failed.set(false);
    this.orderService.getOrders().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: orders => {
        if (!this.active()) return;
        this.orders.set(orders.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()));
        this.loading.set(false);
      },
      error: () => { if (this.active()) { this.failed.set(true); this.loading.set(false); } }
    });
  }
  setTab(tab: OrderTab) { this.tab.set(tab); this.visibleCount.set(PAGE_SIZE); }
  onSearch(value: string) { this.search.set(value); this.visibleCount.set(PAGE_SIZE); }
  clearFilters() { this.tab.set('all'); this.search.set(''); this.visibleCount.set(PAGE_SIZE); }
  showMore() { this.visibleCount.update(count => count + PAGE_SIZE); }
  toggleDetails(order: CustomerOrder) {
    this.expanded.update(open => {
      const next = new Set(open);
      next.has(order.id) ? next.delete(order.id) : next.add(order.id);
      return next;
    });
  }
  isExpanded(order: CustomerOrder) { return this.expanded().has(order.id); }
  statusText(status: string): string {
    return ({ ReturnRequested: 'Return requested', ReturnApproved: 'Return approved', Returning: 'Return in progress' } as Record<string, string>)[status] ?? status;
  }
  statusClass(order: CustomerOrder): string {
    if (order.status === 'Confirmed') return 'status-processing';
    if (order.status === 'Failed' || order.status === 'Cancelled') return 'status-cancelled';
    if (order.status === 'Returned') return 'status-delivered';
    if (this.returnFlow.includes(order.status) || order.status === 'Cancelling') return 'status-pending';
    return 'status-' + order.status.toLowerCase();
  }
  hasSavedCheckout(order: CustomerOrder) {
    try { return this.userId !== null &&
      this.attempts.read(this.userId)?.request.checkoutId.toLowerCase() === order.checkoutId.toLowerCase(); }
    catch { return false; }
  }
  askCancel(order: CustomerOrder) { if (!this.busy() && this.canCancel(order)) this.cancelTarget.set(order); }
  confirmCancel() {
    const order = this.cancelTarget();
    if (!order || this.busy()) return;
    this.cancelTarget.set(null);
    this.update(this.orderService.cancel(order.id));
  }
  askReturn(order: CustomerOrder) { if (!this.busy() && this.canReturn(order)) this.returnTarget.set(order); }
  submitReturn(data: ReturnFormData) {
    const order = this.returnTarget();
    if (!order || this.busy()) return;
    const reason = (data.reason + (data.comment ? ' - ' + data.comment : '')).trim();
    if (!reason || reason.length > 500) return;
    this.returnTarget.set(null);
    this.update(this.orderService.requestReturn(order.id, reason));
  }
  reconcile(order: CustomerOrder) {
    if (!this.busy() && this.canReconcile(order)) this.update(this.orderService.reconcile(order.id));
  }
  private update(request: Observable<CustomerOrder>) {
    this.busy.set(true);
    request.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: updated => {
        if (!this.active()) return;
        this.orders.update(list => list.map(order => order.id === updated.id ? updated : order));
        this.busy.set(false);
        this.toast.show(`Order #${updated.id}: ${this.statusText(updated.status)} · Payment: ${updated.paymentStatus}`);
        this.store.dispatch(loadCart());
        if (isConfirmedOrder(updated) || ['Cancelled', 'Failed', 'Returned'].includes(updated.status)) {
          try { this.attempts.clear(this.userId!, updated.checkoutId); } catch { /* The order itself is still authoritative. */ }
        }
      },
      error: error => {
        if (!this.active()) return;
        this.busy.set(false);
        this.toast.show(apiErrorMessage(error));
        this.loadOrders();
      }
    });
  }
  downloadInvoice(order: CustomerOrder): void {

  if (
    !this.active() ||
    !this.canDownloadInvoice(order) ||
    this.downloadingInvoiceId() !== null
  ) {
    return;
  }

  this.downloadingInvoiceId.set(order.id);

  this.orderService.downloadInvoice(order.id)
    .pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.downloadingInvoiceId.set(null))
    )
    .subscribe({
      next: pdf => {
        if (!this.active()) return;

        this.orderService.saveInvoice(pdf, order.id);
      },
      error: () => {
        if (!this.active()) return;

        this.toast.show(
          'Unable to download invoice. Please try again.'
        );
      }
    });
}
}
