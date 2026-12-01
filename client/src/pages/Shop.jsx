import SearchButton from '../components/SearchButton';
import { correctedPageParams, shopQuery, sortOptions } from '../services/shopQuery';
import { useEffect, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import CatalogueCard from '../components/CatalogueCard';
import { categories } from '../data/products';
import { getProducts } from '../services/catalogueApi';
import { addCartItem } from '../services/cartApi';

import styles from './Shop.module.css';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';

const catalogueLinks = [
  ['/shop', 'All jewellery'],
  ['/collections/the-form', 'Everyday Silver'],
  ['/featured', 'Featured'],
  ['/new-arrivals', 'New arrivals'],
  ['/best-sellers', 'Best sellers'],
];
const cataloguePhoto = 'https://images.unsplash.com/photo-1605100804763-247f67b3557e';
const everydayPhoto = 'https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f';

export default function Shop() {
  const { category: categoryPath, collection } = useParams();
  const pathname = useLocation().pathname.replace(/\/+$/, '').toLowerCase();
  const everyday = collection === 'the-form';
  const collectionTitle = everyday ? 'Everyday Silver' : collection?.replaceAll('-', ' ');
  const headingLabel = categoryPath || collectionTitle || ({
    '/best-sellers': 'Best sellers', '/new-arrivals': 'New arrivals', '/featured': 'Featured pieces',
  }[pathname] || 'All jewellery');
  useDocumentMeta(`${headingLabel} | WEIRO Silver Jewellery`, `Explore ${headingLabel.toLowerCase()} in 925 sterling silver from WEIRO.`);
  const [params, setParams] = useSearchParams();
  const sort = Object.hasOwn(sortOptions, params.get('sort')) ? params.get('sort') : (pathname === '/best-sellers' ? 'Best selling' : pathname === '/new-arrivals' ? 'Newest' : 'Featured');
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 0 });
  const [filterOpen, setFilterOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  const updateFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value === 'All') next.delete(key);
    else next.set(key, value);
    if (key !== 'page') next.delete('page');
    setParams(next);
  };
  const add = async (product, variant) => {
    try {
      await addCartItem(variant.id);
      setToast(`${product.name} added to your bag`);
    } catch (error) { setToast(error.message); }
    window.setTimeout(() => setToast(''), 2200);
  };
  const filterSelect = (label, key, values) => <label>{label}<select disabled={key === 'category' && Boolean(categoryPath)} value={key === 'category' && categoryPath ? categories.find((name) => name.toLowerCase() === categoryPath.toLowerCase()) || categoryPath : params.get(key) || 'All'} onChange={(event) => updateFilter(key, event.target.value)}>{values.map((value) => <option key={value}>{value}</option>)}</select></label>;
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
      <section className={`${styles.title} ${everyday ? styles.everyday : ''}`} aria-labelledby="catalogue-title">
        <div className={styles.titleCopy}>
          <h1 id="catalogue-title">{headingLabel}</h1>
          <p>{everyday
            ? 'Fine chains, soft curves and polished silver to wear on repeat.'
            : 'Explore rings, earrings, necklaces and more in sterling silver.'}</p>
        </div>
        <img
          className={styles.titleImage}
          src={(everyday ? everydayPhoto : cataloguePhoto) + '?auto=format&fit=crop&w=1000&q=85'}
          srcSet={[480, 800, 1200].map(width => (everyday ? everydayPhoto : cataloguePhoto) + '?auto=format&fit=crop&w=' + width + '&q=85 ' + width + 'w').join(', ')}
          sizes="(max-width: 600px) 90vw, 47vw"
          alt=""
        />
      </section>
      <nav className={styles.edits} aria-label="Browse jewellery">
        {catalogueLinks.map(([to, label]) => (
          <Link key={to} to={to} aria-current={pathname === to ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      <div className={styles.toolbar}>
        <button className={styles.filterToggle} aria-expanded={filterOpen} onClick={() => setFilterOpen(!filterOpen)}>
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
      <div className={`${styles.catalogueLayout} ${filterOpen ? styles.filtersVisible : ''}`}><aside className={styles.filters}><div className={styles.filterHeader}><strong>Refine by</strong><button onClick={() => setParams({})}>Clear all</button></div>{filterSelect('Category', 'category', ['All', ...categories])}{filterSelect('Price', 'price', ['All', 'Under ₹2,500', '₹2,500 and over'])}{filterSelect('Material', 'material', ['All', 'Sterling Silver'])}{filterSelect('Style', 'style', ['All', 'Minimal', 'Everyday', 'Sculptural'])}{filterSelect('Availability', 'availability', ['All', 'In stock', 'Low stock'])}{filterSelect('Rating', 'rating', ['All', '4.5', '4.8'])}</aside><section className={styles.products}>{loading ? Array.from({ length: 6 }).map((_, idx) => <div className={styles.skeletonCard} key={idx}><div className={styles.skeletonThumb} /><div className={styles.skeletonLine} /><div className={styles.skeletonLineShort} /></div>) : loadError ? <div className={styles.empty}><h2>Catalogue unavailable</h2><p>{loadError}</p><button onClick={() => setAttempt(n => n + 1)}>Try again</button></div> : products.length ? products.map((product) => <CatalogueCard key={product.id} product={product} onAdd={add} />) : <div className={styles.empty}><h2>No pieces found</h2><p>Try clearing a filter to discover more.</p></div>}</section></div>
      {!loadError && !loading && (pagination.pages > 1 || pagination.page > 1) && <nav aria-label="Catalog pages">
        <button disabled={pagination.page <= 1} onClick={() => updateFilter('page', String(Math.max(1, Math.min(pagination.pages, pagination.page - 1))))}>Previous</button>
        <span> Page {pagination.page} of {pagination.pages} </span>
        <button disabled={pagination.page >= pagination.pages} onClick={() => updateFilter('page', String(pagination.page + 1))}>Next</button>
      </nav>}</main>
    <Footer />
    {toast && <div className={styles.toast}>{toast}</div>}</div>;
}
