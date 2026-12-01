import { databaseReady } from '../services/readiness.service.js';

export function getHealth(_request, response) {
  response.json({ status: 'ok', service: 'silver-jewellery-store-api', timestamp: new Date().toISOString() });
}

export async function getReadiness(_request, response) {
  const ready = await databaseReady();
  response.set('Cache-Control', 'no-store').status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'unavailable' });
}
