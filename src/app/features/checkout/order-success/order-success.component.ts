import { Component, DestroyRef, inject,signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CurrencyPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CustomerOrder, isConfirmedOrder } from '../customer-order.model';
import { CustomerOrderService } from '../customer-order.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { handleImageError, PRODUCT_IMAGE_PLACEHOLDER } from '../../../shared/image-fallback';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-order-success',
  standalone: true,
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './order-success.component.html',
  styleUrl: './order-success.component.css'
})
export class OrderSuccessComponent {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private orders = inject(CustomerOrderService);
  private destroy = inject(DestroyRef);
  order: CustomerOrder | null = null;
  loading = true;
  error = '';
  readonly invoiceDownloading = signal(false);
readonly invoiceError = signal('');
  handleImageError = handleImageError;
  placeholder = PRODUCT_IMAGE_PLACEHOLDER;
  get confirmed() { return this.order !== null && isConfirmedOrder(this.order); }
  constructor() {
    const id = Number(this.route.snapshot.queryParamMap.get('id'));
    if (!Number.isInteger(id) || id <= 0) {
      this.loading = false; this.error = 'No order selected.'; return;
    }
    this.orders.getOrder(id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: order => { this.order = order; this.loading = false; },
      error: error => { this.error = apiErrorMessage(error); this.loading = false; }
    });
  }
  goHome() { void this.router.navigate(['/home']); }
  downloadInvoice(orderId: number): void {
  if (!this.confirmed || this.invoiceDownloading()) {
    return;
  }

  this.invoiceDownloading.set(true);
  this.invoiceError.set('');

  this.orders.downloadInvoice(orderId)
    .pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.invoiceDownloading.set(false))
    )
    .subscribe({
      next: pdf => {
        this.orders.saveInvoice(pdf, orderId);
      },
      error: () => {
        this.invoiceError.set(
          'Unable to download invoice. Please try again.'
        );
      }
    });
}
}
