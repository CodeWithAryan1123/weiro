import { request, waitForRefresh } from './httpClient';

async function authMutation(path, data) {
  await waitForRefresh();
  return request(path, { method: 'POST', refresh: false, body: JSON.stringify(data) });
}

export const register = (data) => authMutation('/auth/register', data);
export const login = (data) => authMutation('/auth/login', data);
export const googleLogin = credential => authMutation('/auth/google/login', { credential });
export const logout = () => authMutation('/auth/logout');
export const getCurrentUser = () => request('/account/me', { reportSession: false });
export const updateProfile = (data) => request('/account/profile', { method: 'PATCH', body: JSON.stringify(data) });
export const changePassword = (data) => request('/account/change-password', { method: 'POST', body: JSON.stringify(data) });
export const forgotPassword = (email) => request('/auth/forgot-password', { method: 'POST', refresh: false, body: JSON.stringify({ email }) });
export const resetPassword = (data) => request('/auth/reset-password', { method: 'POST', refresh: false, body: JSON.stringify(data) });

export const verifyEmail = (token) => request('/auth/verify-email', { method: 'POST', refresh: false, body: JSON.stringify({ token }) });
export const resendVerification = (email) => request('/auth/resend-verification', { method: 'POST', refresh: false, body: JSON.stringify({ email }) });
