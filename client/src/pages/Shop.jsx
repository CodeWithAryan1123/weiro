import SearchButton from '../components/SearchButton';
import { correctedPageParams, shopQuery, sortOptions } from '../services/shopQuery';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, SlidersHorizontal } from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import CatalogueCard from '../components/CatalogueCard';
import { getProducts, getStorefront } from '../services/catalogueApi';
import { addCartItem } from '../services/cartApi';

import styles from './Shop.module.css';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';

const catalogueLinks = [
  ['/shop', 'All jewellery'],
  ['/collections/the-form', 'Everyday Silver'],
  ['/collections/gifts', 'Gifts'],
  ['/featured', 'Featured'],
  ['/new-arrivals', 'New arrivals'],
  ['/best-sellers', 'Best sellers'],
];
const cataloguePhoto = 'https://images.unsplash.com/photo-1605100804763-247f67b3557e';
const everydayPhoto = 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f';
const categoryDescriptions = {
  rings: 'Explore sterling silver rings to wear on their own or stack together.',
  earrings: 'Discover sterling silver earrings for everyday wear.',
  necklaces: 'Find sterling silver necklaces to wear solo or layer.',
  bracelets: 'Discover sterling silver bracelets and cuffs for everyday wear.',
  pendants: 'Explore sterling silver pendants to make your own.',
  anklets: 'Discover sterling silver anklets for everyday wear.',
};
const filterLabels = { category: 'Category', price: 'Price', style: 'Style', availability: 'Availability', material: 'Material', colour: 'Metal colour', rating: 'Rating' };

export default function Shop() {
  const { category: categoryPath, collection } = useParams();
  const categorySlug = categoryPath?.toLowerCase();
  const isCategoryPage = Boolean(categorySlug);
  const [storefrontCategories, setStorefrontCategories] = useState([]);
  const [materials, setMaterials] = useState([]);
  const category = storefrontCategories.find(item => item.slug === categorySlug);
  const categoryName = category?.name || categorySlug?.split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');
  const pathname = useLocation().pathname.replace(/\/+$/, '').toLowerCase();
  const everyday = collection === 'the-form';
  const collectionTitle = everyday ? 'Everyday Silver' : collection === 'gifts' ? 'Jewellery Gifts' : collection?.replaceAll('-', ' ');
  const headingLabel = categoryName || collectionTitle || ({
    '/best-sellers': 'Best sellers', '/new-arrivals': 'New arrivals', '/featured': 'Featured pieces',
  }[pathname] || 'All jewellery');
  const description = isCategoryPage
    ? (Object.hasOwn(categoryDescriptions, categorySlug) ? categoryDescriptions[categorySlug] : `Explore ${categoryName.toLowerCase()} in sterling silver.`)
    : everyday
      ? 'Fine chains, soft curves and polished silver to wear on repeat.'
      : 'Explore rings, earrings, necklaces and more in sterling silver.';
  const editorialPhoto = everyday ? everydayPhoto : cataloguePhoto;
  const titlePhoto = isCategoryPage ? category?.image : editorialPhoto + '?auto=format&fit=crop&w=1000&q=85';
  useDocumentMeta(`${headingLabel} | WEIRO Silver Jewellery`, description);
  const [params, setParams] = useSearchParams();
  const sort = Object.hasOwn(sortOptions, params.get('sort')) ? params.get('sort') : (pathname === '/best-sellers' ? 'Best selling' : pathname === '/new-arrivals' ? 'Newest' : 'Featured');
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 0 });
  const [filterOpen, setFilterOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const toolbar = useRef(null);
  const firstPage = Math.max(1, Math.min(pagination.page - 1, pagination.pages - 3));
  const changePage = page => {
    updateFilter('page', String(page));
    toolbar.current?.focus({ preventScroll: true });
    toolbar.current?.scrollIntoView({ block: 'start' });
  };
  const updateFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === 'All') next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };
  const activeFilters = Object.entries(filterLabels).filter(([key]) => params.has(key));
  const clearFilters = () => {
    const next = new URLSearchParams(params);
    for (const key of Object.keys(filterLabels)) next.delete(key);
    next.delete('page');
    setParams(next);
  };
  const add = async (product, variant) => {
    try {
      await addCartItem(variant.id);
      setToast(`${product.name} added to your bag`);
    } catch (error) { setToast(error.message); }
    window.setTimeout(() => setToast(''), 2200);
  };
  const filterSelect = (label, key, values) => {
    const selected = key === 'category' ? categorySlug || params.get(key)?.toLowerCase() : params.get(key);
    return <label>{label}<select disabled={key === 'category' && isCategoryPage} value={selected || 'All'}
      onChange={event => updateFilter(key, event.target.value)}>
      {values.map(value => typeof value === 'string' ? <option key={value}>{value}</option>
        : <option key={value.slug} value={value.slug}>{value.name}</option>)}
    </select></label>;
  };
  useEffect(() => {
    let active = true;
    getStorefront()
      .then(result => { if (active) { setStorefrontCategories(result.categories ?? []); setMaterials(result.materials ?? []); } })
      .catch(() => { if (active) setStorefrontCategories([]); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    setLoadError('');
    setLoading(true);
    let active = true;
    let redirecting = false;
    getProducts(shopQuery({ pathname, category: categoryPath, collection, params }))
      .then((result) => {
        if (!active) return;
        const corrected = correctedPageParams(params, result.pagination);
        if (corrected) {
          redirecting = true;
          setParams(corrected, { replace: true });
          return;
        }
        setProducts(result.items);
        setPagination(result.pagination);
      })
      .catch(() => { if (active) { setProducts([]); setLoadError('Please try again shortly.'); } })
      .finally(() => { if (active && !redirecting) setLoading(false); });
    return () => { active = false; };
  }, [pathname, categoryPath, collection, params, setParams, attempt]);
  return <div className={styles.page}><SiteHeader />
    <main>
      <section className={`${styles.title} ${everyday ? styles.everyday : ''} ${!titlePhoto ? styles.titleWithoutImage : ''}`} aria-labelledby="catalogue-title">
        <div className={styles.titleCopy}>
          <h1 id="catalogue-title">{headingLabel}</h1>
          <p>{description}</p>
        </div>
        {titlePhoto && <img
          className={`${styles.titleImage} ${isCategoryPage ? styles.categoryImage : ''}`}
          src={titlePhoto}
          srcSet={isCategoryPage ? undefined : [480, 800, 1200].map(width => editorialPhoto + '?auto=format&fit=crop&w=' + width + '&q=85 ' + width + 'w').join(', ')}
          sizes="(max-width: 600px) 90vw, 47vw"
          alt=""
        />}
      </section>
      <nav className={styles.edits} aria-label="Browse jewellery">
        {catalogueLinks.map(([to, label]) => (
          <Link key={to} to={to} aria-current={pathname === to ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      <div className={styles.toolbar} ref={toolbar} tabIndex={-1} role="group" aria-label="Catalogue results and filters">
        <button className={styles.filterToggle} aria-expanded={filterOpen} aria-controls="catalogue-filters" onClick={() => setFilterOpen(!filterOpen)}>
          <SlidersHorizontal size={16} /> Filters
        </button>
        <span className={styles.itemCount} role="status">{loading ? 'Loading…' : loadError ? null : `${pagination.total} ${pagination.total === 1 ? 'piece' : 'pieces'}`}</span>
        <SearchButton className={styles.searchButton} showLabel initiallyOpen={params.get('searchOpen') === '1'} />
        <label className={styles.sort}>Sort by
          <select value={sort} onChange={(event) => updateFilter('sort', event.target.value)}>
            {Object.keys(sortOptions).map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      {activeFilters.length > 0 && <div className={styles.activeFilters} aria-label="Active filters">
        {activeFilters.map(([key, label]) => <button type="button" key={key}
          aria-label={'Remove ' + label + ' filter'} onClick={() => updateFilter(key, 'All')}>
          {label}: {params.get(key)} <span aria-hidden="true">×</span>
        </button>)}
        <button type="button" onClick={clearFilters}>Clear filters</button>
      </div>}
      <div className={`${styles.catalogueLayout} ${filterOpen ? styles.filtersVisible : ''}`}><aside id="catalogue-filters" className={styles.filters}><div className={styles.filterHeader}><strong>Refine by</strong><button onClick={clearFilters}>Clear all</button></div>{filterSelect('Category', 'category', ['All', ...storefrontCategories])}{filterSelect('Material', 'material', ['All', ...materials])}{filterSelect('Metal colour', 'colour', ['All', 'Silver', 'Gold'])}{filterSelect('Price', 'price', ['All', 'Under ₹2,500', '₹2,500 and over'])}{filterSelect('Style', 'style', ['All', 'Minimal', 'Everyday', 'Sculptural', 'Traditional'])}{filterSelect('Availability', 'availability', ['All', 'In stock', 'Low stock'])}</aside><section className={styles.products}>{loading ? Array.from({ length: 6 }).map((_, idx) => <div className={styles.skeletonCard} key={idx}><div className={styles.skeletonThumb} /><div className={styles.skeletonLine} /><div className={styles.skeletonLineShort} /></div>) : loadError ? <div className={styles.empty}><h2>Catalogue unavailable</h2><p>{loadError}</p><button onClick={() => setAttempt(n => n + 1)}>Try again</button></div> : products.length ? products.map((product) => <CatalogueCard key={product.id} product={product} onAdd={add} />) : <div className={styles.empty}><h2>No pieces found</h2><p>Try clearing a filter to discover more.</p></div>}</section></div>
      {!loadError && !loading && pagination.pages > 1 && <nav className={styles.pagination} aria-label={`Catalogue pages, page ${pagination.page} of ${pagination.pages}`}>
        <button aria-label="Previous page" disabled={pagination.page <= 1} onClick={() => changePage(pagination.page - 1)}>
          <ArrowLeft size={18} aria-hidden="true" />
        </button>
        {Array.from({ length: Math.min(4, pagination.pages) }, (_, index) => {
          const page = firstPage + index;
          return <button key={page} aria-label={`Page ${page}`} aria-current={page === pagination.page ? 'page' : undefined}
            disabled={page === pagination.page} onClick={() => changePage(page)}>{page}</button>;
        })}
        <button aria-label="Next page" disabled={pagination.page >= pagination.pages} onClick={() => changePage(pagination.page + 1)}>
          <ArrowRight size={18} aria-hidden="true" />
        </button>
      </nav>}</main>
    <Footer />
    {toast && <div className={styles.toast}>{toast}</div>}</div>;
}
