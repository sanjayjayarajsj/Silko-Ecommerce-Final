import { createFeatureSelector, createSelector } from "@ngrx/store";
import { AddressState } from "./address.state";

export const selectAddressState = createFeatureSelector<AddressState>('address');
export const selectAddresses = createSelector(selectAddressState, state => state.items);
export const selectAddressBusy = createSelector(selectAddressState, state => state.pending > 0);
export const selectAddressError = createSelector(selectAddressState, state => state.error);
