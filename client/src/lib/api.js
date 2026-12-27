const TOKEN_KEY = 'krikbuzz-token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const saveToken = (token) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

// Fires when the server no longer accepts our login. The detail says if the fan was doing something.
export const loggedOut = new EventTarget();

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body && JSON.stringify(body) });
  } catch {
    throw new Error('No connection. Check your internet and try again.');
  }
  const data = await response.json().catch(() => ({}));
  // At login a 401 only means a wrong password. A late reply must not remove a newer login.
  if (response.status === 401 && token && token === getToken() && path !== '/auth/login') {
    saveToken(null);
    loggedOut.dispatchEvent(new CustomEvent('loggedout', { detail: { wasActing: method !== 'GET' } }));
    data.error = 'You were logged out. Join again to continue.';
  }
  if (!response.ok) {
    const error = new Error(data.error ?? 'The server is not answering. Try again in a minute.');
    error.status = response.status;
    throw error;
  }
  return data;
}
