import { Component,inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { Store } from '@ngrx/store';
import { selectWishlistItems, selectWishlistBusy, selectWishlistError } from '../../store/wishlist/wishlist.selectors';
import { removeFromWishlist, loadwishlist } from '../../store/wishlist/wishlist.actions';
import { addToCart } from '../../store/cart/cart.actions';
import { selectCartItems, selectCartBusy } from '../../store/cart/cart.selectors';
import { MAX_PRODUCTS_IN_CART } from '../../store/cart/cart.state';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { ShoppingProduct } from '../../store/cart/cart.state';
import { handleImageError } from '../../shared/image-fallback';
import { take } from 'rxjs';
import { RouterLink } from '@angular/router';
@Component({
  selector: 'app-wishlist',
  standalone: true,
  imports: [AsyncPipe,RouterLink],
  templateUrl: './wishlist.component.html',
  styleUrl: './wishlist.component.css'
})
export class WishlistComponent {
private authService=inject(AuthService);
private store=inject(Store);
private toast=inject(ToastService)
readonly busy = this.store.selectSignal(selectWishlistBusy);
readonly cartBusy = this.store.selectSignal(selectCartBusy);
readonly error = this.store.selectSignal(selectWishlistError);
readonly handleImageError = handleImageError;
retry() { this.store.dispatch(loadwishlist()); }
addToCart(product: ShoppingProduct) {
  if (this.busy() || this.cartBusy()) return;
  const userId = this.authService.getUserId();
  if (!userId) {
    return;
  }

  this.store.select(selectCartItems).pipe(take(1)).subscribe(items => {
    const existingItem = items.find(item => item.product.id === product.id);

    if (existingItem) {
      this.toast.show('Product is already in your cart');
      return;
    }

    if (items.length >= MAX_PRODUCTS_IN_CART) {
      this.toast.show(`Your cart is full. You can add up to ${MAX_PRODUCTS_IN_CART} different products.`);
      return;
    }

    this.store.dispatch(
      addToCart({
        product: product,
        userId: userId
      })
    );
  });
}
removeFromWishlist(productId: number) {
  if (this.busy()) return;
  this.store.dispatch(
    removeFromWishlist({
      productId: productId
    })
  );
}
wishlistItems=this.store.select(selectWishlistItems);
}