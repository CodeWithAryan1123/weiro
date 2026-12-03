export const sortOptions = {
  Featured: 'featured', Newest: 'newest', 'Price low to high': 'price-asc', 'Price high to low': 'price-desc',
  'Trending (30 days)': 'trending', 'Best selling': 'best-selling', 'Top rated': 'top-rated',
};

export function catalogPage(params) {
  const value = params.get('page');
  const page = Number(value);
  return /^\d+$/.test(value) && Number.isSafeInteger(page * 12) && page > 0 ? page : 1;
}

export function correctedPageParams(params, pagination) {
  const page = Math.max(1, Math.min(pagination.page, pagination.pages));
  const canonical = page > 1 ? String(page) : null;
  if (params.get('page') === canonical) return null;
  const next = new URLSearchParams(params);
  if (canonical) next.set('page', canonical);
  else next.delete('page');
  return next;
}

export function shopQuery({ pathname, category, collection, params }) {
  const query = {};
  if (collection) query.collection = collection;
  else if (pathname === '/featured') query.featured = 'true';
  else if (pathname === '/new-arrivals') query.newArrivals = 'true';
  else if (pathname === '/best-sellers') query.bestSellers = 'true';
  const categoryName = category || params.get('category');
  if (categoryName) query.category = categoryName.toLowerCase();
  for (const key of ['material', 'colour', 'style']) if (params.get(key)) query[key] = params.get(key);
  if (params.get('price') === 'Under ₹2,500') query.maxPrice = '2499.99';
  if (params.get('price') === '₹2,500 and over') query.minPrice = '2500';
  if (params.get('availability') === 'Low stock') query.availability = 'low-stock';
  if (params.get('availability') === 'In stock') query.availability = 'in-stock';
  if (params.get('rating')) query.minRating = params.get('rating');
  if (Object.hasOwn(sortOptions, params.get('sort'))) query.sort = sortOptions[params.get('sort')];
  query.page = String(catalogPage(params));
  return query;
}
