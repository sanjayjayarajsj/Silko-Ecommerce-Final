import { createFeatureSelector, createSelector } from '@ngrx/store';
import { CartState } from './cart.state';
import { selectProducts } from '../products/products.selectors';

export const selectCartState = createFeatureSelector<CartState>('cart');
// Brand is supplied by the real catalog when it is loaded; price and
// availability always come from the server cart, not the catalog cache.
export const selectCartItems = createSelector(selectCartState, selectProducts, (state, products) =>
  state.items.map(item => ({
    ...item, product: { ...item.product, brand: products.find(p => p.id === item.product.id)?.brand ?? '' }
  })));
export const selectCartBusy = createSelector(selectCartState, state => state.pending > 0);
export const selectCartError = createSelector(selectCartState, state => state.error);
export const selectCartCount = createSelector(selectCartItems, items => items.reduce((total, item) => total + item.quantity, 0));
export const selectCartTotal = createSelector(selectCartItems, items => items.reduce((total, item) => total + item.product.price * item.quantity, 0));
