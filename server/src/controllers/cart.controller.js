import { env } from '../config/env.js';
import { addCartItem, readCart, removeCartItem, setCartShipping, updateCartItem } from '../services/cart.service.js';

const guestCookie = 'weiro_guest_cart';
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: env.cookieSecure, path: '/' };

function cartHandler(operation, status = 200) {
  return async (request, response, next) => {
    const cookieToken = request.cookies?.[guestCookie];
    const token = cookieToken;
    const context = request.userId ? { userId: request.userId, guestToken: token } : { sessionToken: token };
    try {
      const cart = await operation(context, request);
      if (request.userId && cookieToken) {
        response.clearCookie(guestCookie, cookieOptions);
      } else if (!request.userId && cart.sessionToken && cart.sessionToken !== cookieToken) {
        response.cookie(guestCookie, cart.sessionToken, { ...cookieOptions, maxAge: 90 * 24 * 60 * 60 * 1000 });
      }
      const { sessionToken, ...publicCart } = cart;
      if (!request.userId && sessionToken) response.set('Vary', 'Cookie');
      response.set('Cache-Control', 'no-store').status(status).json(publicCart);
    } catch (error) {
      next(error);
    }
  };
}

export const getCart = cartHandler(readCart);
export const addItem = cartHandler((context, request) => addCartItem(context, request.body), 201);
export const updateItem = cartHandler((context, request) => updateCartItem(context, request.params.itemId, request.body));
export const removeItem = cartHandler((context, request) => removeCartItem(context, request.params.itemId));
export const updateShipping = cartHandler((context, request) => setCartShipping(context, request.body.shippingMethod));
