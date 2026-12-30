import { Component, DestroyRef, PLATFORM_ID, inject } from '@angular/core';
import { AsyncPipe, CurrencyPipe, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Store } from '@ngrx/store';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { BehaviorSubject, firstValueFrom, map } from 'rxjs';
import { selectCartItems, selectCartBusy, selectCartError } from '../../store/cart/cart.selectors';
import { CartItem } from '../../store/cart/cart.state';
import { loadCart } from '../../store/cart/cart.actions';
import { selectAddresses, selectAddressBusy, selectAddressError } from '../../store/address/address.selectors';
import { loadAddresses } from '../../store/address/address.actions';
import { MAX_ADDRESSES } from '../../store/address/address.state';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { apiErrorMessage } from '../../core/models/api-response';
import { AddressService } from '../address/address.service';
import { Address } from '../address/address.model';
import { ProductService } from '../products/product.service';
import { BuyNowService } from './buy-now.service';
import { CustomerOrderService } from './customer-order.service';
import { CheckoutAttempt, CheckoutAttemptService } from './checkout-attempt.service';
import { CheckoutPaymentMethod, CheckoutRequest, CustomerOrder, isConfirmedOrder } from './customer-order.model';
import { RazorpayCheckoutService } from './razorpay-checkout.service';
import { handleImageError } from '../../shared/image-fallback';
import {
  sanitizeNameInput, sanitizeAddressInput, sanitizePincodeInput, sanitizePhoneInput,
  isValidName, isValidCity, isValidAddress, isValidPincode, isValidPhone
} from '../../shared/form-validators';

@Component({
  selector: 'app-checkout',
  standalone: true,
  imports: [AsyncPipe, CurrencyPipe, FormsModule, RouterLink],
  templateUrl: './checkout.component.html',
  styleUrl: './checkout.component.css'
})
export class CheckoutComponent {
  private store = inject(Store);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private orders = inject(CustomerOrderService);
  private auth = inject(AuthService);
  private addressApi = inject(AddressService);
  private products = inject(ProductService);
  private attempts = inject(CheckoutAttemptService);
  private razorpay = inject(RazorpayCheckoutService);
  private toast = inject(ToastService);
  private browser = isPlatformBrowser(inject(PLATFORM_ID));
  private userId = this.auth.getUserId();
  private version = this.auth.getSessionVersion();
  private destroyed = false;
  private buyNowItem = inject(BuyNowService).takeItem();
  private buyNowParam = this.route.snapshot.queryParamMap.get('buyNow');
  private buyNowId = this.buyNowParam !== null ? Number(this.buyNowParam) : this.buyNowItem?.product.id;
  isBuyNow = this.buyNowParam !== null || !!this.buyNowItem;
  private buyNowLines = new BehaviorSubject<CartItem[]>([]);
  cartItems = this.isBuyNow ? this.buyNowLines.asObservable() : this.store.select(selectCartItems);
  cartTotal = this.cartItems.pipe(map(items => this.total(items)));
  private cartBusy = this.store.selectSignal(selectCartBusy);
  private cartError = this.store.selectSignal(selectCartError);
  addressBusy = this.store.selectSignal(selectAddressBusy);
  addressError = this.store.selectSignal(selectAddressError);
  savedAddresses$ = this.store.select(selectAddresses);
  private savedAddressList = this.store.selectSignal(selectAddresses);
  selectedAddressId: string | number | null = null;
  fullName = ''; phone = ''; address = ''; city = ''; state = ''; pincode = '';
  submitted = false;
  isPlacingOrder = false;
  saveThisAddress = false;
  paymentMethod: CheckoutPaymentMethod | '' = '';
  attempt: CheckoutAttempt | null = null;
  storageError = '';
  error = '';
  private productBusy = false;
  private productError = '';
  handleImageError = handleImageError;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.destroyed = true; });
    if (!this.browser || !this.userId) return;
    try { this.attempt = this.attempts.read(this.userId); }
    catch (error) { this.storageError = apiErrorMessage(error); }
    if (this.attempt) this.paymentMethod = this.attempt.request.paymentMethod;
    this.store.dispatch(loadAddresses());
    this.refreshItems();
  }

  get itemsBusy() { return this.isBuyNow ? this.productBusy : this.cartBusy(); }
  get itemsError() { return this.isBuyNow ? this.productError : this.cartError(); }
  private total(items: CartItem[]) {
    return Math.round(items.reduce((sum, line) => sum + line.product.price * line.quantity, 0) * 100) / 100;
  }
  private active() {
    return !this.destroyed && this.userId !== null && this.version === this.auth.getSessionVersion()
      && this.userId === this.auth.getUserId();
  }
  private ensureActive() {
    if (!this.active()) throw new Error('Checkout session changed. Reopen checkout to continue.');
  }
  refreshItems() {
    if (!this.isBuyNow) { this.store.dispatch(loadCart()); return; }
    this.productError = '';
    if (!Number.isInteger(this.buyNowId) || this.buyNowId! < 1) {
      this.productError = 'Invalid Buy Now product. Please select a product again.';
      return;
    }
    this.productBusy = true;
    this.products.getProduct(this.buyNowId!).subscribe({
      next: product => {
        if (!this.active()) return;
        const quantity = this.buyNowItem?.product.id === product.id ? this.buyNowItem.quantity : 1;
        this.buyNowLines.next([{ id: product.id, product, quantity, isAvailable: product.stock >= quantity }]);
        this.productBusy = false;
      },
      error: error => { if (this.active()) { this.productBusy = false; this.productError = apiErrorMessage(error); } }
    });
  }

  selectAddress(addr: Address) {
    this.selectedAddressId = addr.id ?? null;
    this.fullName = addr.fullName; this.phone = addr.phone ?? '';
    this.address = addr.address; this.city = addr.city; this.state = addr.state ?? ''; this.pincode = addr.pincode;
    this.saveThisAddress = false;
  }
  private clearSelection() { this.selectedAddressId = null; }
  onFullNameInput() { this.fullName = sanitizeNameInput(this.fullName); this.clearSelection(); }
  onPhoneInput() { this.phone = sanitizePhoneInput(this.phone); this.clearSelection(); }
  onCityInput() { this.city = sanitizeNameInput(this.city); this.clearSelection(); }
  onStateInput() { this.state = sanitizeNameInput(this.state); this.clearSelection(); }
  onAddressInput() { this.address = sanitizeAddressInput(this.address); this.clearSelection(); }
  onPincodeInput() { this.pincode = sanitizePincodeInput(this.pincode); this.clearSelection(); }
  isValidFullName() { return isValidName(this.fullName); }
  isValidPhoneNumber() { return isValidPhone(this.phone); }
  isValidCityName() { return isValidCity(this.city); }
  isValidState() { return isValidCity(this.state); }
  isValidAddressLine() { return isValidAddress(this.address); }
  isValidPin() { return isValidPincode(this.pincode); }
  private validAddress() {
    return this.isValidFullName() && this.isValidPhoneNumber() && this.isValidCityName() &&
      this.isValidState() && this.isValidAddressLine() && this.isValidPin();
  }
  private matchesAddress(saved: Address) {
    const same = (a: string | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase();
    return same(saved.fullName, this.fullName) && same(saved.phone, this.phone) &&
      same(saved.address, this.address) && same(saved.city, this.city) && same(saved.state, this.state) &&
      same(saved.pincode, this.pincode);
  }
  isNewAddress() {
    return this.validAddress() && !this.savedAddressList().some(address => this.matchesAddress(address));
  }
  private async addressId(): Promise<number> {
    let addresses = await firstValueFrom(this.addressApi.getAddresses());
    this.ensureActive();
    let saved = addresses.find(a => a.id === this.selectedAddressId && this.matchesAddress(a))
      ?? addresses.find(a => this.matchesAddress(a));
    if (!saved) {
      if (!this.saveThisAddress) throw new Error('Select a saved address or agree to save the new address.');
      if (addresses.length >= MAX_ADDRESSES) throw new Error('Address limit reached. Manage your addresses in Profile.');
      await firstValueFrom(this.addressApi.saveAddress({
        fullName: this.fullName, phone: this.phone, address: this.address,
        city: this.city, state: this.state, pincode: this.pincode
      }));
      this.ensureActive();
      addresses = await firstValueFrom(this.addressApi.getAddresses());
      this.ensureActive();
      saved = addresses.find(a => this.matchesAddress(a));
      this.store.dispatch(loadAddresses());
    }
    const id = Number(saved?.id);
    if (!Number.isInteger(id) || id <= 0) throw new Error('Address could not be confirmed. Check your saved addresses.');
    return id;
  }

  private persist(attempt: CheckoutAttempt) {
    this.attempts.save(this.userId!, attempt);
    this.attempt = attempt;
  }
  private clearAttempt() {
    if (this.attempt) this.attempts.clear(this.userId!, this.attempt.request.checkoutId);
    this.attempt = null;
  }
  private finish(order: CustomerOrder) {
    this.ensureActive();
    if (order.checkoutId.toLowerCase() !== this.attempt?.request.checkoutId.toLowerCase()) {
      throw new Error('Order does not match the saved checkout. Check My Orders.');
    }
    if (!order.isBuyNow) this.store.dispatch(loadCart());
    if (isConfirmedOrder(order)) {
      this.clearAttempt();
      void this.router.navigate(['/order-success'], { queryParams: { id: order.id } });
      return true;
    }
    if (['Cancelled', 'Failed', 'ReturnRequested', 'ReturnApproved', 'Returning', 'Returned'].includes(order.status)) {
      this.clearAttempt();
      this.error = `Order #${order.id} is ${order.status}. Review your items before starting another order.`;
      this.refreshItems();
      return true;
    }
    return false;
  }

  async placeOrder() {
    if (!this.active() || this.isPlacingOrder || this.storageError) return;
    this.submitted = true;
    this.error = '';
    if (!this.attempt && (!this.validAddress() || !this.paymentMethod || this.itemsBusy || this.itemsError || this.addressBusy())) return;
    this.isPlacingOrder = true;
    let sendingCheckout = false;
    try {
      if (!this.attempt) {
        const items = await firstValueFrom(this.cartItems);
        this.ensureActive();
        const total = this.total(items);
        if (!items.length || items.some(item => !item.isAvailable || item.quantity <= 0) || total <= 0) {
          throw new Error('Your order contains no available items. Review your cart or product.');
        }
        const paymentMethod = this.paymentMethod as CheckoutPaymentMethod;
        if (paymentMethod === 'Razorpay') await this.razorpay.prepare();
        this.ensureActive();
        const addressId = await this.addressId();
        this.ensureActive();
        const request: CheckoutRequest = { checkoutId: crypto.randomUUID(), addressId, expectedTotal: total, paymentMethod };
        if (this.isBuyNow) {
          request.buyNowProductId = items[0].product.id;
          request.buyNowQuantity = items[0].quantity;
        }
        this.persist({ request });
      }
      const attempt = this.attempt!;
      // If a payment callback was received, do not launch payment again.
      if (attempt.orderId) {
        let order = await firstValueFrom(this.orders.getOrder(attempt.orderId));
        if (this.finish(order)) return;
        if (attempt.verificationPending) {
          this.ensureActive();
          order = await firstValueFrom(this.orders.reconcile(order.id));
          if (!this.finish(order)) this.error = 'Payment is not confirmed yet. Check My Orders.';
          return;
        }
        if (order.status === 'Cancelling') {
          this.error = 'Order cancellation is in progress. Check My Orders.';
          return;
        }
      }
      if (attempt.request.paymentMethod === 'Razorpay') await this.razorpay.prepare();
      this.ensureActive();
      this.persist({ ...attempt, rejected: false });
      sendingCheckout = true;
      const order = await firstValueFrom(this.orders.checkout(attempt.request));
      sendingCheckout = false;
      this.ensureActive();
      if (order.checkoutId.toLowerCase() !== attempt.request.checkoutId.toLowerCase()) {
        throw new Error('Checkout response does not match the saved checkout. Check My Orders.');
      }
      this.persist({ ...this.attempt!, orderId: order.id });
      if (this.finish(order)) return;
      if (order.paymentMethod !== 'Razorpay' || order.status !== 'Pending' || order.paymentStatus !== 'Pending') {
        this.error = `Order #${order.id}: ${order.status}. Check My Orders or resume this checkout.`;
        return;
      }

      // If the provider already captured this order (e.g. response was lost),
      // it uses the same Razorpay order ID, never a fresh order.
      let verified;
      try { verified = await this.razorpay.open(order); }
      catch (error) {
        // A malformed provider callback is potentially a payment, not a failure.
        if (this.active() && error instanceof Error && error.message.startsWith('Payment response')) {
          this.persist({ ...this.attempt!, verificationPending: true });
        }
        throw error;
      }
      this.ensureActive();
      if (!verified) {
        this.error = 'Payment window closed. Resume the same checkout or check payment status in My Orders.';
        return;
      }
      this.persist({ ...this.attempt!, verificationPending: true });
      const confirmed = await firstValueFrom(this.orders.verifyPayment(verified));
      if (!this.finish(confirmed)) this.error = 'Payment is not confirmed yet. Check My Orders.';
    } catch (error) {
      if (!this.active()) return;
      // A definite rejected checkout can be reset only after reading owned orders.
      // Network/5xx/401 failures are ambiguous: preserve the ID and payload.
      if (sendingCheckout && this.attempt && error instanceof HttpErrorResponse && [400, 409].includes(error.status)) {
        try { this.persist({ ...this.attempt, rejected: true }); }
        catch { this.storageError = 'Could not update saved checkout. Check My Orders before continuing.'; }
      }
      this.error = apiErrorMessage(error);
      this.toast.show(this.error);
    } finally {
      if (this.active()) this.isPlacingOrder = false;
    }
  }

  async resetRejectedCheckout() {
    if (!this.active() || !this.attempt?.rejected || this.isPlacingOrder) return;
    this.isPlacingOrder = true;
    try {
      const orders = await firstValueFrom(this.orders.getOrders());
      this.ensureActive();
      const match = orders.find(order => order.checkoutId.toLowerCase() === this.attempt!.request.checkoutId.toLowerCase());
      if (match) {
        if (!this.finish(match)) this.error = 'An existing checkout was found. Resume it or open My Orders.';
        return;
      }
      if (orders.some(order => ['Pending', 'Cancelling'].includes(order.status))) {
        this.error = 'Resolve your existing pending order in My Orders before starting a new checkout.';
        return;
      }
      this.clearAttempt();
      this.error = 'Please review current items and prices before placing another order.';
      this.refreshItems();
    } catch (error) {
      if (this.active()) this.error = apiErrorMessage(error);
    } finally {
      if (this.active()) this.isPlacingOrder = false;
    }
  }
}
