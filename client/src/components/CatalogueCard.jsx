import { catalogueImage } from '../utils/catalogueImage';
import { Heart, ShoppingBag } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useState } from 'react';
import styles from './CatalogueCard.module.css';
import { formatCurrency } from '../utils/currency';
import { useAuth } from '../context/AuthContext';
import { toggleWishlist } from '../services/customerApi';
import { signInState } from '../utils/authNavigation';

export default function CatalogueCard({ product, onAdd }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const discount = product.originalPrice ? Math.round((1 - product.price / product.originalPrice) * 100) : 0;
  const variant = product.variants.find((item) => item.availableQuantity > 0);
  const chooseSize = product.variants.length > 1;
  const slug = product.slug || product.id;
  const save = async () => {
    if (!user) {
      navigate('/login', { state: signInState(location) });
      return;
    }
    setSaving(true);
    setSaveError('');
    try {
      await toggleWishlist(product.id);
      setSaved((current) => !current);
    } catch (error) {
      setSaveError(error.message);
    } finally {
      setSaving(false);
    }
  };
  return <article className={styles.card}>
    <div className={styles.imageWrap}><Link to={`/product/${slug}`}>{product.image ? <img {...catalogueImage(product.image, '(max-width: 600px) 46vw, (max-width: 1000px) 30vw, 23vw')} width="360" height="360" alt={product.name} loading="lazy" decoding="async" /> : <span className={styles.placeholder}>{product.name}<small>Photo unavailable</small></span>}</Link>{product.tag && <span className={styles.tag}>{product.tag}</span>}<button className={`${styles.wishlist} ${saved ? styles.active : ''}`} disabled={saving || loading} onClick={save} aria-label={`${saved ? 'Remove' : 'Add'} ${product.name} ${saved ? 'from' : 'to'} wishlist`}><Heart size={17} fill={saved ? 'currentColor' : 'none'} /></button><button className={styles.quickAdd} disabled={!variant} onClick={() => chooseSize ? navigate('/product/' + slug) : onAdd(product, variant)}><ShoppingBag size={14} /> {variant ? (chooseSize ? 'Choose size' : 'Quick add') : 'Sold out'}</button></div>
    <div className={styles.info}><Link to={`/product/${slug}`}><h3>{product.name}</h3></Link><div className={styles.price}><strong>{formatCurrency(product.price)}</strong>{product.originalPrice && <><del>{formatCurrency(product.originalPrice)}</del><span>{discount}% off</span></>}</div><div className={styles.meta}>{product.reviews > 0 && <span className={styles.stars}>★ {product.rating} · {product.reviews} {product.reviews === 1 ? 'review' : 'reviews'}</span>}<span className={product.availability === 'Low stock' ? styles.lowStock : ''}>{product.availability}</span></div></div>
    {saveError && <p className={styles.saveError}>{saveError}</p>}
  </article>;
}
