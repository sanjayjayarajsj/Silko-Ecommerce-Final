import { ShoppingProduct } from '../cart/cart.state';

export interface WishlistItem {
  product: ShoppingProduct;
  isAvailable: boolean;
}
export interface WishlistState {
  items: WishlistItem[];
  pending: number;
  error: string | null;
}
export const initialWishlistState: WishlistState = { items: [], pending: 0, error: null };
export const MAX_PRODUCTS_IN_WISHLIST = 5;
