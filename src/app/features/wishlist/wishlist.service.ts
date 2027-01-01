import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { WishlistItem } from '../../store/wishlist/wishlist.state';
import { ORDER_API_URL } from '../../core/config/api.config';
import { ApiResponse, requireData, requireSuccess } from '../../core/models/api-response';
import { PRODUCT_IMAGE_PLACEHOLDER } from '../../shared/image-fallback';

interface WishlistItemDto {
  productId: number;
  name: string;
  imageUrl: string | null;
  price: number;
  isAvailable: boolean;
}

@Injectable({ providedIn: 'root' })
export class WishlistService {
  private http = inject(HttpClient);
  private readonly url = `${ORDER_API_URL}/wishlist`;

  getWishlist(): Observable<WishlistItem[]> {
    return this.http.get<ApiResponse<WishlistItemDto[]>>(this.url).pipe(
      map(requireData),
      map(items => items.map(item => ({
        isAvailable: item.isAvailable,
        product: { id: item.productId, name: item.name, brand: '',
          image: item.imageUrl || PRODUCT_IMAGE_PLACEHOLDER, price: item.price }
      })))
    );
  }

  addToWishlist(productId: number): Observable<void> {
    return this.http.post<ApiResponse<unknown>>(`${this.url}/${productId}`, null)
      .pipe(map(response => { requireSuccess(response); }));
  }

  removeFromWishlist(productId: number): Observable<void> {
    return this.http.delete<ApiResponse<unknown>>(`${this.url}/${productId}`)
      .pipe(map(response => { requireSuccess(response); }));
  }
}
