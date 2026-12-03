import SearchButton from './SearchButton';
import Modal from './Modal';
import { Heart, Menu, ShoppingBag, UserRound, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';
import styles from './SiteHeader.module.css';
import { getCart } from '../services/cartApi';
import { useAuth } from '../context/AuthContext';

export default function SiteHeader() {
  const contentStart = useRef(null);
  const [open, setOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const { user, loading } = useAuth();
  const userId = user?.id;
  useEffect(() => {
    if (loading) return;
    let current = true;
    let receivedUpdate = false;
    setCartCount(0);
    const updateCount = (cart) => setCartCount((cart.items || []).reduce((total, item) => total + item.quantity, 0));
    const handleCartUpdate = (event) => {
      receivedUpdate = true;
      updateCount(event.detail);
    };
    window.addEventListener('cart-updated', handleCartUpdate);
    getCart().then((cart) => {
      if (current && !receivedUpdate) updateCount(cart);
    }).catch(() => {});
    return () => {
      current = false;
      window.removeEventListener('cart-updated', handleCartUpdate);
    };
  }, [loading, userId]);
  const close = () => setOpen(false);
  return <><button type="button" className={styles.skip} onClick={() => contentStart.current?.focus()}>Skip to content</button><div className={styles.announcement}>Complimentary standard shipping from ₹5,000 <span>•</span> 30-day returns</div><header className={styles.header}><button className={styles.menu} onClick={() => setOpen(true)} aria-label="Open navigation"><Menu size={20} /></button><Link className={styles.logo} to="/">WEIRO</Link><nav className={styles.nav}><Link to="/" onClick={close}>Home</Link><Link to="/shop" onClick={close}>Shop</Link><Link to="/about-us" onClick={close}>About Us</Link><Link to="/care#contact" onClick={close}>Contact</Link></nav><div className={styles.actions}><SearchButton className={styles.searchAction} /><Link to="/account" aria-label="Account"><UserRound size={18} /></Link><Link to="/account?tab=wishlist" aria-label="Wishlist"><Heart size={18} /></Link><Link to="/cart" aria-label="Shopping bag"><ShoppingBag size={18} /><span>{cartCount}</span></Link></div></header>{open && <div className={styles.backdrop} onClick={close} />}{open && <Modal label="Site navigation" onClose={close}><aside className={`${styles.drawer} ${open ? styles.open : ''}`}><button onClick={close} aria-label="Close navigation"><X size={20} /></button><nav><Link to="/" onClick={close}>Home</Link><Link to="/shop" onClick={close}>Shop all</Link><Link to="/account" onClick={close}>My account</Link><Link to="/cart" onClick={close}>Shopping bag</Link><Link to="/about-us" onClick={close}>Our story</Link><Link to="/care#contact" onClick={close}>Contact</Link></nav></aside></Modal>}<span className={styles.contentStart} tabIndex={-1} ref={contentStart} /></>;
}
