const localApiHost = window.location.hostname === '127.0.0.1' ? '127.0.0.1' : 'localhost';
const API_URL = (import.meta.env.VITE_API_URL || (import.meta.env.PROD ? '/api' : `http://${localApiHost}:5000/api`)).replace(/\/+$/, '');

export async function getHealth() {
  const response = await fetch(`${API_URL}/health`);
  if (!response.ok) throw new Error('Unable to reach the API');
  return response.json();
}

export { API_URL };
