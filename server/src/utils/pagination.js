import { integer } from './input.js';

export function getPagination(query) {
  const page = integer(query.page ?? 1, 'page', 1);
  const limit = integer(query.limit ?? 12, 'limit', 1, 50);
  return { page, limit, skip: (page - 1) * limit };
}
