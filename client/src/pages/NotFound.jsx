import { Link } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';
import { useDocumentMeta } from '../utils/useDocumentMeta';

export default function NotFound() {
  useDocumentMeta('Page Not Found | WEIRO Silver Jewellery', 'The requested page could not be found.');
  return (
    <>
      <SiteHeader />
      <main className="missing-page">
        <h1>Page not found</h1>
        <p>This page may have moved. Explore the current collection or return to the homepage.</p>
        <nav aria-label="Continue browsing"><Link to="/shop">Browse the shop</Link><Link to="/">Go home</Link></nav>
      </main>
      <Footer />
    </>
  );
}
