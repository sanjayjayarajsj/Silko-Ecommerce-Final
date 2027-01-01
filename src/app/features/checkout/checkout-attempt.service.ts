import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CheckoutRequest } from './customer-order.model';

export interface CheckoutAttempt {
  request: CheckoutRequest;
  orderId?: number;
  verificationPending?: boolean;
  rejected?: boolean;
}
@Injectable({ providedIn: 'root' })
export class CheckoutAttemptService {
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private key(userId: number) { return `silko.checkout.v1.${userId}`; }

  read(userId: number): CheckoutAttempt | null {
    if (!this.browser) return null;
    const stored = sessionStorage.getItem(this.key(userId));
    if (!stored) return null;
    const attempt = JSON.parse(stored) as CheckoutAttempt;
    const r = attempt?.request;
    if (!r || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.checkoutId)
      || !Number.isInteger(r.addressId) || r.addressId < 1
      || !Number.isFinite(r.expectedTotal) || r.expectedTotal <= 0
      || !['COD', 'Razorpay'].includes(r.paymentMethod)
      || (r.buyNowProductId !== undefined && (!Number.isInteger(r.buyNowProductId) || r.buyNowProductId < 1
        || !Number.isInteger(r.buyNowQuantity) || r.buyNowQuantity! < 1 || r.buyNowQuantity! > 100))
      || (r.buyNowProductId === undefined && r.buyNowQuantity !== undefined)
      || (attempt.orderId !== undefined && (!Number.isInteger(attempt.orderId) || attempt.orderId < 1))) {
      throw new Error('Saved checkout could not be read. Check My Orders before starting another.');
    }
    return attempt;
  }
  save(userId: number, attempt: CheckoutAttempt): void {
    // Persist BEFORE the checkout POST; a storage failure must not send a new order.
    if (!this.browser) throw new Error('Checkout requires a browser.');
    sessionStorage.setItem(this.key(userId), JSON.stringify(attempt));
  }
  clear(userId: number, checkoutId: string): void {
    if (this.read(userId)?.request.checkoutId === checkoutId) {
      sessionStorage.removeItem(this.key(userId));
    }
  }
}
