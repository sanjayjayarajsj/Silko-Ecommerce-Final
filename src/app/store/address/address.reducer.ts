import { createReducer, on } from '@ngrx/store';
import { initialAddressState } from './address.state';
import { loadAddresses, loadAddressesSuccess, addAddress, editAddress, removeAddress, setDefaultAddress,
  addressMutationSuccess, addressFailure, clearAddresses } from './address.actions';

export const addressReducer = createReducer(initialAddressState,
  on(loadAddresses, addAddress, editAddress, removeAddress, setDefaultAddress, state => ({
    ...state, pending: state.pending + 1, error: null
  })),
  on(loadAddressesSuccess, addressMutationSuccess, (state, { addresses }) => ({
    ...state, items: addresses, pending: Math.max(0, state.pending - 1), error: null
  })),
  on(addressFailure, (state, { error }) => ({
    ...state, pending: Math.max(0, state.pending - 1), error
  })),
  on(clearAddresses, () => initialAddressState)
);
