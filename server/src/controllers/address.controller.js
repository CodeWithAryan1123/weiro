import { archiveAddress, listActiveAddresses, saveAddress } from '../services/address.service.js';

export async function listAddresses(request, response, next) {
  try { response.json(await listActiveAddresses(request.userId)); } catch (error) { next(error); }
}

export async function createAddress(request, response, next) {
  try { const address = await saveAddress(request.userId, request.body); response.status(201).json(address); } catch (error) { next(error); }
}

export async function updateAddress(request, response, next) {
  try { response.json(await saveAddress(request.userId, request.body, request.params.addressId)); } catch (error) { next(error); }
}

export async function deleteAddress(request, response, next) {
  try {
    await archiveAddress(request.userId, request.params.addressId);
    response.status(204).end();
  } catch (error) { next(error); }
}
