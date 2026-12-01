import { request } from './httpClient';

export const getAddresses = () => request('/addresses');
export const createAddress = (data) => request('/addresses', { method: 'POST', body: JSON.stringify(data) });
export const deleteAddress = (id) => request(`/addresses/${id}`, { method: 'DELETE' });

export const editAddress = (id, data) => request(`/addresses/${id}`, { method: 'PATCH', body: JSON.stringify(data) });
