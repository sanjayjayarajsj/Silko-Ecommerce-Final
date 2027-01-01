import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_URL, PRODUCT_API_URL, ORDER_API_URL } from '../../core/config/api.config';
import { Review } from './review.model';

import { ApiResponse, requireData, requireSuccess } from '../../core/models/api-response';

export interface PublicReview {
  id: number;
  productId: number;
  rating: number;
  comment: string | null;
  isHidden: boolean;
  createdAt: string;
  updatedAt: string | null;
}
export interface ReviewPage {
  items: PublicReview[];
  totalCount: number;
  averageRating: number;
  page: number;
  pageSize: number;
}

@Injectable({ providedIn: 'root' })
export class ReviewService {
  private http = inject(HttpClient);
  private readonly url = `${API_URL}/reviews`;

  private productReviews(productId: number): string {
    return `${PRODUCT_API_URL}/products/${productId}/reviews`;
  }

  getReviewPage(productId: number, page = 1): Observable<ReviewPage> {
    const params = new HttpParams().set('page', page).set('pageSize', 5);
    return this.http.get<ApiResponse<ReviewPage>>(this.productReviews(productId), { params }).pipe(map(requireData));
  }

  canReview(productId: number): Observable<boolean> {
    return this.http.get<ApiResponse<boolean>>(`${ORDER_API_URL}/order-lifecycle/review-eligibility/${productId}`).pipe(map(requireData));
  }

  saveMyReview(productId: number, input: { rating: number; comment: string }): Observable<void> {
    return this.http.put<ApiResponse<unknown>>(`${this.productReviews(productId)}/mine`, input).pipe(map(response => { requireSuccess(response); }));
  }

  deleteMyReview(productId: number): Observable<void> {
    return this.http.delete<ApiResponse<unknown>>(`${this.productReviews(productId)}/mine`).pipe(map(response => { requireSuccess(response); }));
  }

  // Every review of every watch, newest first (used by the admin Reviews page)
  getAllReviews(): Observable<Review[]> {
    return this.http.get<Review[]>(`${this.url}?_sort=createdAt&_order=desc`);
  }

  // Legacy admin moderation (Day 14).
  deleteReview(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}