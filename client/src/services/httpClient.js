import { API_URL } from './api';

let refreshInFlight;
let sessionVersion = 0;

export function sessionChanged() {
  sessionVersion += 1;
}

export async function waitForRefresh() {
  await refreshInFlight?.catch(() => {});
}

async function readResponse(response) {
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw Object.assign(new Error(body?.error || 'Request failed (' + response.status + ')'), {
      status: response.status, session: body?.session, retryAfter: Number(response.headers.get('Retry-After')),
    });
  }
  return body;
}

function refreshSession() {
  refreshInFlight ??= fetch(API_URL + '/auth/refresh', { method: 'POST', credentials: 'include' })
    .then(readResponse)
    .finally(() => { refreshInFlight = undefined; });
  return refreshInFlight;
}

export async function request(path, { refresh = true, reportSession = true, ...options } = {}) {
  const version = sessionVersion;
  const url = API_URL + path;
  const config = {
    ...options,
    credentials: 'include',
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  };
  let response = await fetch(url, config);
  if (response.status !== 401 || !refresh || version !== sessionVersion) return readResponse(response);

  try {
    await refreshSession();
    if (version !== sessionVersion) return readResponse(response);
    response = await fetch(url, config);
    return await readResponse(response);
  } catch (error) {
    if (error.status === 401 && reportSession && version === sessionVersion) {
      window.dispatchEvent(new Event('session-expired'));
    }
    throw error;
  }
}
