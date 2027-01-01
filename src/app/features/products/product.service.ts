import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, EMPTY, expand, map, reduce } from 'rxjs';
import { Product } from './product.model';
import { API_URL, PRODUCT_API_URL } from '../../core/config/api.config';

import { ApiResponse, requireData } from '../../core/models/api-response';
import { PRODUCT_IMAGE_PLACEHOLDER } from '../../shared/image-fallback';

export interface ProductQuery {
  search?: string;
  brand?: string;
  categoryId?: number;
  minPrice?: number;
  maxPrice?: number;
  isFeatured?: boolean;
  sortBy?: string;
  page?: number;
  pageSize?: number;
}

export interface ProductPage<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface CategoryDto {
  id: number;
  name: string;
}

interface ProductDto {
  id: number;
  name: string;
  brand: string;
  price: number;
  discountPrice: number | null;
  stock: number;
  category: string;
  isFeatured: boolean;
  imageUrl: string | null;
}

interface ProductDetailsDto extends ProductDto {
  description: string;
  images: string[];
  specifications: { name: string; value: string }[];
}

function toProduct(dto: ProductDto): Product {
  return {
    id: dto.id, name: dto.name, brand: dto.brand,
    price: dto.discountPrice ?? dto.price,
    stock: dto.stock, category: dto.category,
    isFeatured: dto.isFeatured,
    image: dto.imageUrl || PRODUCT_IMAGE_PLACEHOLDER,
    description: ''
  };
}

@Injectable({ providedIn: 'root' })
export class ProductService {
  private http = inject(HttpClient);
  private readonly url = `${API_URL}/products`;

  private fetchAll(): Observable<Product[]> {
    return this.http.get<Product[]>(this.url);
  }

  private readonly catalogUrl = `${PRODUCT_API_URL}/product`;

  getCategories(): Observable<CategoryDto[]> {
    return this.http.get<ApiResponse<CategoryDto[]>>(`${PRODUCT_API_URL}/category`).pipe(map(requireData));
  }

  getProductPage(query: ProductQuery = {}): Observable<ProductPage<Product>> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries({ page: 1, pageSize: 12, ...query })) {
      if (value !== undefined && value !== null && value !== '') {
        params = params.set(key, String(value));
      }
    }
    return this.http.get<ApiResponse<ProductPage<ProductDto>>>(this.catalogUrl, { params }).pipe(
      map(requireData),
      map(page => ({ ...page, items: page.items.map(toProduct) }))
    );
  }

  // Used for the existing NgRx home/related-products list and the shop's
  // global filter counts. Read every API page, never the old db.json.
  getProducts(query: ProductQuery = {}): Observable<Product[]> {
    return this.getProductPage({ ...query, page: 1 }).pipe(
      expand(page => page.items.length && page.page * page.pageSize < page.totalCount
        ? this.getProductPage({ ...query, page: page.page + 1, pageSize: page.pageSize })
        : EMPTY),
      reduce((all, page) => [...all, ...page.items], [] as Product[])
    );
  }

  // Legacy admin methods below are retained for Day 14. Do not use them in the shop.
  getAllProducts(): Observable<Product[]> {
    return this.fetchAll();
  }

  // Deleted products only, newest deletion first.
  getDeletedProducts(): Observable<Product[]> {
    return this.fetchAll().pipe(
      map(list =>
        list
          .filter(p => p.isDeleted)
          .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''))
      )
    );
  }

  getProduct(id: number): Observable<Product> {
    return this.http.get<ApiResponse<ProductDetailsDto>>(`${this.catalogUrl}/${id}`).pipe(
      map(requireData),
      map(dto => ({
        ...toProduct(dto),
        description: dto.description,
        images: [...new Set([dto.imageUrl, ...(dto.images ?? [])].filter((url): url is string => !!url))],
        specifications: dto.specifications ?? []
      }))
    );
  }

  addProduct(product: Omit<Product, 'id'>): Observable<Product> {
    return this.http.post<Product>(this.url, product);
  }

  updateProduct(id: number, product: Partial<Product>): Observable<Product> {
    return this.http.patch<Product>(`${this.url}/${id}`, product);
  }

  // Soft delete: just flags the product.
  softDeleteProduct(id: number): Observable<Product> {
    return this.http.patch<Product>(`${this.url}/${id}`, {
      isDeleted: true,
      deletedAt: new Date().toISOString()
    });
  }

  restoreProduct(id: number): Observable<Product> {
    return this.http.patch<Product>(`${this.url}/${id}`, {
      isDeleted: false,
      deletedAt: null
    });
  }

  // Permanent delete (only used from the Deleted Products page now).
  deleteProduct(id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`);
  }
}
