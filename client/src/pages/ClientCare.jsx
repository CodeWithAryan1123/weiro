import { Link } from 'react-router-dom';
import SiteHeader from '../components/SiteHeader';
import Footer from '../components/Footer';

export default function ClientCare() {
  return <><SiteHeader /><main className="client-care">
    <h1>Client care</h1>
    <nav aria-label="Client care topics">
      <a href="#shipping">Shipping</a>
      <a href="#returns">Returns</a>
      <a href="#privacy">Account data</a>
      <a href="#contact">Contact</a>
    </nav>
    <section id="shipping">
      <h2>Shipping and delivery</h2>
      <p>Standard delivery is complimentary on orders of ₹5,000 or more. Checkout shows the available delivery options and charges before you pay.</p>
      <p>Once your order ships, its carrier and tracking number appear under Order details.</p>
      <Link to="/account?tab=orders">View orders</Link>
    </section>
    <section id="returns"><h2>Returns</h2><p>Open a delivered order in your account to request a return for an eligible item within 30 days of delivery. You can follow the request and refund status there.</p><Link to="/account?tab=orders">View orders</Link></section>
    <section id="privacy"><h2>Account and order data</h2><p>The store saves your account details, delivery addresses and order history. Razorpay processes checkout payments. You can edit your profile and saved addresses in your account.</p></section>
    <section id="contact">
      <h2>Contact</h2><p>For help with an existing purchase, include your order number so we can find it.</p>
      <a href="mailto:hello@weiro.com">hello@weiro.com</a>
    </section>
  </main><Footer /></>;
}
