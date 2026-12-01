export function signInState({ pathname, search, hash }) {
  return { returnTo: pathname + search + hash };
}

export function safeReturnTo(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null;
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || /^\/(login|register)\/?$/i.test(url.pathname)) return null;
  return url.pathname + url.search + url.hash;
}
