import { Injectable, PLATFORM_ID, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RAZORPAY_KEY_ID } from '../../core/config/razorpay.config';
import { CustomerOrder, VerifyPaymentRequest } from './customer-order.model';

interface RazorpayResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  handler: (response: RazorpayResult) => void;
  modal: { ondismiss: () => void };
}
type RazorpayConstructor = new (options: RazorpayOptions) => { open(): void };

@Injectable({ providedIn: 'root' })
export class RazorpayCheckoutService {
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private loading?: Promise<RazorpayConstructor>;

  async prepare(): Promise<RazorpayConstructor> {
    if (!this.browser) throw new Error('Online payment requires a browser.');
    if (!/^rzp_test_[a-zA-Z0-9]+$/.test(RAZORPAY_KEY_ID)) {
      throw new Error('Configure your Razorpay Test Mode Key ID before using online payment.');
    }
    const sdk = () => (window as Window & { Razorpay?: RazorpayConstructor }).Razorpay;
    if (sdk()) return sdk()!;
    if (!this.loading) {
      this.loading = new Promise<RazorpayConstructor>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'https://checkout.razorpay.com/v1/checkout.js';
        script.async = true;
        const fail = () => {
          clearTimeout(timer);
          script.remove();
          reject(new Error('Could not load Razorpay. Try again later.'));
        };
        const timer = window.setTimeout(fail, 15000);
        script.onload = () => {
          clearTimeout(timer);
          const constructor = sdk();
          constructor ? resolve(constructor) : fail();
        };
        script.onerror = fail;
        document.head.appendChild(script);
      }).catch(error => { this.loading = undefined; throw error; });
    }
    return this.loading;
  }

  async open(order: CustomerOrder): Promise<VerifyPaymentRequest | null> {
    if (order.paymentMethod !== 'Razorpay' || order.status !== 'Pending' || order.paymentStatus !== 'Pending'
        || !order.razorpayOrderId || order.currency !== 'INR'
        || !Number.isSafeInteger(order.amountInPaise) || order.amountInPaise! <= 0
        || order.amountInPaise !== Math.round(order.totalAmount * 100)) {
      throw new Error('Payment details are not ready. Resume the same checkout later.');
    }
    const Razorpay = await this.prepare();
    return new Promise((resolve, reject) => {
      const checkout = new Razorpay({
        key: RAZORPAY_KEY_ID, order_id: order.razorpayOrderId!, amount: order.amountInPaise!,
        currency: order.currency!, name: 'SILKO TIME',
        handler: result => {
          if (result.razorpay_order_id !== order.razorpayOrderId ||
              !result.razorpay_payment_id || result.razorpay_payment_id.length > 100 ||
              !/^[a-fA-F0-9]{64}$/.test(result.razorpay_signature)) {
            reject(new Error('Payment response could not be verified. Check payment status in My Orders.'));
            return;
          }
          resolve({ orderId: order.id, razorpayPaymentId: result.razorpay_payment_id,
            razorpaySignature: result.razorpay_signature });
        },
        modal: { ondismiss: () => resolve(null) }
      });
      checkout.open();
    });
  }
}
