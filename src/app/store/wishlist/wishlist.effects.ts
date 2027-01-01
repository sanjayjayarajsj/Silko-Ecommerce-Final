import { Injectable, inject } from '@angular/core';
import { Actions, createEffect, ofType } from '@ngrx/effects';
import { EMPTY, catchError, concatMap, filter, map, of, switchMap, takeUntil, tap, throwError } from 'rxjs';
import { WishlistService } from '../../features/wishlist/wishlist.service';
import { loadwishlist, loadwishlistsuccess, addToWishlist, removeFromWishlist, clearWishlist, wishlistFailure } from './wishlist.actions';
import { MAX_PRODUCTS_IN_WISHLIST } from './wishlist.state';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { apiErrorMessage } from '../../core/models/api-response';

@Injectable()
export class WishlistEffects {
  private auth = inject(AuthService);
  private actions$ = inject(Actions);
  private service = inject(WishlistService);
  private toast = inject(ToastService);

  request$ = createEffect(() => this.actions$.pipe(
    ofType(loadwishlist, addToWishlist, removeFromWishlist),
    map(action => ({ action, version: this.auth.getSessionVersion(), userId: this.auth.getUserId() })),
    concatMap(({ action, version, userId }) => {
      if (version !== this.auth.getSessionVersion()) return EMPTY;
      if (!userId || this.auth.getRole() !== 'user') return of(wishlistFailure({ error: 'Please log in as a customer.' }));
      const stillCurrent = () => version === this.auth.getSessionVersion();
      const read = () => this.service.getWishlist();
      let result$ = read;
      let message = '';
      if (action.type === addToWishlist.type) {
        if (action.userId !== userId) return of(wishlistFailure({ error: 'Session changed.' }));
        message = 'Added to Wishlist';
        result$ = () => read().pipe(switchMap(items => {
          if (!stillCurrent()) return EMPTY;
          if (items.some(item => item.product.id === action.product.id)) {
            message = 'Product is already in your wishlist';
            return of(items);
          }
          if (items.length >= MAX_PRODUCTS_IN_WISHLIST) return throwError(() => new Error('Your wishlist is full.'));
          return this.service.addToWishlist(action.product.id).pipe(switchMap(read));
        }));
      } else if (action.type === removeFromWishlist.type) {
        message = 'Removed from Wishlist';
        result$ = () => this.service.removeFromWishlist(action.productId).pipe(switchMap(read));
      }
      return result$().pipe(
        takeUntil(this.actions$.pipe(ofType(clearWishlist))),
        filter(stillCurrent),
        tap(() => { if (message) this.toast.show(message); }),
        map(items => loadwishlistsuccess({ items })),
        catchError(error => {
          if (!stillCurrent()) return EMPTY;
          const text = apiErrorMessage(error);
          this.toast.show(text);
          return of(wishlistFailure({ error: text }));
        })
      );
    })
  ));
}
