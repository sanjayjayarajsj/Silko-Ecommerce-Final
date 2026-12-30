import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { handleImageError } from '../../../shared/image-fallback';
import { AdminApiService } from '../admin-api.service';
import { apiErrorMessage } from '../../../core/models/api-response';
import { Store } from '@ngrx/store';
import { loadProducts } from '../../../store/products/products.actions';
import { Product } from '../../products/product.model';
import { ProductService } from '../../products/product.service';
import { ToastService } from '../../../core/services/toast.service';
import { ConfirmationDialogComponent } from '../../../shared/confirmation-dialog/confirmation-dialog.component';
@Component({
  selector: 'app-admin-products',
  standalone: true,
  imports: [FormsModule, RouterLink,ConfirmationDialogComponent],
  templateUrl: './admin-products.component.html',
  styleUrl: './admin-products.component.css'
})
export class AdminProductsComponent {
  private productService = inject(ProductService);
  private toast = inject(ToastService);
  private admin = inject(AdminApiService);
  private store = inject(Store);
  error = ''; busy = false; handleImageError = handleImageError;

  loading = true;

  allProducts: Product[] = [];
  filteredProducts: Product[] = [];
  pagedProducts: Product[] = [];
  categories: string[] = [];

  searchTerm = '';
  categoryFilter = 'All';
  stockFilter: 'All' | 'In Stock' | 'Low Stock' | 'Out of Stock' = 'All';

  currentPage = 1;
  pageSize = 10;
  totalPages = 1;
showDeleteDialog = false;
productToDelete: Product | null = null;
  constructor() {
    this.loadProducts();
  }

  loadProducts() {
    this.loading = true;
    this.error = '';
    this.productService.getProducts().subscribe({next: products => {
      this.allProducts = this.sortByBrandNewestFirst(products);
      this.categories = [...new Set(products.map(p => p.category))];
      this.applyFilters();
      this.loading = false;
    }, error: e => { this.error = apiErrorMessage(e); this.loading = false; }});
  }
    // Keeps products grouped by brand (in the order each brand first appears),
  // and inside each brand shows the newest product (highest id) first.
  private sortByBrandNewestFirst(products: Product[]): Product[] {
    const brandKey = (p: Product) => p.brand.trim().toLowerCase();

    const brandOrder: string[] = [];
    products.forEach(p => {
      const key = brandKey(p);
      if (!brandOrder.includes(key)) {
        brandOrder.push(key);
      }
    });

    return [...products].sort((a, b) => {
      const brandDiff = brandOrder.indexOf(brandKey(a)) - brandOrder.indexOf(brandKey(b));
      return brandDiff !== 0 ? brandDiff : b.id - a.id;
    });
  }

  onFilterChange() {
    this.currentPage = 1;
    this.applyFilters();
  }

  applyFilters() {
    let result = this.allProducts;

    const term = this.searchTerm.trim().toLowerCase();
    if (term) {
      result = result.filter(p =>
        p.name.toLowerCase().includes(term) ||
        p.brand.toLowerCase().includes(term)
      );
    }

    if (this.categoryFilter !== 'All') {
      result = result.filter(p => p.category === this.categoryFilter);
    }

    if (this.stockFilter === 'In Stock') {
      result = result.filter(p => p.stock > 5);
    } else if (this.stockFilter === 'Low Stock') {
      result = result.filter(p => p.stock > 0 && p.stock <= 5);
    } else if (this.stockFilter === 'Out of Stock') {
      result = result.filter(p => p.stock === 0);
    }

    this.filteredProducts = result;
    this.totalPages = Math.max(1, Math.ceil(result.length / this.pageSize));

    if (this.currentPage > this.totalPages) {
      this.currentPage = this.totalPages;
    }

    this.updatePagedProducts();
  }

  updatePagedProducts() {
    const start = (this.currentPage - 1) * this.pageSize;
    this.pagedProducts = this.filteredProducts.slice(start, start + this.pageSize);
  }

  goToPage(page: number) {
    this.currentPage = page;
    this.updatePagedProducts();
  }

openDeleteDialog(product: Product): void {
  this.productToDelete = product;
  this.showDeleteDialog = true;
}

closeDeleteDialog(): void {
  this.showDeleteDialog = false;
  this.productToDelete = null;
}
deleteProduct(): void {
  const product = this.productToDelete;

  if (!product || this.busy) return;
  this.busy = true; this.closeDeleteDialog();
  this.admin.deleteProduct(product.id).subscribe({
    next: () => { this.busy = false; this.toast.show('Product deleted'); this.store.dispatch(loadProducts()); this.loadProducts(); },
    error: e => { this.busy = false; this.toast.show(apiErrorMessage(e)); this.loadProducts(); }
  });
}
}