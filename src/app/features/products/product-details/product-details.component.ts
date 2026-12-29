import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal, toObservable, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CurrencyPipe, DatePipe, ViewportScroller } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { take, catchError, map, of, startWith, switchMap } from 'rxjs';
import { Product } from '../product.model';
import { ProductService } from '../product.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { ReviewService } from '../review.service';
import { loadProducts } from '../../../store/products/products.actions';
import { selectProducts } from '../../../store/products/products.selectors';
import { addToCart } from '../../../store/cart/cart.actions';
import { selectCartItems } from '../../../store/cart/cart.selectors';
import { MAX_PRODUCTS_IN_CART } from '../../../store/cart/cart.state';
import { addToWishlist, removeFromWishlist } from '../../../store/wishlist/wishlist.actions';
import { selectWishlistItems } from '../../../store/wishlist/wishlist.selectors';
import { MAX_PRODUCTS_IN_WISHLIST } from '../../../store/wishlist/wishlist.state';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { BuyNowService } from '../../checkout/buy-now.service';
import { handleImageError } from '../../../shared/image-fallback';
import { ProductCardComponent } from '../../../shared/product-card/product-card.component';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';

@Component({
  selector: 'app-product-details',
  standalone: true,
  imports: [ProductCardComponent, RouterLink, CurrencyPipe, DatePipe, ConfirmationDialogComponent],
  templateUrl: './product-details.component.html',
  styleUrl: './product-details.component.css'
})
export class ProductDetailsComponent {
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private store = inject(Store);
  private buyNowService = inject(BuyNowService);
  private toast = inject(ToastService);
  private title = inject(Title);
  private meta = inject(Meta);
  private reviewService = inject(ReviewService);
  private productService = inject(ProductService);
  private destroyRef = inject(DestroyRef);
  private scroller = inject(ViewportScroller);

  handleImageError = handleImageError;
  readonly ratingStars = [1, 2, 3, 4, 5];

  // ---------- which product? (read from the URL, so clicking a similar
  // watch just changes :id and everything below updates) ----------
  private params = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  private fragment = toSignal(this.route.fragment, { initialValue: this.route.snapshot.fragment });
  private scrolledToReviews = false;
  private productId = computed(() => {
    const id = Number(this.params().get('id'));
    return Number.isInteger(id) && id > 0 ? id : null;
  });

  // ---------- data from the store ----------
  private allProducts = this.store.selectSignal(selectProducts);
  private cartItems = this.store.selectSignal(selectCartItems);
  private wishlistItems = this.store.selectSignal(selectWishlistItems);

  private reloadDetail = signal(0);
  private detailRequest = computed(() => ({ id: this.productId(), reload: this.reloadDetail() }));
  private emptyDetail = { product: undefined as Product | undefined, status: 'loading' };
  private detail = toSignal(toObservable(this.detailRequest).pipe(
    switchMap(({ id }) => id === null
      ? of({ product: undefined, status: 'not-found' })
      : this.productService.getProduct(id).pipe(
        map(product => ({ product, status: 'ready' })),
        catchError((error: HttpErrorResponse) => of({ product: undefined,
          status: error.status === 404 ? 'not-found' : 'error' })),
        startWith(this.emptyDetail)
      ))
  ), { initialValue: this.emptyDetail });
  readonly product = computed(() => this.detail().product);
  readonly notFound = computed(() => this.detail().status === 'not-found');
  readonly showError = computed(() => this.detail().status === 'error');
  readonly showSkeleton = computed(() => this.detail().status === 'loading');

  readonly similarProducts = computed(() => {
    const current = this.product();
    if (!current) return [];
    return this.allProducts()
      .filter(product => product.category === current.category && product.id !== current.id)
      .slice(0, 4);
  });

  readonly inCart = computed(() => {
    const current = this.product();
    return !!current && this.cartItems().some(item => item.product.id === current.id);
  });

  readonly inWishlist = computed(() => {
    const current = this.product();
    return !!current && this.wishlistItems().some(item => item.product.id === current.id);
  });

  // Rows of the Specifications table: brand and style always, then every
  // specification the admin has filled in.
  readonly specRows = computed(() => {
    const current = this.product();
    if (!current) return [];
    const rows = [
      { label: 'Brand', value: current.brand },
      { label: 'Style', value: current.category }
    ];
    for (const specification of current.specifications ?? []) {
      rows.push({ label: specification.name, value: specification.value });
    }
    return rows;
  });

  // Reviews use their own API: the product DTO has no rating or reviewer identity.
  readonly loggedIn = this.authService.isLoggedIn();
  private reviewPageNumber = signal(1);
  private reloadReviews = signal(0);
  private reviewRequest = computed(() => ({
    id: this.productId(), page: this.reviewPageNumber(), reload: this.reloadReviews()
  }));
  private emptyReviews = { page: null as import('../review.service').ReviewPage | null, loading: true, failed: false };
  private reviewResult = toSignal(toObservable(this.reviewRequest).pipe(
    switchMap(({ id, page }) => id === null ? of({ ...this.emptyReviews, loading: false })
      : this.reviewService.getReviewPage(id, page).pipe(
        map(result => ({ page: result, loading: false, failed: false })),
        catchError(() => of({ page: null, loading: false, failed: true })),
        startWith(this.emptyReviews)
      ))
  ), { initialValue: this.emptyReviews });
  readonly reviewsLoaded = computed(() => !this.reviewResult().loading);
  readonly reviewsFailed = computed(() => this.reviewResult().failed);
  readonly reviews = computed(() => this.reviewResult().page?.items ?? []);
  readonly reviewCount = computed(() => this.reviewResult().page?.totalCount ?? 0);
  readonly rating = computed(() => this.reviewResult().page?.averageRating ?? 0);
  readonly reviewPage = computed(() => this.reviewResult().page?.page ?? 1);
  readonly moreReviews = computed(() => {
    const result = this.reviewResult().page;
    return !!result && result.page * result.pageSize < result.totalCount;
  });
  readonly eligibility = toSignal(toObservable(this.productId).pipe(
    switchMap(id => id !== null && this.authService.getRole() === 'user'
      ? this.reviewService.canReview(id).pipe(
        map(allowed => allowed ? 'eligible' : 'ineligible'),
        catchError(() => of('error')), startWith('loading')
      ) : of('ineligible'))
  ), { initialValue: 'loading' });
  readonly draftRating = signal(0);
  readonly draftComment = signal('');
  readonly submitting = signal(false);
  readonly formError = signal('');
  readonly pendingDelete = signal(false);
  readonly showForm = computed(() => this.eligibility() === 'eligible');

  // ---------- image gallery + hover zoom ----------
  private pickedImage = signal<string | null>(null);
  readonly mainImage = computed(() => this.pickedImage() ?? this.product()?.image ?? '');
  readonly gallery = computed(() => {
    const images = this.product()?.images ?? [];
    return images.length > 1 ? images : [];
  });
  readonly zoomOrigin = signal('center');
  readonly isZooming = signal(false);

  constructor() {
    // Refresh the product list on every visit, so price and stock are current.
    this.store.dispatch(loadProducts());

    // A different product: start from its main image again.
    effect(() => {
      this.productId();
      untracked(() => {
        this.pickedImage.set(null);
        this.isZooming.set(false);
      });
    });

    // Reset page and draft when navigating to another product.
    effect(() => {
      this.productId();
      untracked(() => {
        this.reviewPageNumber.set(1);
        this.draftRating.set(0);
        this.draftComment.set('');
        this.formError.set('');
        this.pendingDelete.set(false);
        this.submitting.set(false);
        this.scrolledToReviews = false;
      });
    });
      // A link like /products/5#reviews: the reviews are drawn a moment after the page
      // opens, so scroll to them once they exist (the router can't do it by itself).
      effect(() => {
        if (this.fragment() === 'reviews' && this.product() && !this.scrolledToReviews) {
          this.scrolledToReviews = true;
          setTimeout(() => this.scroller.scrollToAnchor('reviews'), 60);
        }
      });
    // Each product gets its own browser-tab title and search-engine description.
    effect(() => {
      const current = this.product();
      if (current) {
        this.title.setTitle(`${current.name} | SILKO`);
        const text = (current.description ?? '').trim();
        this.meta.updateTag({
          name: 'description',
          content: text.length > 155 ? `${text.slice(0, 152)}...` : text
        });
      } else if (this.notFound()) {
        this.title.setTitle('Watch not found | SILKO');
      }
    });
  }

  selectImage(image: string) {
    this.pickedImage.set(image);
  }

  onImageHover(event: MouseEvent) {
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    this.zoomOrigin.set(`${x}% ${y}%`);
    this.isZooming.set(true);
  }

  resetZoom() {
    this.isZooming.set(false);
  }

  retry() {
    this.reloadDetail.update(value => value + 1);
    this.reloadReviews.update(value => value + 1);
    this.store.dispatch(loadProducts());
  }

  // ---------- buttons ----------
  private requireLogin(): number | null {
    const userId = this.authService.getUserId();
    if (!userId) {
      this.toast.show('Please login to continue');
      this.router.navigate(['/login']);
      return null;
    }
    return userId;
  }

  addToCart() {
    const current = this.product();
    if (!current) return;

    // Already in the cart: the button becomes "Go to Cart"
    if (this.inCart()) {
      this.router.navigate(['/cart']);
      return;
    }

    const userId = this.requireLogin();
    if (userId === null) return;

    this.store.select(selectCartItems).pipe(take(1)).subscribe(items => {
      if (items.length >= MAX_PRODUCTS_IN_CART) {
        this.toast.show(`Your cart is full. You can add up to ${MAX_PRODUCTS_IN_CART} different products.`);
        return;
      }
      this.store.dispatch(addToCart({ product: current, userId }));
      this.toast.show('Added to cart');
    });
  }

  toggleWishlist() {
    const current = this.product();
    if (!current) return;

    const userId = this.requireLogin();
    if (userId === null) return;

    if (this.inWishlist()) {
      this.store.dispatch(removeFromWishlist({ productId: current.id }));
      this.toast.show('Removed from Wishlist');
      return;
    }

    this.store.select(selectWishlistItems).pipe(take(1)).subscribe(items => {
      if (items.length >= MAX_PRODUCTS_IN_WISHLIST) {
        this.toast.show(`Your wishlist is full. You can add up to ${MAX_PRODUCTS_IN_WISHLIST} products.`);
        return;
      }
      this.store.dispatch(addToWishlist({ product: current, userId }));
      this.toast.show('Added to Wishlist');
    });
  }

  buyNow() {
    const current = this.product();
    if (!current) return;

    const userId = this.requireLogin();
    if (userId === null) return;

    this.buyNowService.setItem(current, 1);
    this.router.navigate(['/checkout']);
  }

  // ---------- reviews ----------
  starsOf(rating: number): boolean[] {
    return this.ratingStars.map(star => star <= Math.round(rating));
  }

  scrollToReviews() {
    this.scroller.scrollToAnchor('reviews');
  }

  setDraftRating(value: number) {
    this.draftRating.set(value);
    this.formError.set('');
  }

  submitReview() {
    const id = this.productId();
    if (id === null || !this.showForm() || this.submitting()) return;
    if (this.draftRating() < 1) {
      this.formError.set('Please choose a star rating.');
      return;
    }

    this.submitting.set(true);
    this.formError.set('');
    this.reviewService.saveMyReview(id, {
      rating: this.draftRating(), comment: this.draftComment().trim()
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (this.productId() !== id) return;
        this.submitting.set(false);
        this.draftRating.set(0);
        this.draftComment.set('');
        this.toast.show('Your review was saved.');
        this.afterReviewChange();
      },
      error: error => {
        if (this.productId() !== id) return;
        this.submitting.set(false);
        this.formError.set(apiErrorMessage(error));
      }
    });
  }

  confirmDelete() {
    const id = this.productId();
    this.pendingDelete.set(false);
    if (id === null || this.submitting() || !this.showForm()) return;
    this.submitting.set(true);
    this.formError.set('');
    this.reviewService.deleteMyReview(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        if (this.productId() !== id) return;
        this.submitting.set(false);
        this.toast.show('Your review was deleted.');
        this.afterReviewChange();
      },
      error: error => {
        if (this.productId() !== id) return;
        this.submitting.set(false);
        this.formError.set(apiErrorMessage(error));
      }
    });
  }

  private afterReviewChange() {
    this.reviewPageNumber.set(1);
    this.reloadReviews.update(value => value + 1);
  }

  goToReviewPage(page: number) {
    if (page >= 1) this.reviewPageNumber.set(page);
  }
}
