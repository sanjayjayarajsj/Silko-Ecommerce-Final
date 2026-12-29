import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal, toObservable } from '@angular/core/rxjs-interop';
import { ViewportScroller } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { loadProducts } from '../../../store/products/products.actions';
import { selectProducts } from '../../../store/products/products.selectors';
import { ProductCardComponent } from '../../../shared/product-card/product-card.component';
import { Product } from '../product.model';
import { ProductService, ProductPage, ProductQuery } from '../product.service';
import { catchError, map, of, startWith, switchMap } from 'rxjs';

const PAGE_SIZE = 12;
const SORT_OPTIONS = [
  { value: '', label: 'Newest first' },
  { value: 'price-asc', label: 'Price: Low to High' },
  { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'name', label: 'Name: A to Z' },
] as const;

type SortKey = (typeof SORT_OPTIONS)[number]['value'];

interface FilterChip {
  label: string;
  keys: string[]; // which URL parameters this chip clears
}

const rupees = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0
});

@Component({
  selector: 'app-product-list',
  standalone: true,
  imports: [ProductCardComponent],
  templateUrl: './product-list.component.html',
  styleUrl: './product-list.component.css'
})
export class ProductListComponent {
  private store = inject(Store);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private scroller = inject(ViewportScroller);

  readonly sortOptions = SORT_OPTIONS;
  readonly pageSize = PAGE_SIZE;
  readonly skeletonCards = Array(6).fill(0);

  // ---------- data from the store ----------
  private allProducts = this.store.selectSignal(selectProducts);
  private productService = inject(ProductService);
  private refresh = signal(0);

  // ---------- the URL is the single source of truth for every filter ----------
  private params = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap
  });

  readonly searchFromUrl = computed(() => this.params().get('search') ?? '');
  readonly search = computed(() => this.searchFromUrl().trim());
  readonly brand = computed(() => (this.params().get('brand') ?? '').trim());
  readonly category = computed(() => (this.params().get('category') ?? '').trim());
  readonly inStockOnly = computed(() => this.params().get('stock') === '1');
  readonly minPrice = computed(() => this.toPrice(this.params().get('min')));
  readonly maxPrice = computed(() => this.toPrice(this.params().get('max')));
  readonly sort = computed<SortKey>(() => {
    const value = this.params().get('sort') ?? '';
    return SORT_OPTIONS.some(option => option.value === value) ? (value as SortKey) : '';
  });
  private requestedPage = computed(() => {
    const page = Math.floor(Number(this.params().get('page')));
    return Number.isFinite(page) && page > 1 ? page : 1;
  });
  readonly searchBox = signal('');
  readonly filtersOpen = signal(false);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  // ---------- options for the dropdowns ----------
  readonly brands = computed(() => this.countBy(this.allProducts(), product => product.brand));
  readonly categories = computed(() => this.countBy(this.allProducts(), product => product.category));

  // The API applies search, brand, category, price and sort before paging.
  // The existing API has no in-stock filter, so only that option filters
  // the complete matching result locally (not just one API page).
  private request = computed(() => ({
    refresh: this.refresh(), search: this.search(), brand: this.brand(),
    category: this.category(), inStock: this.inStockOnly(), min: this.minPrice(),
    max: this.maxPrice(), sort: this.sort(), page: this.requestedPage()
  }));
  private emptyPage: ProductPage<Product> = { items: [], totalCount: 0, page: 1, pageSize: PAGE_SIZE };
  private result = toSignal(toObservable(this.request).pipe(
    switchMap(request => {
      const query: ProductQuery = {
        search: request.search, brand: request.brand,
        minPrice: request.min ?? undefined, maxPrice: request.max ?? undefined,
        sortBy: request.sort.replace('-', '_'), page: request.page, pageSize: PAGE_SIZE
      };
      return (request.category ? this.productService.getCategories() : of([])).pipe(
        switchMap(categories => {
          if (request.category) {
            const category = categories.find(item => item.name.toLowerCase() === request.category.toLowerCase());
            if (!category) return of(this.emptyPage);
            query.categoryId = category.id;
          }
          if (request.inStock) {
            return this.productService.getProducts(query).pipe(map(products => {
              const items = products.filter(product => product.stock > 0);
              const page = Math.min(request.page, Math.max(1, Math.ceil(items.length / PAGE_SIZE)));
              return { items: items.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
                totalCount: items.length, page, pageSize: PAGE_SIZE };
            }));
          }
          return this.productService.getProductPage(query).pipe(
            switchMap(page => {
              const last = Math.max(1, Math.ceil(page.totalCount / PAGE_SIZE));
              return request.page > last
                ? this.productService.getProductPage({ ...query, page: last })
                : of(page);
            })
          );
        }),
        map(page => ({ page, loading: false, error: false })),
        catchError(() => of({ page: this.emptyPage, loading: false, error: true })),
        startWith({ page: this.emptyPage, loading: true, error: false })
      );
    })
  ), { initialValue: { page: this.emptyPage, loading: true, error: false } });

  readonly totalCount = computed(() => this.result().page.totalCount);
  readonly totalPages = computed(() => Math.max(1, Math.ceil(this.totalCount() / PAGE_SIZE)));
  readonly currentPage = computed(() => this.result().page.page);
  readonly pagedProducts = computed(() => this.result().page.items);
  readonly rangeStart = computed(() => this.totalCount() ? (this.currentPage() - 1) * PAGE_SIZE + 1 : 0);
  readonly rangeEnd = computed(() => Math.min(this.currentPage() * PAGE_SIZE, this.totalCount()));
  readonly showSkeleton = computed(() => this.result().loading);
  readonly showError = computed(() => this.result().error);

  // ---------- the little "active filter" tags above the grid ----------
  readonly chips = computed<FilterChip[]>(() => {
    const chips: FilterChip[] = [];
    if (this.search()) chips.push({ label: `Search: “${this.search()}”`, keys: ['search'] });
    if (this.brand()) chips.push({ label: `Brand: ${this.brand()}`, keys: ['brand'] });
    if (this.category()) chips.push({ label: `Style: ${this.category()}`, keys: ['category'] });
    if (this.inStockOnly()) chips.push({ label: 'In stock only', keys: ['stock'] });

    const min = this.minPrice();
    const max = this.maxPrice();
    if (min !== null && max !== null) {
      chips.push({ label: `${rupees.format(min)} – ${rupees.format(max)}`, keys: ['min', 'max'] });
    } else if (min !== null) {
      chips.push({ label: `Over ${rupees.format(min)}`, keys: ['min'] });
    } else if (max !== null) {
      chips.push({ label: `Under ${rupees.format(max)}`, keys: ['max'] });
    }
    return chips;
  });

  constructor() {
    // Refreshes the list every visit (the effect ignores a duplicate request
    // that is already in flight), so stock and prices are never stale.
    this.store.dispatch(loadProducts());

    // If the URL changes from outside the box (a tag was removed, a link was
    // clicked), show it in the box. Typing alone never triggers a rewrite.
    effect(() => {
      const fromUrl = this.search();
      untracked(() => {
        if (this.searchBox().trim() !== fromUrl) {
          this.searchBox.set(fromUrl);
        }
      });
    });

    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  // ---------- things the page can do ----------
  onSearchInput(value: string) {
    this.searchBox.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.update({ search: value.trim() || null }, { replace: true });
    }, 300);
  }

  clearSearch() {
    clearTimeout(this.searchTimer);
    this.update({ search: null });
  }

  setBrand(value: string) {
    this.update({ brand: value || null });
  }

  setCategory(value: string) {
    this.update({ category: value || null });
  }

  setSort(value: string) {
    this.update({ sort: value || null });
  }

  setInStock(checked: boolean) {
    this.update({ stock: checked ? '1' : null });
  }

  applyPrice(minText: string, maxText: string) {
    let min = this.toPrice(minText);
    let max = this.toPrice(maxText);
    if (min !== null && max !== null && min > max) {
      [min, max] = [max, min]; // typed the wrong way round: fix it for them
    }
    this.update({ min: min, max: max }, { replace: true });
  }

  removeChip(chip: FilterChip) {
    if (chip.keys.includes('search')) clearTimeout(this.searchTimer);
    this.update(Object.fromEntries(chip.keys.map(key => [key, null])));
  }

  clearFilters() {
    clearTimeout(this.searchTimer);
    this.update({ search: null, brand: null, category: null, stock: null, min: null, max: null });
  }

  goToPage(page: number) {
    if (page < 1 || page > this.totalPages()) return;
    this.update({ page: page === 1 ? null : page }, { keepPage: true });
    this.scroller.scrollToAnchor('products-top');
  }

  retry() {
    this.refresh.update(value => value + 1);
    this.store.dispatch(loadProducts());
  }

  toggleFilters() {
    this.filtersOpen.update(open => !open);
  }

  // ---------- helpers ----------
  private update(
    params: Record<string, string | number | null>,
    options: { replace?: boolean; keepPage?: boolean } = {}
  ) {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: options.keepPage ? params : { ...params, page: null },
      queryParamsHandling: 'merge',
      replaceUrl: !!options.replace
    });
  }

  private toPrice(value: string | null): number | null {
    if (value === null || value.trim() === '') return null;
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  private countBy(products: Product[], pick: (product: Product) => string) {
    const groups = new Map<string, { name: string; count: number }>();
    for (const product of products) {
      const name = pick(product).trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const group = groups.get(key);
      if (group) {
        group.count++;
      } else {
        groups.set(key, { name, count: 1 });
      }
    }
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
  }


}
