import { createFeatureSelector, createSelector } from '@ngrx/store';
import { WishlistState } from './wishlist.state';
import { selectProducts } from '../products/products.selectors';

export const selectWishlistState = createFeatureSelector<WishlistState>('wishlist');
export const selectWishlistItems = createSelector(selectWishlistState, selectProducts, (state, products) =>
  state.items.map(item => ({
    ...item, product: { ...item.product, brand: products.find(p => p.id === item.product.id)?.brand ?? '' }
  })));
export const selectWishlistBusy = createSelector(selectWishlistState, state => state.pending > 0);
export const selectWishlistError = createSelector(selectWishlistState, state => state.error);
export const selectWishlistCount = createSelector(selectWishlistItems, items => items.length);
