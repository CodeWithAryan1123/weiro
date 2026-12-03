import { catalogueImage } from '../utils/catalogueImage';
import { useEffect, useState } from 'react';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import styles from './Home.module.css';
import { getProducts, getStorefront } from '../services/catalogueApi';
import { addCartItem } from '../services/cartApi';
import { subscribe } from '../services/customerApi';
import CatalogueCard from '../components/CatalogueCard';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';

const heroPhoto = 'https://images.unsplash.com/photo-1611652022419-a9419f74343d';

function SectionHeading({ title, href, linkText }) {
  return <div className={styles.sectionHeading}>
    <h2>{title}</h2>
    <Link className={styles.textLink} to={href}>{linkText}<ArrowRight size={16} aria-hidden="true" /></Link>
  </div>;
}


export default function Home() {
  useDocumentMeta('WEIRO — Premium Silver Jewellery', 'WEIRO premium 925 sterling silver jewellery, crafted for everyday ritual.');
  const [storefront, setStorefront] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoadError(false);
    const highlights = getProducts({ bestSellers: 'true', limit: 4 }).then(async best => ({
      showBest: best.items.length > 0,
      products: best.items.length ? best.items : (await getProducts({ featured: 'true', limit: 4 })).items,
    }));
    // Render the banner and categories without waiting for the fallback product list.
    const merge = data => {
      if (active) setStorefront(previous => ({ ...previous, ...data }));
    };
    const fail = () => { if (active) setLoadError(true); };
    getStorefront().then(merge, fail);
    highlights.then(merge, fail);
    return () => { active = false; };
  }, [attempt]);
  const { banner, categories = [], products = [] } = storefront || {};
  const categoriesPending = !storefront?.categories && !loadError;
  const bannerPath = banner?.href;
  const shopPath = bannerPath?.startsWith('/') && !bannerPath.startsWith('//') && !bannerPath.includes('\\') ? bannerPath : '/shop';
  const [subscribed, setSubscribed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [newsletterError, setNewsletterError] = useState('');
  const [bagMessage, setBagMessage] = useState('');
  const addToBag = async (product, variant) => {
    try {
      await addCartItem(variant.id);
      setBagMessage(`${product.name} added to your bag`);
    } catch (error) {
      setBagMessage(error.message);
    }
    window.setTimeout(() => setBagMessage(''), 2400);
  };
  const subscribeToUpdates = async (event) => {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setNewsletterError('');
    try {
      await subscribe(event.currentTarget.elements.email.value);
      setSubscribed(true);
    } catch (error) {
      setNewsletterError(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  return <div id="top">
    <SiteHeader />
    <main className={styles.home}>
      <section className={styles.hero} aria-labelledby="home-title">
        <div className={styles.heroContent}>
          <h1 id="home-title">{banner?.title || 'Silver, worn your way'}</h1>
          <p>{banner?.subtitle || 'Layer a fine chain, stack your favourite rings or wear a single piece of sterling silver close to your heart.'}</p>
          <div className={styles.heroActions}>
            <Link className={styles.primary} to={shopPath}>Shop jewellery <ArrowRight size={18} aria-hidden="true" /></Link>
            {(categoriesPending || categories.length > 0) && <a className={styles.textLink} href="#shop">Browse categories <ArrowDown size={16} aria-hidden="true" /></a>}
          </div>
        </div>
        <img className={styles.heroImage}
          src={banner?.imageUrl || heroPhoto + '?auto=format&fit=crop&w=1200&q=85'}
          srcSet={banner?.imageUrl ? undefined : [480, 800, 1200, 1600].map(width => heroPhoto + '?auto=format&fit=crop&w=' + width + '&q=85 ' + width + 'w').join(', ')}
          sizes="(max-width: 680px) 92vw, (max-width: 1520px) 52vw, 800px"
          fetchPriority="high" alt="" />
      </section>

      <nav className={styles.edits} aria-label="Shop collections">
        <Link to="/collections/the-form">Everyday Silver <ArrowRight size={15} aria-hidden="true" /></Link>
        <Link to="/new-arrivals">New arrivals <ArrowRight size={15} aria-hidden="true" /></Link>
        <Link to="/featured">Featured <ArrowRight size={15} aria-hidden="true" /></Link>
        <Link to="/collections/gifts">Gifts <ArrowRight size={15} aria-hidden="true" /></Link>
        <Link to="/shop?sort=Trending+%2830+days%29">Trending <ArrowRight size={15} aria-hidden="true" /></Link>
        <Link to="/best-sellers">Best sellers <ArrowRight size={15} aria-hidden="true" /></Link>
      </nav>

      {loadError ? <div className={styles.catalogueStatus} role="alert">Unable to load the catalogue. <button type="button" onClick={() => setAttempt(n => n + 1)}>Try again</button></div>
        : null}

      {(categoriesPending || categories.length > 0) && <section className={styles.categorySection} id="shop" aria-busy={categoriesPending}>
        <SectionHeading title="Shop by category" href="/shop" linkText="View all jewellery" />
        <div className={styles.categoryGrid}>
          {categoriesPending && Array.from({ length: 5 }, (_, index) => <div key={index} aria-hidden="true" className={styles.categoryCard} />)}
          {categories.map(category => <Link to={'/category/' + encodeURIComponent(category.slug)} className={styles.categoryCard} key={category.slug}>
            {category.image && <img {...catalogueImage(category.image, '(max-width: 600px) 45vw, (max-width: 1000px) 30vw, 19vw')} width="360" height="360" alt="" loading="lazy" decoding="async" />}
            <span>{category.name}</span><ArrowRight size={16} aria-hidden="true" />
          </Link>)}
        </div>
      </section>}

      {products.length > 0 && <section className={styles.productSection}>
        <SectionHeading title={storefront.showBest ? 'Best sellers' : 'Featured jewellery'}
          href={storefront.showBest ? '/best-sellers' : '/featured'} linkText="View all" />
        <div className={styles.productGrid}>
          {products.map(product => <CatalogueCard key={product.id} product={product} onAdd={addToBag} />)}
        </div>
      </section>}

      <section className={styles.storySection} id="about-us">
        <img src="https://images.unsplash.com/photo-1617038260897-41a1f14a8ca0?auto=format&fit=crop&w=1000&q=85" alt="" loading="lazy" decoding="async" />
        <div className={styles.storyCopy}>
          <h2>Made slowly.<br />Worn for years.</h2>
          <p>We cast each piece in sterling silver and finish it by hand in our small studio.</p>
          <Link className={styles.textLink} to="/about-us">Read our story <ArrowRight size={16} aria-hidden="true" /></Link>
        </div>
      </section>

      <section className={styles.newsletter} id="newsletter">
        <div>
          <h2>Studio updates</h2>
          {subscribed ? <p role="status">Your email has been added to the interest list.</p> : <p>Register your interest in future studio updates.</p>}
        </div>
        {!subscribed && <form onSubmit={subscribeToUpdates}>
          <label htmlFor="email">Email address</label>
          <div className={styles.newsletterFields}>
            <input id="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required
              aria-describedby={newsletterError ? 'newsletter-error' : undefined} />
            <button className={styles.primary} disabled={submitting}>{submitting ? 'Submitting…' : 'Sign up'}</button>
          </div>
          {newsletterError && <p id="newsletter-error" className={styles.newsletterError} role="alert">{newsletterError}</p>}
        </form>}
      </section>
    </main>
    <Footer />
    {bagMessage && <div className={styles.bagMessage} role="status">{bagMessage}</div>}
  </div>;
}
