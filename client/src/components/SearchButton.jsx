import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { getProducts } from '../services/catalogueApi';
import { formatCurrency } from '../utils/currency';
import Modal from './Modal';
import styles from '../pages/Shop.module.css';

export default function SearchButton({ className, showLabel = false, initiallyOpen = false }) {
  const [open, setOpen] = useState(initiallyOpen);
  return <>
    <button type="button" aria-label="Search" aria-haspopup="dialog" className={className} onClick={() => setOpen(true)}>
      <Search size={showLabel ? 15 : 18} />{showLabel && ' Search'}
    </button>
    {open && createPortal(<Modal label="Search products" onClose={() => setOpen(false)}><SearchOverlay onClose={() => setOpen(false)} /></Modal>, document.body)}
  </>;
}

function SearchOverlay({ onClose }) {
  const [term, setTerm] = useState('');
  const [matches, setMatches] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [searchError, setSearchError] = useState(false);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const query = term.trim();
    if (!query) { setMatches([]); return; }
    let active = true;
    setSearchError(false);
    setSearching(true);
    const timer = window.setTimeout(() => {
      getProducts({ search: query, limit: 6 })
        .then((result) => { if (active) setMatches(result.items || []); })
        .catch(() => { if (active) setSearchError(true); })
        .finally(() => { if (active) setSearching(false); });
    }, 220);
    return () => { active = false; window.clearTimeout(timer); };
  }, [term, attempt]);
  return <div className={styles.searchInner}><button className={styles.close} onClick={onClose} aria-label="Close search"><X /></button><p className={styles.eyebrow}>Search WEIRO</p><div className={styles.searchInput}><Search size={20} /><input aria-label="Search products" autoFocus value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Search rings, necklaces, silver..." /></div>{term.trim() ? <div className={styles.suggestions}>{searching ? <p>Searching…</p> : searchError ? <p>Search is temporarily unavailable. <button onClick={() => setAttempt(n => n + 1)}>Try again</button></p> : matches.length ? matches.map((product) => <Link to={`/product/${product.slug || product.id}`} onClick={onClose} key={product.id}><img src={product.image} alt="" loading="lazy" decoding="async" /><span>{product.name}<small>{product.category} · {formatCurrency(product.price)}</small></span></Link>) : <p>No pieces found. Try “ring” or “silver”.</p>}</div> : <div className={styles.recent}><p>Suggested searches</p><button onClick={() => setTerm('ring')}>rings</button><button onClick={() => setTerm('necklace')}>necklaces</button><button onClick={() => setTerm('silver')}>silver</button></div>}</div>;
}

