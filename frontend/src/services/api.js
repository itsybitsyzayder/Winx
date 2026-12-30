// Small helper for calling the Winx backend.
// The base URL comes from VITE_API_BASE_URL (frontend/.env).
// Only public values may use the VITE_ prefix: they are bundled into the browser.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

export async function apiGet(path) {
  const response = await fetch(`${API_BASE_URL}${path}`);

  if (!response.ok) {
    throw new Error(`Request failed with status ${response.status}`);
  }

  return response.json();
}

export function getHealth() {
  return apiGet('/health');
}
