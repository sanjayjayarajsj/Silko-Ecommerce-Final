import { provideRouter } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { Actions } from '@ngrx/effects';
import { Subject } from 'rxjs';
import { CartService } from './cart.service';
import { WishlistService } from '../wishlist/wishlist.service';
import { AddressService } from '../address/address.service';
import { AuthService, AUTH_BROWSER_LOCKS } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ORDER_API_URL, USER_API_URL } from '../../core/config/api.config';
import { CartEffects } from '../../store/cart/cart.effects';
import { cartReducer } from '../../store/cart/cart.reducer';
import { initialCartState } from '../../store/cart/cart.state';
import { addToCart, loadCartSuccess, clearCart, cartFailure, updateCartQuantity } from '../../store/cart/cart.actions';

describe('Day 12 shopping and account HTTP contracts', () => {
  let http: HttpTestingController;
  let cart: CartService;
  let wishlist: WishlistService;
  let addresses: AddressService;
  let auth: AuthService;
  const cartUrl = ORDER_API_URL + '/cart';
  const wishlistUrl = ORDER_API_URL + '/wishlist';
  const addressUrl = USER_API_URL + '/address';
  const profileUrl = USER_API_URL + '/profile';
  const envelope = (data: unknown) => ({ success: true, message: 'OK', data, errors: null });
  const dto = { id: 17, productId: 42, name: 'Test watch', imageUrl: null, price: 500, quantity: 2, isAvailable: false };
  const address = { fullName: 'Test Customer', phone: '9999999999', address: 'Test Road 12', city: 'Test City', state: 'Kerala', pincode: '673001', type: 'Work' as const, userId: 3 };
  const addressDto = { id: 8, fullName: address.fullName, phone: address.phone, addressLine: address.address, city: address.city, state: address.state, pinCode: address.pincode, country: 'India', isDefault: true };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: AUTH_BROWSER_LOCKS, useValue: false },
      { provide: ToastService, useValue: { show: () => {} } }] });
    http = TestBed.inject(HttpTestingController);
    cart = TestBed.inject(CartService);
    wishlist = TestBed.inject(WishlistService);
    addresses = TestBed.inject(AddressService);
    auth = TestBed.inject(AuthService);
  });
  afterEach(() => { http.verify(); TestBed.resetTestingModule(); });

  it('loads cart ownership via JWT route and maps authoritative prices and availability', () => {
    cart.getCart().subscribe(items => {
      expect(items[0].product.id).toBe(42);
      expect(items[0].product.price).toBe(500);
      expect(items[0].quantity).toBe(2);
      expect(items[0].isAvailable).toBeFalse();
      expect(items[0].product.image).toBeTruthy();
    });
    http.expectOne(cartUrl).flush(envelope([dto]));
  });

  it('adds only product ID and quantity, uses product ID for quantity and deletion', () => {
    cart.addToCart(42).subscribe();
    const add = http.expectOne(cartUrl);
    expect(add.request.method).toBe('POST');
    expect(add.request.body).toEqual({ productId: 42, quantity: 1 });
    add.flush(envelope(null));
    cart.updateCart(42, 3).subscribe();
    const put = http.expectOne(cartUrl + '/42');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ quantity: 3 });
    put.flush(envelope(null));
    cart.removeFromCart(42).subscribe();
    const del = http.expectOne(cartUrl + '/42');
    expect(del.request.method).toBe('DELETE');
    del.flush(envelope(null));
  });

  it('surfaces unsuccessful mutation envelopes instead of pretending success', () => {
    cart.updateCart(42, 3).subscribe({ next: () => fail('Expected failure'), error: error => expect(error.message).toBe('Not enough stock') });
    http.expectOne(cartUrl + '/42').flush({ success: false, message: 'Not enough stock', data: null, errors: null });
  });

  it('loads wishlist and sends no user ID or fabricated product payload', () => {
    wishlist.getWishlist().subscribe(items => expect(items[0].product.id).toBe(42));
    http.expectOne(wishlistUrl).flush(envelope([dto]));
    wishlist.addToWishlist(42).subscribe();
    const post = http.expectOne(wishlistUrl + '/42');
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toBeNull();
    post.flush(envelope(null));
    wishlist.removeFromWishlist(42).subscribe();
    const del = http.expectOne(wishlistUrl + '/42');
    expect(del.request.method).toBe('DELETE');
    del.flush(envelope(null));
  });

  it('maps addressLine, state, pinCode, country and server default status', () => {
    addresses.getAddresses().subscribe(items => expect(items[0]).toEqual(jasmine.objectContaining({
      id: 8, address: 'Test Road 12', state: 'Kerala', pincode: '673001', country: 'India', isDefault: true
    })));
    http.expectOne(addressUrl).flush(envelope([addressDto]));
  });

  it('creates and edits addresses with only SaveAddressDto fields; uses separate default and remove routes', () => {
    const body = { fullName: address.fullName, phone: address.phone, addressLine: address.address, city: address.city, state: address.state, pinCode: address.pincode };
    addresses.saveAddress(address).subscribe();
    const post = http.expectOne(addressUrl);
    expect(post.request.method).toBe('POST');
    expect(post.request.body).toEqual(body);
    post.flush(envelope(null));
    addresses.saveAddress(address, 8).subscribe();
    const put = http.expectOne(addressUrl + '/8');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual(body);
    put.flush(envelope(null));
    addresses.setDefaultAddress(8).subscribe();
    const set = http.expectOne(addressUrl + '/8/default');
    expect(set.request.method).toBe('PUT');
    expect(set.request.body).toBeNull();
    set.flush(envelope(null));
    addresses.removeAddress(8).subscribe();
    const del = http.expectOne(addressUrl + '/8');
    expect(del.request.method).toBe('DELETE');
    del.flush(envelope(null));
  });

  it('rejects missing state rather than inventing an address field', () => {
    addresses.saveAddress({ ...address, state: undefined }).subscribe({ next: () => fail('Expected validation error'), error: error => expect(error.message).toContain('State') });
    http.expectNone(addressUrl);
  });

  it('updates own profile using PUT, preserving the stored picture, and changes password using its documented route', () => {
    auth.login('test@example.invalid', 'examplePassword').subscribe();
    http.expectOne(USER_API_URL + '/auth/browser/login').flush(envelope({ id: 3, name: 'Test Customer', email: 'test@example.invalid', role: 'User', accessToken: 'test-access' }));
    auth.updateName(3, 'Updated Customer').subscribe(user => expect(user.name).toBe('Updated Customer'));
    const profile = { id: 3, name: 'Test Customer', email: 'test@example.invalid', role: 'User', profilePicture: 'https://example.invalid/photo.png' };
    http.expectOne(profileUrl).flush(envelope(profile));
    const put = http.expectOne(profileUrl);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ name: 'Updated Customer', profilePicture: profile.profilePicture });
    put.flush(envelope(null));
    http.expectOne(profileUrl).flush(envelope({ ...profile, name: 'Updated Customer' }));
    auth.changePassword('examplePassword', 'newExamplePassword').subscribe();
    const change = http.expectOne(profileUrl + '/change-password');
    expect(change.request.method).toBe('PUT');
    expect(change.request.body).toEqual({ currentPassword: 'examplePassword', newPassword: 'newExamplePassword' });
    change.flush(envelope(null));
  });
});

describe('Day 12 cart server-confirmed state', () => {
  it('does not add a local item before the API confirms; clearCart only clears local state', () => {
    const action = addToCart({ product: { id: 42 }, userId: 3 });
    const waiting = cartReducer(initialCartState, action);
    expect(waiting.items).toEqual([]);
    expect(waiting.pending).toBe(1);
    const loaded = cartReducer(waiting, loadCartSuccess({ items: [
      { id: 17, product: { id: 42, name: 'Watch', brand: '', image: '', price: 500 }, quantity: 1, isAvailable: true }
    ] }));
    expect(loaded.items.length).toBe(1);
    expect(loaded.pending).toBe(0);
    const changing = cartReducer(loaded, updateCartQuantity({ productId: 42, quantity: 2 }));
    const rejected = cartReducer(changing, cartFailure({ error: 'Insufficient stock' }));
    expect(rejected.items[0].quantity).toBe(1);
    expect(rejected.error).toBe('Insufficient stock');
    expect(cartReducer(rejected, clearCart())).toEqual(initialCartState);
  });

  it('serializes cart mutations and never calls a DELETE on logout', () => {
    const actions$ = new Subject<any>();
    let version = 1;
    TestBed.configureTestingModule({ providers: [
      provideHttpClient(), provideHttpClientTesting(), CartEffects,
      { provide: Actions, useValue: new Actions(actions$) },
      { provide: AuthService, useValue: { getSessionVersion: () => version, getUserId: () => 3, getRole: () => 'user' } },
      { provide: ToastService, useValue: { show: () => {} } }
    ] });
    const http = TestBed.inject(HttpTestingController);
    const effects = TestBed.inject(CartEffects);
    const subscription = effects.request$.subscribe();
    const url = ORDER_API_URL + '/cart';
    actions$.next(updateCartQuantity({ productId: 42, quantity: 2 }));
    actions$.next(updateCartQuantity({ productId: 42, quantity: 3 }));
    // The second PUT must wait for both the first mutation and its reload.
    const first = http.expectOne(url + '/42');
    expect(first.request.body).toEqual({ quantity: 2 });
    first.flush({ success: true, message: 'OK', data: null, errors: null });
    http.expectOne(url).flush({ success: true, message: 'OK', data: [], errors: null });
    const second = http.expectOne(url + '/42');
    expect(second.request.body).toEqual({ quantity: 3 });
    version++;
    actions$.next(clearCart());
    expect(second.cancelled).toBeTrue();
    http.expectNone(request => request.method === 'DELETE');
    subscription.unsubscribe();
    http.verify();
    TestBed.resetTestingModule();
  });
});
