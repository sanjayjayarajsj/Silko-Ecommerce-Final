import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { EMPTY, catchError, concatMap, filter, map, of, switchMap, takeUntil, tap, throwError } from 'rxjs';
import { CartService } from '../../features/cart/cart.service';
import { loadCart, loadCartSuccess, addToCart, removeFromCart, updateCartQuantity, clearCart, cartFailure } from './cart.actions';
import { MAX_PRODUCTS_IN_CART, MAX_QUANTITY_PER_PRODUCT } from './cart.state';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { apiErrorMessage } from '../../core/models/api-response';

@Injectable()
export class CartEffects {
  private auth = inject(AuthService);
  private actions$ = inject(Actions);
  private service = inject(CartService);
  private toast = inject(ToastService);

  // Serialize reads and writes. A later click cannot cancel an earlier write.
  request$ = createEffect(() => this.actions$.pipe(
    ofType(loadCart, addToCart, removeFromCart, updateCartQuantity),
    map(action => ({ action, version: this.auth.getSessionVersion(), userId: this.auth.getUserId() })),
    concatMap(({ action, version, userId }) => {
      if (version !== this.auth.getSessionVersion()) return EMPTY;
      if (!userId || this.auth.getRole() !== 'user') return of(cartFailure({ error: 'Please log in as a customer.' }));
      const stillCurrent = () => version === this.auth.getSessionVersion();
      const read = () => this.service.getCart();
      let result$ = read;
      let message = '';
      if (action.type === addToCart.type) {
        if (action.userId !== userId) return of(cartFailure({ error: 'Session changed.' }));
        message = 'Added to cart';
        result$ = () => read().pipe(switchMap(items => {
          if (!stillCurrent()) return EMPTY;
          // The server POST increments an existing line; the UI's Add button must not.
          if (items.some(item => item.product.id === action.product.id)) {
            message = 'Product is already in your cart';
            return of(items);
          }
          if (items.length >= MAX_PRODUCTS_IN_CART) return throwError(() => new Error('Your cart is full.'));
          return this.service.addToCart(action.product.id).pipe(switchMap(read));
        }));
      } else if (action.type === removeFromCart.type) {
        message = 'Removed from cart';
        result$ = () => this.service.removeFromCart(action.productId).pipe(switchMap(read));
      } else if (action.type === updateCartQuantity.type) {
        if (!Number.isInteger(action.quantity) || action.quantity < 1 || action.quantity > MAX_QUANTITY_PER_PRODUCT)
          return of(cartFailure({ error: 'Invalid cart quantity.' }));
        result$ = () => this.service.updateCart(action.productId, action.quantity).pipe(switchMap(read));
      }
      return result$().pipe(
        takeUntil(this.actions$.pipe(ofType(clearCart))),
        filter(stillCurrent),
        tap(() => { if (message) this.toast.show(message); }),
        map(items => loadCartSuccess({ items })),
        catchError(error => {
          if (!stillCurrent()) return EMPTY;
          const text = apiErrorMessage(error);
          this.toast.show(text);
          return of(cartFailure({ error: text }));
        })
      );
    })
  ));
}
