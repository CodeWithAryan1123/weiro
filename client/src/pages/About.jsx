import { Link } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';
import styles from './About.module.css';

export default function About() {
  useDocumentMeta('About WEIRO | Our story', 'Discover the shapes, materials and everyday rituals behind WEIRO silver jewellery.');
  return <>
    <SiteHeader />
    <main className={styles.story}>
      <div className={styles.copy}>
        <h1>About WEIRO</h1>
        <p className={styles.intro}>A ring you turn on your finger. A chain you reach for every morning. These are the pieces we like to make.</p>
        <h2>Working in silver</h2>
        <p>Our small studio works with sterling silver, casting each piece and finishing it by hand. A polished dome, the curve of a hoop and the open edge of a cuff each catch the light differently.</p>
        <h2>Everyday Silver</h2>
        <p>Our everyday collection brings those shapes together. Wear a single piece on its own, or pair it with something you’ve kept for years.</p>
        <Link to="/collections/the-form">Explore Everyday Silver <span aria-hidden="true">→</span></Link>
      </div>
      <img className={styles.photo} src="https://images.unsplash.com/photo-1617038260897-41a1f14a8ca0?auto=format&fit=crop&w=1200&q=85" alt="" />
    </main>
    <Footer />
  </>;
}
