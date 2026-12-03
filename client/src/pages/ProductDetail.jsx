import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronDown, Heart, Minus, Plus, ShoppingBag, Star, ZoomIn, ZoomOut } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { getProduct, getProductReviews, getRecommendations } from '../services/catalogueApi';
import { addCartItem } from '../services/cartApi';
import { createReview, getRecentlyViewed, getWishlist, recordRecentlyViewed, toggleWishlist } from '../services/customerApi';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/currency';
import styles from './ProductDetail.module.css';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { signInState } from '../utils/authNavigation';

function ProductWishlist({ productId }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  if (!user) return <button className={styles.heart} disabled={loading} onClick={() => navigate('/login', { state: signInState(location) })} aria-label="Add to wishlist"><Heart size={18} /></button>;
  return <SignedInWishlist key={user.id} productId={productId} />;
}

function SignedInWishlist({ productId }) {
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    getWishlist()
      .then(({ items }) => { if (active) setSaved(items.some((item) => item.productId === productId)); })
      .catch(() => { if (active) setError('Unable to load wishlist status.'); });
    return () => { active = false; };
  }, [productId, attempt]);
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await toggleWishlist(productId);
      setSaved(result.saved);
    } catch {
      setSaved(null);
      setError('Unable to confirm the wishlist change.');
    } finally {
      setBusy(false);
    }
  };
  return <div className={styles.wishlistControl}>
    <button className={`${styles.heart} ${saved ? styles.saved : ''}`} disabled={saved === null || busy} onClick={save}
      aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'} aria-pressed={saved ?? undefined}>
      <Heart size={18} fill={saved ? 'currentColor' : 'none'} />
    </button>
    {error && <p role="alert">{error} <button onClick={() => { setError(''); setAttempt(n => n + 1); }}>Retry wishlist</button></p>}
  </div>;
}

export default function ProductDetail() {
  const { id } = useParams();
  return <ProductPage key={id} id={id} />;
}

function ProductPage({ id }) {
  const { user } = useAuth();
  const userId = user?.id;
  const location = useLocation();
  const [product, setProduct] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState('');
  useEffect(() => {
    let active = true;
    setSelectedImage(0);
    setProduct(null);
    setLoadError('');
    getProduct(id)
      .then((result) => { if (active) {
        setProduct(result);
        setVariantId((result.variants.find((item) => item.availableQuantity > 0) || result.variants[0])?.id);
        setQuantity(1);
      } })
      .catch((error) => { if (active) setLoadError(error.status === 404 ? 'This piece is no longer available.' : 'Unable to load this piece.'); });
    return () => { active = false; };
  }, [id, attempt]);
  const [selectedImage, setSelectedImage] = useState(0);
  const [variantId, setVariantId] = useState();
  const [quantity, setQuantity] = useState(1);
  const [zoom, setZoom] = useState(false);
  const [cartMessage, setCartMessage] = useState('');
  const [cartError, setCartError] = useState('');
  const [adding, setAdding] = useState(false);
  const [reviews, setReviews] = useState(null);
  const [reviewsError, setReviewsError] = useState(false);
  const [reviewsAttempt, setReviewsAttempt] = useState(0);
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', body: '' });
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewMessage, setReviewMessage] = useState('');
  const [recent, setRecent] = useState(null);
  const recentlyViewed = recent?.userId === userId ? (recent?.items || []) : [];
  const reviewSlug = product?.slug;
  const [recommendations, setRecommendations] = useState([]);
  useEffect(() => {
    if (!reviewSlug) return;
    let active = true;
    getRecommendations(reviewSlug)
      .then(items => { if (active && Array.isArray(items)) setRecommendations(items); })
      .catch(() => {});
    return () => { active = false; };
  }, [reviewSlug]);
  useEffect(() => {
    if (!product) return;
    document.title = `${product.name} | WEIRO Silver Jewellery`;
    const description = document.querySelector('meta[name="description"]') || document.head.appendChild(Object.assign(document.createElement('meta'), { name: 'description' }));
    description.content = product.description;
    const existingStructuredData = document.getElementById('weiro-product-structured-data');
    existingStructuredData?.remove();
    const structuredData = document.createElement('script');
    structuredData.id = 'weiro-product-structured-data';
    structuredData.type = 'application/ld+json';
    structuredData.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: product.name, description: product.description, image: product.images, brand: { '@type': 'Brand', name: 'WEIRO' }, offers: { '@type': 'Offer', priceCurrency: 'INR', price: product.price, availability: product.availability === 'In stock' ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' } });
    document.head.appendChild(structuredData);
    return () => structuredData.remove();
  }, [product]);
  useEffect(() => {
    if (!reviewSlug) return;
    let active = true;
    getProductReviews(reviewSlug)
      .then((items) => { if (active) setReviews(items); })
      .catch(() => { if (active) setReviewsError(true); });
    return () => { active = false; };
  }, [reviewSlug, reviewsAttempt]);
  useEffect(() => {
    if (!userId || !product) return;
    let active = true;
    recordRecentlyViewed(product.id)
      .then(() => active && getRecentlyViewed())
      .then((items) => {
        if (active) setRecent({ userId, items: items.filter((item) => item.product?.id !== product.id).slice(0, 4) });
      })
      .catch(() => {});
    return () => { active = false; };
  }, [product, userId]);
  if (loadError) return <div className={styles.page}><SiteHeader /><div className={styles.notFound}><h1>Piece unavailable</h1><p>{loadError}</p><button onClick={() => setAttempt(n => n + 1)}>Try again</button><Link to="/shop">Return to shop</Link></div><Footer /></div>;
  if (!product) return <div className={styles.page}><SiteHeader /><main className={styles.main}><div className={styles.skeletonImage} /><div className={styles.skeletonDetails}><div className={styles.skeletonLine} style={{ width: '35%' }} /><div className={styles.skeletonTitle} /><div className={styles.skeletonLine} style={{ width: '25%' }} /><div className={styles.skeletonLine} style={{ width: '90%', height: 64 }} /></div></main></div>;
  const variant = product.variants.find((item) => item.id === variantId);
  const available = Math.max(0, variant?.availableQuantity || 0);
  const price = variant?.priceCents == null ? product.price : variant.priceCents / 100;
  const originalPrice = product.originalPrice > price ? product.originalPrice : null;
  const showOptions = product.variants.length > 1 || Boolean(variant && (variant.size || variant.name.toLowerCase() !== 'default'));
  const hasSizes = product.variants.some(item => item.size);
  const addToBag = async () => {
    if (adding || !variant || quantity > available) return;
    setAdding(true);
    setCartError('');
    setCartMessage('');
    try {
      await addCartItem(variant.id, quantity);
      setCartMessage('Added to your bag');
    } catch (error) {
      setCartError(error.message);
    } finally {
      setAdding(false);
    }
  };
  const submitReview = async (event) => {
    event.preventDefault();
    setReviewBusy(true);
    setReviewMessage('');
    try {
      await createReview({ productId: product.id, rating: Number(reviewForm.rating), title: reviewForm.title.trim() || undefined, body: reviewForm.body.trim() });
      setReviewForm({ rating: 5, title: '', body: '' });
      setReviewMessage('Thank you. Your review has been submitted for approval.');
    } catch (err) {
      setReviewMessage(err.message);
    } finally {
      setReviewBusy(false);
    }
  };
  return <div className={styles.page}>
    <SiteHeader />
    <main className={styles.main}>
      <nav className={styles.breadcrumb} aria-label="Product navigation">
        <Link to="/shop"><ArrowLeft size={16} aria-hidden="true" /> Shop jewellery</Link>
        {product.category && <span>{product.category}</span>}
      </nav>
      <section className={styles.gallery} aria-label="Product photos">
        <div className={styles.mainImage}>
          {product.images.length > 0 ? <>
            <img fetchPriority="high" className={zoom ? styles.zoomed : undefined} src={product.images[selectedImage]} alt={product.name} />
            <button type="button" onClick={() => setZoom(!zoom)} aria-label="Toggle image zoom" aria-pressed={zoom}>
              {zoom ? <ZoomOut size={18} aria-hidden="true" /> : <ZoomIn size={18} aria-hidden="true" />}
            </button>
          </> : <p>Photo unavailable</p>}
        </div>
        {product.images.length > 1 && <div className={styles.thumbs}>
          {product.images.map((image, index) => <button type="button" aria-pressed={selectedImage === index}
            onClick={() => { setSelectedImage(index); setZoom(false); }} key={image}>
            <img loading="lazy" decoding="async" src={image} alt={product.name + ' view ' + (index + 1)} />
          </button>)}
        </div>}
      </section>

      <section className={styles.details} aria-labelledby="product-title">
        {product.material && <p className={styles.eyebrow}>{product.material}</p>}
        <h1 id="product-title">{product.name}</h1>
        <div className={styles.price}>
          <strong>{formatCurrency(price)}</strong>
          {originalPrice && <><del>{formatCurrency(originalPrice)}</del><span>Save {Math.round((1 - price / originalPrice) * 100)}%</span></>}
        </div>
        <div className={styles.rating}>
          {product.reviews > 0 && <span><Star size={14} fill="currentColor" aria-hidden="true" /> {product.rating} / 5</span>}
          <a href="#reviews">{product.reviews > 0 ? product.reviews + (product.reviews === 1 ? ' review' : ' reviews') : 'No reviews yet'}</a>
        </div>
        <p className={styles.description}>{product.description}</p>

        <div className={styles.purchasePanel}>
          <p className={styles.stock} data-available={available > 0}><span aria-hidden="true" />{available > 0 ? 'In stock' : 'Out of stock'}</p>
          {product.id?.startsWith('weiro-studio-') && <p className={styles.purchaseNote}>Sample design · AI-generated image and illustrative stock.</p>}
          {product.fitNotes && <p className={styles.purchaseNote}><strong>Measurements and fit</strong><br />{product.fitNotes}</p>}
          {showOptions && <fieldset className={styles.option}>
            <legend>{hasSizes ? 'Size' : 'Options'}</legend>
            <div className={styles.options}>
              {product.variants.map(item => <button type="button" aria-pressed={variantId === item.id}
                disabled={adding || item.availableQuantity <= 0}
                onClick={() => { setVariantId(item.id); setQuantity(1); setCartMessage(''); setCartError(''); }} key={item.id}>
                {item.size || item.name}{item.availableQuantity <= 0 && ' (sold out)'}
              </button>)}
            </div>
            {hasSizes && <details className={styles.sizeGuide}>
              <summary>Size guide</summary>
              <p>Compare the measurements with a piece that already fits you. For rings, use the same sizing system as the options above.</p>
            </details>}
          </fieldset>}
          <div className={styles.purchase}>
            {available > 0 && <div className={styles.quantity} role="group" aria-label="Quantity">
              <button type="button" disabled={adding || quantity <= 1} onClick={() => setQuantity(quantity - 1)} aria-label="Decrease quantity"><Minus size={16} /></button>
              <span aria-live="polite">{quantity}</span>
              <button type="button" disabled={adding || quantity >= available} onClick={() => setQuantity(quantity + 1)} aria-label="Increase quantity"><Plus size={16} /></button>
            </div>}
            <button type="button" className={styles.addButton} disabled={adding || !available || quantity > available} onClick={addToBag}>
              <ShoppingBag size={17} aria-hidden="true" /> {adding ? 'Adding…' : available ? 'Add to bag' : 'Sold out'}
            </button>
            <ProductWishlist productId={product.id} />
          </div>
          {cartMessage && <p className={styles.cartMessage} role="status">{cartMessage}. <Link to="/cart">View bag</Link></p>}
          {cartError && <p className={styles.cartError} role="alert">{cartError}</p>}
          <p className={styles.purchaseNote}>Delivery options at checkout · <Link to="/care#returns">Returns information</Link></p>
        </div>

        <div className={styles.information}>
          <details open>
            <summary>Product specifications <ChevronDown size={16} aria-hidden="true" /></summary>
            <dl>
              {product.material && <><dt>Material</dt><dd>{product.material}</dd></>}
              {product.weight && product.weight !== '—' && <><dt>Weight</dt><dd>{product.weight} g</dd></>}
              {product.silverPurity && <><dt>Purity</dt><dd>{product.silverPurity}</dd></>}
            </dl>
          </details>
          <details><summary>Care instructions <ChevronDown size={16} aria-hidden="true" /></summary><p>{product.care}</p></details>
          <details>
            <summary>Returns &amp; delivery <ChevronDown size={16} aria-hidden="true" /></summary>
            <p>See shipping options and charges at checkout. Eligible items can be returned within 30 days of delivery.</p>
            <Link to="/care#shipping">Delivery and returns information</Link>
          </details>
        </div>
      </section>
    </main>
    <section id="reviews" className={styles.reviewsSection}><div className={styles.reviewsHeader}><div><p className={styles.eyebrow}>Client notes</p><h2>Reviews{reviews && ' (' + reviews.length + ')'}</h2></div></div><div className={styles.reviewsGrid}><div className={styles.reviewsList}>{reviewsError ? <p role="alert">Unable to load reviews. <button onClick={() => { setReviewsError(false); setReviewsAttempt(n => n + 1); }}>Retry reviews</button></p> : !reviews ? <p role="status">Loading reviews…</p> : reviews.length ? reviews.map((review) => <article className={styles.reviewCard} key={review.id}><div className={styles.reviewMeta}><span className={styles.reviewStars}>{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span><span>{review.user?.firstName || 'Customer'}{review.verifiedPurchase ? ' · Verified purchase' : ''}</span></div>{review.title && <h3>{review.title}</h3>}<p>{review.body}</p><small>{new Date(review.createdAt).toLocaleDateString('en-IN')}</small></article>) : <p className={styles.muted}>No reviews yet for this piece.</p>}</div><div className={styles.reviewFormWrap}><h3>Leave a review</h3>{user ? <form className={styles.reviewForm} onSubmit={submitReview}><label>Rating<select value={reviewForm.rating} onChange={(e) => setReviewForm({ ...reviewForm, rating: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{r} {r === 1 ? 'star' : 'stars'}</option>)}</select></label><label>Title (optional)<input placeholder="Summarize your experience" value={reviewForm.title} onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })} /></label><label>Your review<textarea required minLength={10} rows={4} placeholder="Share how this piece feels and wears (min 10 characters)" value={reviewForm.body} onChange={(e) => setReviewForm({ ...reviewForm, body: e.target.value })} /></label><button className={styles.addButton} disabled={reviewBusy}>{reviewBusy ? 'Submitting…' : 'Submit review'}</button>{reviewMessage && <p className={styles.reviewFeedback}>{reviewMessage}</p>}</form> : <p className={styles.muted}><Link to="/login" state={signInState(location)}>Sign in</Link> after purchasing to leave a verified review.</p>}</div></div></section>{recommendations.length > 0 && <section className={styles.recentSection}><h2>Related pieces</h2><div className={styles.recentGrid}>{recommendations.map(item => <Link key={item.id} className={styles.recentCard} to={'/product/' + encodeURIComponent(item.slug)}>{item.images?.[0]?.url && <img loading="lazy" src={item.images[0].url} alt="" />}<h3>{item.name}</h3><span>{formatCurrency(item.priceCents / 100)}</span></Link>)}</div></section>}{recentlyViewed.length > 0 && <section className={styles.recentSection}><p className={styles.eyebrow}>Continue exploring</p><h2>Recently viewed</h2><div className={styles.recentGrid}>{recentlyViewed.map((item) => <Link className={styles.recentCard} to={`/product/${item.product.slug}`} key={item.id}><img src={item.product.images?.[0]?.url || ''} alt={item.product.name} loading="lazy" /><h3>{item.product.name}</h3><span>{formatCurrency(item.product.priceCents / 100)}</span></Link>)}</div></section>}<Footer /></div>;
}
