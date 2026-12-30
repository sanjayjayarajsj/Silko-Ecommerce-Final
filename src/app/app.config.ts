import { APP_INITIALIZER, ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withInMemoryScrolling, withRouterConfig } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import { AuthService } from './core/services/auth.service';
import { routes } from './app.routes';
import { provideClientHydration } from '@angular/platform-browser';
import { productsReducer } from './store/products/products.reducer';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { errorInterceptor } from './core/interceptors/error.interceptor';
import { authInterceptor } from './core/interceptors/auth.interceptor';
import { provideEffects } from '@ngrx/effects';
import { ProductsEffects } from './store/products/products.effects';
import { cartReducer } from './store/cart/cart.reducer';
import { wishlistReducer } from './store/wishlist/wishlist.reducer';
import { addressReducer } from './store/address/address.reducer';
import { CartEffects } from './store/cart/cart.effects';
import { WishlistEffects } from './store/wishlist/wishlist.effects';
import { AddressEffects } from './store/address/address.effects';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';


export const appConfig: ApplicationConfig = {
  providers: [
    { provide: APP_INITIALIZER, multi: true, deps: [AuthService],
      useFactory: (auth: AuthService) => () => firstValueFrom(auth.restoreSession()) },
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withInMemoryScrolling({ anchorScrolling: 'enabled', scrollPositionRestoration: 'enabled' }),
      withRouterConfig({ paramsInheritanceStrategy: 'always' })
    ),
    provideHttpClient(withFetch(), withInterceptors([authInterceptor,errorInterceptor])), provideClientHydration(),
    provideStore({products:productsReducer,cart:cartReducer,wishlist:wishlistReducer,address:addressReducer}),
    provideEffects(ProductsEffects,CartEffects,WishlistEffects,AddressEffects), provideAnimationsAsync()
  ]};

  