import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { CartItem } from '../../store/cart/cart.state';
import { ORDER_API_URL } from '../../core/config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../../core/models/api-response';
import { PRODUCT_IMAGE_PLACEHOLDER } from '../../shared/image-fallback';

interface CartItemDto {
  id: number;
  productId: number;
  name: string;
  imageUrl: string | null;
  price: number;
  quantity: number;
  isAvailable: boolean;
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private http = inject(HttpClient);
  private readonly url = `${ORDER_API_URL}/cart`;

  getCart(): Observable<CartItem[]> {
    return this.http.get<ApiResponse<CartItemDto[]>>(this.url).pipe(
      map(requireData),
      map(items => items.map(item => ({
        id: item.id, quantity: item.quantity, isAvailable: item.isAvailable,
        product: { id: item.productId, name: item.name, brand: '',
          image: item.imageUrl || PRODUCT_IMAGE_PLACEHOLDER, price: item.price }
      })))
    );
  }

  addToCart(productId: number, quantity = 1): Observable<void> {
    return this.http.post<ApiResponse<unknown>>(this.url, { productId, quantity })
      .pipe(map(response => { requireSuccess(response); }));
  }

  updateCart(productId: number, quantity: number): Observable<void> {
    return this.http.put<ApiResponse<unknown>>(`${this.url}/${productId}`, { quantity })
      .pipe(map(response => { requireSuccess(response); }));
  }

  removeFromCart(productId: number): Observable<void> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${productId}`)
      .pipe(map(response => { requireSuccess(response); }));
  }
}
