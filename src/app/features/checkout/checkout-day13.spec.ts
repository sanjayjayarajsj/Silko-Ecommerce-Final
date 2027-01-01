import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID, provideExperimentalZonelessChangeDetection } from '@angular/core';
import { provideHttpClient, HttpErrorResponse } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { Store } from '@ngrx/store';
import { of, throwError, Subject } from 'rxjs';
import { ORDER_API_URL } from '../../core/config/api.config';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { AddressService } from '../address/address.service';
import { ProductService } from '../products/product.service';
import { selectCartItems } from '../../store/cart/cart.selectors';
import { loadCart } from '../../store/cart/cart.actions';
import { selectAddresses } from '../../store/address/address.selectors';
import { CheckoutComponent } from './checkout.component';
import { CustomerOrderService } from './customer-order.service';
import { CheckoutAttemptService, CheckoutAttempt } from './checkout-attempt.service';
import { RazorpayCheckoutService } from './razorpay-checkout.service';
import { CheckoutRequest, CustomerOrder, isConfirmedOrder, canCancelCustomerOrder,
  canReturnCustomerOrder, canReconcileCustomerOrder } from './customer-order.model';

const request: CheckoutRequest = { checkoutId: 'd870641b-84db-4830-a9c6-6acac8ea14c6', addressId: 8, expectedTotal: 750, paymentMethod: 'COD' };
const order: CustomerOrder = { id: 99, checkoutId: request.checkoutId, totalAmount: 750, status: 'Confirmed',
  paymentMethod: 'COD', paymentStatus: 'Pending', isBuyNow: false, createdAt: '2026-12-29T00:00:00Z',
  deliveryAddress: 'Test Address', items: [{ productId: 4, productName: 'Watch', imageUrl: null,
    unitPrice: 750, quantity: 1, totalPrice: 750 }], razorpayOrderId: null, currency: null, amountInPaise: null };
const online: CustomerOrder = { ...order, paymentMethod: 'Razorpay', status: 'Pending', razorpayOrderId: 'order_test',
  currency: 'INR', amountInPaise: 75000 };
const verification = { orderId: 99, razorpayPaymentId: 'pay_test', razorpaySignature: 'a'.repeat(64) };
const envelope = (data: unknown) => ({ success: true, message: 'OK', data, errors: null });

describe('Day 13 order HTTP contracts', () => {
  let service: CustomerOrderService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection(), provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CustomerOrderService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => { http.verify(); TestBed.resetTestingModule(); });

  it('sends the exact checkout DTO for cart', () => {
    service.checkout(request).subscribe(result => expect(result).toEqual(order));
    const req = http.expectOne(ORDER_API_URL + '/order/checkout');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(request);
    req.flush(envelope(order));
  });
  it('sends Buy Now product and quantity only when applicable', () => {
    const body = { ...request, paymentMethod: 'Razorpay' as const, buyNowProductId: 4, buyNowQuantity: 1 };
    service.checkout(body).subscribe();
    const req = http.expectOne(ORDER_API_URL + '/order/checkout');
    expect(req.request.body).toEqual(body);
    req.flush(envelope(online));
  });
  it('lists only owned orders with no client user ID', () => {
    service.getOrders().subscribe(result => expect(result).toEqual([order]));
    const req = http.expectOne(ORDER_API_URL + '/order');
    expect(req.request.method).toBe('GET');
    req.flush(envelope([order]));
  });
  it('verifies the backend order ID, provider payment ID and signature, then reads the order', () => {
    const paid = { ...online, status: 'Confirmed', paymentStatus: 'Paid' };
    service.verifyPayment(verification).subscribe(result => expect(result.paymentStatus).toBe('Paid'));
    const req = http.expectOne(ORDER_API_URL + '/payment/verify');
    expect(req.request.body).toEqual(verification);
    req.flush(envelope(null));
    http.expectOne(ORDER_API_URL + '/order/99').flush(envelope(paid));
  });
  it('does not report success or read an order if verification is rejected', () => {
    service.verifyPayment(verification).subscribe({ next: () => fail('Expected failure'), error: e => expect(e.message).toBe('Invalid signature') });
    http.expectOne(ORDER_API_URL + '/payment/verify').flush({ success: false, message: 'Invalid signature', data: null, errors: null });
    http.expectNone(ORDER_API_URL + '/order/99');
  });
  it('reconciles with an empty POST, then reads the authoritative state', () => {
    service.reconcile(99).subscribe();
    const req = http.expectOne(ORDER_API_URL + '/payment/99/reconcile');
    expect(req.request.method).toBe('POST'); expect(req.request.body).toBeNull();
    req.flush(envelope(null));
    http.expectOne(ORDER_API_URL + '/order/99').flush(envelope(online));
  });
  it('cancels the full order without sending a reason or item ID', () => {
    service.cancel(99).subscribe(result => expect(result.status).toBe('Cancelled'));
    const req = http.expectOne(ORDER_API_URL + '/order-lifecycle/99/cancel');
    expect(req.request.method).toBe('PATCH'); expect(req.request.body).toBeNull();
    req.flush(envelope({ orderId: 99, status: 'Cancelled' }));
    http.expectOne(ORDER_API_URL + '/order/99').flush(envelope({ ...order, status: 'Cancelled' }));
  });
  it('requests a whole-order return using only the reason', () => {
    service.requestReturn(99, 'Wrong item received').subscribe(result => expect(result.status).toBe('ReturnRequested'));
    const req = http.expectOne(ORDER_API_URL + '/order-lifecycle/99/return');
    expect(req.request.method).toBe('POST'); expect(req.request.body).toEqual({ reason: 'Wrong item received' });
    req.flush(envelope({ orderId: 99, status: 'ReturnRequested' }));
    http.expectOne(ORDER_API_URL + '/order/99').flush(envelope({ ...order, status: 'ReturnRequested' }));
  });
});

describe('Day 13 lifecycle rules', () => {
  it('treats COD confirmed as success, online pending as not successful', () => {
    expect(isConfirmedOrder(order)).toBeTrue();
    expect(isConfirmedOrder(online)).toBeFalse();
    expect(isConfirmedOrder({ ...online, status: 'Confirmed', paymentStatus: 'Paid' })).toBeTrue();
    expect(isConfirmedOrder({ ...online, status: 'Confirmed' })).toBeFalse();
  });
  it('only offers lifecycle actions that match the known server rules', () => {
    expect(canCancelCustomerOrder(order)).toBeTrue();
    expect(canCancelCustomerOrder(online)).toBeFalse();
    expect(canCancelCustomerOrder({ ...online, status: 'Confirmed', paymentStatus: 'Paid' })).toBeTrue();
    expect(canCancelCustomerOrder({ ...order, status: 'Shipped' })).toBeFalse();
    expect(canReturnCustomerOrder({ ...order, status: 'Delivered' })).toBeFalse();
    expect(canReturnCustomerOrder({ ...order, status: 'Delivered', paymentStatus: 'Paid' })).toBeTrue();
    expect(canReconcileCustomerOrder(online)).toBeTrue();
    expect(canReconcileCustomerOrder(order)).toBeFalse();
  });
});

describe('Day 13 checkout orchestration', () => {
  const address = { id: 8, fullName: 'Test Customer', phone: '9999999999', address: 'Test Road',
    city: 'Test City', state: 'Kerala', pincode: '673001' };
  const line = { id: 5, quantity: 1, isAvailable: true, product: { id: 4, name: 'Watch', brand: '', image: '', price: 750 } };
  let saved: CheckoutAttempt | null;
  let backend: jasmine.SpyObj<CustomerOrderService>;
  let widget: jasmine.SpyObj<RazorpayCheckoutService>;
  let router: jasmine.SpyObj<Router>;
  let addressApi: jasmine.SpyObj<AddressService>;
  let productApi: jasmine.SpyObj<ProductService>;
  let route: { snapshot: { queryParamMap: ReturnType<typeof convertToParamMap> } };
  let dispatch: jasmine.Spy;
  let storage: { read: jasmine.Spy; save: jasmine.Spy; clear: jasmine.Spy };
  let component: CheckoutComponent;
  beforeEach(() => {
    saved = null;
    storage = { read: jasmine.createSpy('read').and.callFake(() => saved),
      save: jasmine.createSpy('save').and.callFake((_id, attempt) => { saved = structuredClone(attempt); }),
      clear: jasmine.createSpy('clear').and.callFake(() => { saved = null; }) };
    backend = jasmine.createSpyObj('CustomerOrderService', ['checkout', 'getOrder', 'getOrders', 'verifyPayment', 'reconcile']);
    widget = jasmine.createSpyObj('RazorpayCheckoutService', ['prepare', 'open']);
    widget.prepare.and.resolveTo({} as never);
    router = jasmine.createSpyObj('Router', ['navigate']);
    router.navigate.and.resolveTo(true);
    addressApi = jasmine.createSpyObj('AddressService', ['getAddresses', 'saveAddress']);
    addressApi.getAddresses.and.returnValue(of([address]));
    productApi = jasmine.createSpyObj('ProductService', ['getProduct']);
    route = { snapshot: { queryParamMap: convertToParamMap({}) } };
    dispatch = jasmine.createSpy('dispatch');
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: PLATFORM_ID, useValue: 'browser' },
      { provide: Store, useValue: { dispatch, select: (selector: unknown) => of(selector === selectCartItems ? [line] : [address]),
        selectSignal: (selector: unknown) => () => selector === selectAddresses ? [address] : false } },
      { provide: ActivatedRoute, useValue: route }, { provide: Router, useValue: router },
      { provide: CustomerOrderService, useValue: backend }, { provide: CheckoutAttemptService, useValue: storage },
      { provide: RazorpayCheckoutService, useValue: widget }, { provide: AuthService, useValue: { getUserId: () => 3, getSessionVersion: () => 1 } },
      { provide: AddressService, useValue: addressApi }, { provide: ProductService, useValue: productApi },
      { provide: ToastService, useValue: { show: jasmine.createSpy('show') } }
    ] });
  });
  afterEach(() => TestBed.resetTestingModule());
  function make(method: 'COD' | 'Razorpay' = 'COD') {
    component = TestBed.runInInjectionContext(() => new CheckoutComponent());
    component.selectAddress(address);
    component.paymentMethod = method;
    return component;
  }
  it('persists before POST; resumes the identical payload after 503 and navigates only on confirmation', async () => {
    backend.checkout.and.callFake(r => {
      expect(saved?.request).toEqual(r);
      return throwError(() => new HttpErrorResponse({ status: 503 }));
    });
    make();
    await component.placeOrder();
    const first = backend.checkout.calls.mostRecent().args[0];
    expect(saved?.request).toEqual(first);
    expect(router.navigate).not.toHaveBeenCalled();
    backend.checkout.and.callFake(r => of({ ...order, checkoutId: r.checkoutId }));
    // Changing form values cannot mutate the saved request.
    component.paymentMethod = 'Razorpay';
    await component.placeOrder();
    expect(backend.checkout.calls.mostRecent().args[0]).toEqual(first);
    expect(saved).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/order-success'], { queryParams: { id: 99 } });
  });
  it('does not create an order while Razorpay is not configured', async () => {
    widget.prepare.and.rejectWith(new Error('Missing test key'));
    make('Razorpay');
    await component.placeOrder();
    expect(backend.checkout).not.toHaveBeenCalled();
    expect(saved).toBeNull();
  });
  it('retains pending online checkout when widget is closed; no fabricated success', async () => {
    backend.checkout.and.callFake(r => of({ ...online, checkoutId: r.checkoutId }));
    widget.open.and.resolveTo(null);
    make('Razorpay');
    await component.placeOrder();
    expect(saved?.orderId).toBe(99);
    expect(backend.verifyPayment).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
  it('persists verification pending and reconciles instead of reopening after verification failure', async () => {
    backend.checkout.and.callFake(r => of({ ...online, checkoutId: r.checkoutId }));
    widget.open.and.resolveTo(verification);
    backend.verifyPayment.and.returnValue(throwError(() => new HttpErrorResponse({ status: 503 })));
    make('Razorpay');
    await component.placeOrder();
    expect(saved?.verificationPending).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();
    const pending = { ...online, checkoutId: saved!.request.checkoutId };
    backend.getOrder.and.returnValue(of(pending));
    backend.reconcile.and.returnValue(of({ ...pending, status: 'Confirmed', paymentStatus: 'Paid' }));
    await component.placeOrder();
    expect(widget.open).toHaveBeenCalledTimes(1);
    expect(backend.reconcile).toHaveBeenCalledWith(99);
    expect(router.navigate).toHaveBeenCalled();
  });
  it('blocks double-clicks while a request is pending', async () => {
    const pending = new Subject<CustomerOrder>();
    backend.checkout.and.returnValue(pending);
    make();
    const first = component.placeOrder();
    await component.placeOrder();
    while (!backend.checkout.calls.count()) await Promise.resolve();
    pending.next({ ...order, checkoutId: saved!.request.checkoutId }); pending.complete();
    await first;
    expect(backend.checkout).toHaveBeenCalledTimes(1);
  });
  it('refuses to submit an unsaved address without consent', async () => {
    addressApi.getAddresses.and.returnValue(of([]));
    make();
    await component.placeOrder();
    expect(addressApi.saveAddress).not.toHaveBeenCalled();
    expect(backend.checkout).not.toHaveBeenCalled();
  });
  it('uses a saved address ID and Buy Now product/quantity, not cart lines, after refreshing the product', async () => {
    route.snapshot.queryParamMap = convertToParamMap({ buyNow: '17' });
    productApi.getProduct.and.returnValue(of({ id: 17, name: 'New Watch', price: 550, stock: 2, brand: '', image: '',
      category: 'Watch', description: '' }));
    backend.checkout.and.callFake(r => of({ ...order, checkoutId: r.checkoutId, isBuyNow: true, totalAmount: 550 }));
    make();
    await component.placeOrder();
    expect(backend.checkout.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({
      addressId: 8, expectedTotal: 550, buyNowProductId: 17, buyNowQuantity: 1
    }));
    expect(dispatch.calls.allArgs().some(args => args[0].type === loadCart.type)).toBeFalse();
  });
  it('does not discard a rejected attempt with an existing pending order', async () => {
    saved = { request, rejected: true };
    backend.getOrders.and.returnValue(of([{ ...online, checkoutId: request.checkoutId }]));
    make();
    await component.resetRejectedCheckout();
    expect(saved).not.toBeNull();
  });
});
