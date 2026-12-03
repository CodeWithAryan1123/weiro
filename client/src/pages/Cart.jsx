import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Minus, Plus, ShoppingBag as BagIcon, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getCart, removeCartItem, updateCartItem } from '../services/cartApi';
import { useAuth } from '../context/AuthContext';
import { formatCurrency } from '../utils/currency';
import styles from './Cart.module.css';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';

export default function Cart() {
  useDocumentMeta('Shopping Bag | WEIRO Silver Jewellery', 'Review your selected WEIRO sterling silver jewellery pieces.');
  const { user } = useAuth();
  return <ShoppingBag key={user?.id ?? 'guest'} />;
}

function ShoppingBag() {
  const { user } = useAuth();
  const [cart, setCart] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const writes = useRef({ count: 0, confirmed: null, failed: false });

  useEffect(() => {
    let active = true;
    getCart()
      .then((current) => {
        if (!active) return;
        writes.current.confirmed = current;
        writes.current.failed = false;
        setCart(current);
        setError('');
      })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [reload]);

  const saveItem = async (itemId, quantity) => {
    const queue = writes.current;
    if (queue.failed) return;
    queue.count += 1;
    setSaving(true);
    setCart((current) => {
      const items = quantity === 0
        ? current.items.filter((entry) => entry.id !== itemId)
        : current.items.map((entry) => entry.id === itemId
          ? { ...entry, quantity, lineTotalCents: Math.round(entry.lineTotalCents * quantity / entry.quantity) }
          : entry);
      const subtotalCents = items.reduce((sum, entry) => sum + entry.lineTotalCents, 0);
      return { ...current, items, subtotalCents, totalCents: subtotalCents + current.shippingCents };
    });
    try {
      queue.confirmed = await (quantity === 0 ? removeCartItem(itemId) : updateCartItem(itemId, quantity));
    } catch (requestError) {
      queue.failed = true;
      setError('A bag change could not be confirmed. ' + requestError.message);
    } finally {
      queue.count -= 1;
      if (queue.count === 0) {
        setCart(queue.confirmed);
        setSaving(false);
      }
    }
  };
  const refresh = () => {
    setCart(null);
    setError('');
    setReload((previous) => previous + 1);
  };
  const itemCount = cart?.items.reduce((total, item) => total + item.quantity, 0) ?? 0;
  const blocked = cart?.items.some(item => !item.sellable || item.quantity > item.available);

  return <div className={styles.page}>
    <SiteHeader />
    <main className={styles.content}>
      <div className={styles.heading}>
        <div>
          <h1>Your bag</h1>
          {cart && <p>{itemCount} {itemCount === 1 ? 'item' : 'items'}</p>}
        </div>
        <Link className={styles.continue} to="/shop"><ArrowLeft size={16} aria-hidden="true" /> Continue shopping</Link>
      </div>
      {error && <div className={styles.error} role="alert">{error} {!saving && <button onClick={refresh}>Reload bag</button>}</div>}
      {!cart && !error && <p role="status">Loading your bag…</p>}
      {saving && <p className={styles.status} role="status">Saving bag changes…</p>}
      {cart?.items.length > 0 && <div className={styles.columns}>
        <section className={styles.items} aria-label="Items in your bag">
          {cart.items.map(item => {
            const variantName = item.variant.size || item.variant.name;
            return <article className={styles.item} key={item.id}>
              <div className={styles.image}>{item.product.image && <img src={item.product.image} alt="" />}</div>
              <div className={styles.description}>
                <h2>{item.product.slug ? <Link to={'/product/' + encodeURIComponent(item.product.slug)}>{item.product.name}</Link> : item.product.name}</h2>
                {variantName && variantName !== 'Default' && <p>{variantName}</p>}
                {!item.sellable ? <p className={styles.itemError}>Unavailable. Remove this item to check out.</p>
                  : item.quantity > item.available && <p className={styles.itemError}>Only {item.available} available. Adjust the quantity or remove this item.</p>}
                <div className={styles.quantity} role="group" aria-label={'Quantity for ' + item.product.name}>
                  <button disabled={!item.sellable || Boolean(error) || item.quantity <= 1} onClick={() => saveItem(item.id, item.quantity - 1)} aria-label="Decrease"><Minus size={15} /></button>
                  <span>{item.quantity}</span>
                  <button disabled={!item.sellable || Boolean(error) || item.quantity >= item.available} onClick={() => saveItem(item.id, item.quantity + 1)} aria-label="Increase"><Plus size={15} /></button>
                </div>
              </div>
              <div className={styles.itemTotal}>
                <strong>{formatCurrency(item.lineTotalCents / 100)}</strong>
                <button className={styles.remove} disabled={Boolean(error)} onClick={() => saveItem(item.id, 0)} aria-label="Remove item" title={'Remove ' + item.product.name}><Trash2 size={16} /></button>
              </div>
            </article>;
          })}
        </section>

        <aside className={styles.summary} aria-labelledby="summary-heading">
          <h2 id="summary-heading">Order summary</h2>
          <dl>
            <div><dt>Subtotal</dt><dd>{formatCurrency(cart.subtotalCents / 100)}</dd></div>
            <div><dt>Shipping</dt><dd>{cart.shippingCents ? formatCurrency(cart.shippingCents / 100) : 'Complimentary'}</dd></div>
            <div className={styles.total}><dt>Total</dt><dd>{formatCurrency(cart.totalCents / 100)}</dd></div>
          </dl>
          {saving || error || blocked ? <button className={styles.checkout} disabled>Checkout <ArrowRight size={16} /></button>
            : <Link to="/checkout" className={styles.checkout}>{user ? 'Checkout' : 'Sign in to checkout'} <ArrowRight size={16} /></Link>}
          {blocked ? <p>Review the unavailable items in your bag to continue.</p> : <p>Secure checkout · <Link to="/care#returns">30-day returns</Link></p>}
        </aside>
      </div>}
      {cart?.items.length === 0 && !saving && <section className={styles.empty}>
        <BagIcon size={28} aria-hidden="true" />
        <h2>Your bag is empty</h2>
        <Link to="/shop" className={styles.checkout}>Explore jewellery <ArrowRight size={16} /></Link>
      </section>}
    </main>
    <Footer />
  </div>;
}
