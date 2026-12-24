import { authClient } from './authClient';

/** Attach account credentials only to this application's API, never a provider URL. */
export async function authenticatedFetch(path: string, init: RequestInit = {}): Promise<Response> {
  if (!path.startsWith('/api/') || path.includes('\\')) {
    throw new Error('Authenticated requests must target the local application API.');
  }
  if (authClient.shouldRefreshSoon()) {
    await authClient.refreshSession();
  }
  const token = authClient.getToken();
  if (!token) throw new Error('Sign in to use this service.');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(path, { ...init, headers });
  if (response.status === 401 && authClient.getRefreshToken() && !(init.body instanceof ReadableStream)) {
    const refreshed = await authClient.refreshSession();
    if (refreshed?.session.token) {
      const retryHeaders = new Headers(init.headers);
      retryHeaders.set('Authorization', `Bearer ${refreshed.session.token}`);
      return fetch(path, { ...init, headers: retryHeaders });
    }
  }
  return response;
}
