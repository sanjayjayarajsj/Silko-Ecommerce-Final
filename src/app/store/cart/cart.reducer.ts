import { createReducer, on } from '@ngrx/store';
import { addToCart, removeFromCart, updateCartQuantity, clearCart, loadCart, loadCartSuccess, cartFailure } from './cart.actions';
import { initialCartState } from './cart.state';

export const cartReducer = createReducer(initialCartState,
  on(loadCart, addToCart, removeFromCart, updateCartQuantity, state => ({
    ...state, pending: state.pending + 1, error: null
  })),
  on(loadCartSuccess, (state, { items }) => ({
    ...state, items, pending: Math.max(0, state.pending - 1), error: null
  })),
  on(cartFailure, (state, { error }) => ({
    ...state, pending: Math.max(0, state.pending - 1), error
  })),
  // Logout clears browser state only. Never delete the customer's server cart.
  on(clearCart, () => initialCartState)
);
