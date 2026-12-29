import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProductService } from './product.service';
import { ReviewService } from './review.service';
import { PRODUCT_API_URL, ORDER_API_URL } from '../../core/config/api.config';
import { PRODUCT_IMAGE_PLACEHOLDER } from '../../shared/image-fallback';

describe('Day 12 catalog integration', () => {
  let products: ProductService;
  let reviews: ReviewService;
  let http: HttpTestingController;
  const url = PRODUCT_API_URL + '/product';
  const dto = { id: 49, name: 'Watch', brand: 'Casio', price: 5000, discountPrice: 4000,
    category: 'Digital', stock: 4, isFeatured: true, imageUrl: null };
  const envelope = (data: unknown) => ({ success: true, message: 'OK', data, errors: null });
  const page = (items: unknown[], totalCount = 1, page = 1, pageSize = 12) =>
    envelope({ items, totalCount, page, pageSize });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    products = TestBed.inject(ProductService);
    reviews = TestBed.inject(ReviewService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    TestBed.resetTestingModule();
  });

  it('sends catalog filters and pagination and maps the discounted price and missing image', () => {
    products.getProductPage({ brand: 'Casio', search: 'watch', categoryId: 5,
      minPrice: 1000, maxPrice: 5000, sortBy: 'price_asc', page: 2, pageSize: 12 }).subscribe(result => {
      expect(result.totalCount).toBe(13);
      expect(result.page).toBe(2);
      expect(result.items[0]).toEqual(jasmine.objectContaining({
        id: 49, stock: 4, price: 4000, image: PRODUCT_IMAGE_PLACEHOLDER, category: 'Digital'
      }));
      expect(result.items[0].ratingCount).toBeUndefined();
    });
    const req = http.expectOne(r => r.url === url);
    expect(req.request.method).toBe('GET');
    expect(req.request.params.get('brand')).toBe('Casio');
    expect(req.request.params.get('search')).toBe('watch');
    expect(req.request.params.get('categoryId')).toBe('5');
    expect(req.request.params.get('minPrice')).toBe('1000');
    expect(req.request.params.get('maxPrice')).toBe('5000');
    expect(req.request.params.get('sortBy')).toBe('price_asc');
    expect(req.request.params.get('page')).toBe('2');
    req.flush(page([dto], 13, 2));
  });

  it('walks every server page for the existing NgRx catalog', () => {
    products.getProducts({ pageSize: 1 }).subscribe(result => expect(result.map(p => p.id)).toEqual([49, 50]));
    http.expectOne(r => r.url === url && r.params.get('page') === '1').flush(page([dto], 2, 1, 1));
    http.expectOne(r => r.url === url && r.params.get('page') === '2').flush(page([{ ...dto, id: 50 }], 2, 2, 1));
  });

  it('uses the detail endpoint and preserves the primary image, specifications and original price', () => {
    products.getProduct(49).subscribe(product => {
      expect(product.price).toBe(5000);
      expect(product.description).toBe('A watch');
      expect(product.images).toEqual(['https://example.invalid/first.png', 'https://example.invalid/second.png']);
      expect(product.specifications).toEqual([{ name: 'Movement', value: 'Quartz' }]);
    });
    http.expectOne(url + '/49').flush(envelope({ ...dto, discountPrice: null,
      imageUrl: 'https://example.invalid/first.png', description: 'A watch',
      images: ['https://example.invalid/first.png', 'https://example.invalid/second.png'],
      specifications: [{ name: 'Movement', value: 'Quartz' }] }));
  });

  it('loads category IDs from the real category API', () => {
    products.getCategories().subscribe(categories => expect(categories).toEqual([{ id: 5, name: 'Digital' }]));
    http.expectOne(PRODUCT_API_URL + '/category').flush(envelope([{ id: 5, name: 'Digital' }]));
  });

  it('rejects an unsuccessful response envelope', () => {
    products.getProductPage().subscribe({ next: () => fail('Expected error'), error: error => expect(error.message).toBe('Failed') });
    http.expectOne(r => r.url === url).flush({ success: false, message: 'Failed', data: null, errors: null });
  });

  it('uses the real review page and its aggregate values', () => {
    reviews.getReviewPage(49, 2).subscribe(result => {
      expect(result.totalCount).toBe(8);
      expect(result.averageRating).toBe(4.5);
      expect(result.items[0].rating).toBe(5);
    });
    const req = http.expectOne(r => r.url === PRODUCT_API_URL + '/products/49/reviews');
    expect(req.request.params.get('page')).toBe('2');
    req.flush(envelope({ items: [{ id: 7, productId: 49, rating: 5, comment: 'Good', isHidden: false,
      createdAt: '2026-12-29T00:00:00Z', updatedAt: null }], totalCount: 8, averageRating: 4.5, page: 2, pageSize: 5 }));
  });

  it('checks eligibility and uses authenticated mine routes, never a public review ID', () => {
    reviews.canReview(49).subscribe(allowed => expect(allowed).toBeFalse());
    http.expectOne(ORDER_API_URL + '/order-lifecycle/review-eligibility/49').flush(envelope(false));
    reviews.saveMyReview(49, { rating: 5, comment: 'Good' }).subscribe();
    const put = http.expectOne(PRODUCT_API_URL + '/products/49/reviews/mine');
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ rating: 5, comment: 'Good' });
    put.flush(envelope(null));
    reviews.deleteMyReview(49).subscribe();
    const del = http.expectOne(PRODUCT_API_URL + '/products/49/reviews/mine');
    expect(del.request.method).toBe('DELETE');
    del.flush(envelope(null));
  });
});
