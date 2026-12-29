import { createReducer, on } from '@ngrx/store';
import { addToWishlist, removeFromWishlist, loadwishlist, loadwishlistsuccess, clearWishlist, wishlistFailure } from './wishlist.actions';
import { initialWishlistState } from './wishlist.state';

export const wishlistReducer = createReducer(initialWishlistState,
  on(loadwishlist, addToWishlist, removeFromWishlist, state => ({
    ...state, pending: state.pending + 1, error: null
  })),
  on(loadwishlistsuccess, (state, { items }) => ({
    ...state, items, pending: Math.max(0, state.pending - 1), error: null
  })),
  on(wishlistFailure, (state, { error }) => ({
    ...state, pending: Math.max(0, state.pending - 1), error
  })),
  on(clearWishlist, () => initialWishlistState)
);
