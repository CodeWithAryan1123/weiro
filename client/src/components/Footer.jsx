import { Link } from 'react-router-dom';
import styles from './Footer.module.css';

export default function Footer() {
  return (
    <footer className={styles.footer} id="footer">
      <div className={styles.top}>
        <div className={styles.identity}>
          <Link className={styles.brand} to="/" aria-label="WEIRO home">WEIRO</Link>
          <a href="mailto:hello@weiro.com">hello@weiro.com</a>
        </div>
        <nav className={styles.group} aria-label="Explore WEIRO">
          <h2>Explore</h2>
          <Link to="/shop">Shop all</Link>
          <Link to="/collections/the-form">Everyday Silver</Link>
          <Link to="/about-us">Our story</Link>
        </nav>
        <nav className={styles.group} aria-label="Client care">
          <h2>Client care</h2>
          <Link to="/care#shipping">Shipping &amp; delivery</Link>
          <Link to="/care#returns">Returns &amp; exchanges</Link>
          <Link to="/care#contact">Contact</Link>
          <Link to="/care#privacy">Privacy policy</Link>
        </nav>
      </div>
      <div className={styles.bottom}>© {new Date().getFullYear()} WEIRO. All rights reserved.</div>
    </footer>
  );
}
