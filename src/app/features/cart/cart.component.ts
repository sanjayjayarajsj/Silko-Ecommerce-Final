import { Component,inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Store } from '@ngrx/store';
import { selectCartItems, selectCartTotal, selectCartBusy, selectCartError } from '../../store/cart/cart.selectors';
import { removeFromCart,updateCartQuantity,loadCart } from '../../store/cart/cart.actions';
import { MAX_QUANTITY_PER_PRODUCT } from '../../store/cart/cart.state';
import { RouterLink } from '@angular/router';
import { ToastService } from '../../core/services/toast.service';
import { handleImageError } from '../../shared/image-fallback';
import { ConfirmationDialogComponent } from '../../shared/confirmation-dialog/confirmation-dialog.component';
@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [AsyncPipe,RouterLink,ConfirmationDialogComponent],
  templateUrl: './cart.component.html',
  styleUrl: './cart.component.css'
})
export class CartComponent {
  private store = inject(Store);
  private toast=inject(ToastService)
  readonly maxQuantityPerProduct = MAX_QUANTITY_PER_PRODUCT;
  readonly busy = this.store.selectSignal(selectCartBusy);
  readonly error = this.store.selectSignal(selectCartError);
  readonly items = this.store.selectSignal(selectCartItems);
  readonly handleImageError = handleImageError;

  hasUnavailableItems() { return this.items().some(item => !item.isAvailable); }
  retry() { this.store.dispatch(loadCart()); }
  cartItems = this.store.select(selectCartItems);
  cartTotal = this.store.select(selectCartTotal);
  showRemoveDialog = false;
selectedProductId: number | null = null;
increase(productId: number) {
  if (this.busy()) return;
  const item = this.items().find(i => i.product.id === productId);
  if (!item || !item.isAvailable || item.quantity >= MAX_QUANTITY_PER_PRODUCT) return;
  // Actual available stock is checked by OrderService.
  this.store.dispatch(updateCartQuantity({ productId, quantity: item.quantity + 1 }));
}

decrease(productId: number) {
  if (this.busy()) return;
  const item = this.items().find(i => i.product.id === productId);
  if (!item) return;
  if (item.quantity > 1) this.store.dispatch(updateCartQuantity({ productId, quantity: item.quantity - 1 }));
  else this.store.dispatch(removeFromCart({ productId }));
}
openRemoveDialog(productId: number): void {
  this.selectedProductId = productId;
  this.showRemoveDialog = true;
}

closeRemoveDialog(): void {
  this.showRemoveDialog = false;
  this.selectedProductId = null;
}

remove(): void {
  if (this.busy() || this.selectedProductId === null) {
    return;
  }

  this.store.dispatch(
    removeFromCart({
      productId: this.selectedProductId
    })
  );


  this.closeRemoveDialog();
}
}