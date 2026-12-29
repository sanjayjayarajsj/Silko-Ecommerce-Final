import { isDevMode } from '@angular/core';

// Set this to the deployed HTTPS gateway in Day 15.
const PRODUCTION_API_URL = 'https://YOUR-SILKO-API.example.invalid';

export const API_URL = isDevMode() ? 'http://localhost:5000' : PRODUCTION_API_URL;
export const USER_API_URL = `${API_URL}/user-service/api`;
export const PRODUCT_API_URL = `${API_URL}/product-service/api`;
export const ORDER_API_URL = `${API_URL}/order-service/api`;
