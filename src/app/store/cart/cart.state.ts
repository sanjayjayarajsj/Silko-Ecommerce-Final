import { Product } from '../../features/products/product.model';

// OrderService returns a product summary, not a full Product or a stock count.
export type ShoppingProduct = Pick<Product, 'id' | 'name' | 'brand' | 'image' | 'price'>;
export interface CartItem {
  id: number;
  product: ShoppingProduct;
  quantity: number;
  isAvailable: boolean;
}
export interface CartState {
  items: CartItem[];
  pending: number;
  error: string | null;
}
export const initialCartState: CartState = { items: [], pending: 0, error: null };
export const MAX_QUANTITY_PER_PRODUCT = 5;
export const MAX_PRODUCTS_IN_CART = 5;
