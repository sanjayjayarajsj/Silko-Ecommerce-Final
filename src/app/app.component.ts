import { Component,inject } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { ActivatedRoute, NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { NavbarComponent } from './shared/navbar/navbar.component';
import { FooterComponent } from './shared/footer/footer.component';
import { distinctUntilChanged, filter, map, startWith } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { AuthService } from './core/services/auth.service';
import { loadCart, clearCart } from './store/cart/cart.actions';
import { loadwishlist, clearWishlist } from './store/wishlist/wishlist.actions';
import { loadAddresses, clearAddresses } from './store/address/address.actions';
import { loadProducts } from './store/products/products.actions';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet,NavbarComponent,FooterComponent,AsyncPipe],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  title = 'seiko';
  private router = inject(Router);
  private activatedRoute = inject(ActivatedRoute);

  // True on routes (like /login, /register) that opt out of the navbar/footer
  // via `data: { hideChrome: true }` in app.routes.ts.
  hideChrome$ = this.router.events.pipe(
    filter(event => event instanceof NavigationEnd),
    startWith(null),
    map(() => {
      let route = this.activatedRoute;
      while (route.firstChild) {
        route = route.firstChild;
      }
      return route.snapshot.data['hideChrome'] === true;
    })
  );

  // Reload owned data on login or page refresh; clear only local state on logout.
  constructor() {
    const auth = inject(AuthService);
    const store = inject(Store);
    auth.isLoggedIn$.pipe(distinctUntilChanged(), takeUntilDestroyed()).subscribe(loggedIn => {
      if (loggedIn && auth.getRole() === 'user') {
        store.dispatch(loadCart());
        store.dispatch(loadwishlist());
        store.dispatch(loadAddresses());
        store.dispatch(loadProducts());
      } else {
        store.dispatch(clearCart());
        store.dispatch(clearWishlist());
        store.dispatch(clearAddresses());
      }
    });
  }
}
