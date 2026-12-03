import { catalogueImage } from '../utils/catalogueImage';
import { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getProducts } from '../services/catalogueApi';
import { formatCurrency } from '../utils/currency';
import styles from './SearchOverlay.module.css';

export default function SearchOverlay({ onClose, input }) {
  const [term, setTerm] = useState('');
  const [matches, setMatches] = useState([]);
  const [attempt, setAttempt] = useState(0);
  const [searchError, setSearchError] = useState(false);
  const [searching, setSearching] = useState(false);
  useEffect(() => {
    const query = term.trim();
    setMatches([]);
    setSearchError(false);
    setSearching(Boolean(query));
    if (!query) return;
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      getProducts({ search: query, limit: 6 }, controller.signal)
        .then((result) => { if (active) setMatches(result.items || []); })
        .catch(() => { if (active) setSearchError(true); })
        .finally(() => { if (active) setSearching(false); });
    }, 220);
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [term, attempt]);
  const status = !term.trim() ? '' : searching ? 'Searching…' : searchError ? 'Search is temporarily unavailable.'
    : matches.length ? 'Showing ' + matches.length + (matches.length === 1 ? ' match' : ' matches') : 'No pieces found. Try “ring” or “silver”.';
  return <div className={styles.searchInner}>
    <button className={styles.close} onClick={onClose} aria-label="Close search"><X /></button>
    <p className={styles.eyebrow}>Search WEIRO</p>
    <div className={styles.searchInput}><Search size={20} aria-hidden="true" />
      <input aria-label="Search products" type="search" ref={input} value={term} onChange={event => setTerm(event.target.value)} placeholder="Search rings, hoops, silver…" />
    </div>
    <p className={styles.searchStatus} role="status">{status}</p>
    {term.trim() ? <div className={styles.suggestions}>
      {searchError && <button onClick={() => setAttempt(n => n + 1)}>Try again</button>}
      {!searching && matches.map(product => <Link to={'/product/' + encodeURIComponent(product.slug || product.id)} onClick={onClose} key={product.id}>
        {product.image && <img {...catalogueImage(product.image, '58px')} width="360" height="360" alt="" loading="lazy" decoding="async" />}
        <span>{product.name}<small>{product.category} · {formatCurrency(product.price)}</small></span>
      </Link>)}
    </div> : <div className={styles.recent}>
      <p>Suggested searches</p>
      {['rings', 'hoops', 'silver'].map(label => <button key={label} onClick={() => setTerm(label === 'rings' ? 'ring' : label)}>{label}</button>)}
    </div>}
  </div>;
}
