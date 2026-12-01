import Modal from '../components/Modal';
import { useEffect, useState } from 'react';
import { BarChart3, Boxes, ChevronDown, CircleDollarSign, LayoutDashboard, LogOut, Menu, Package, Search, ShieldCheck, Tag, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import * as adminApi from '../services/adminApi';
import { formatCurrency } from '../utils/currency';
import styles from './Admin.module.css';
import { useDocumentMeta } from '../utils/useDocumentMeta';

const tabs = [
  ['overview', 'Overview', LayoutDashboard],
  ['products', 'Products', Package],
  ['orders', 'Orders', Boxes],
  ['returns', 'Returns', Package],
  ['inventory', 'Inventory', BarChart3],
  ['customers', 'Customers', Users],
  ['marketing', 'Marketing', Tag],
  ['audit', 'Audit history', ShieldCheck],
  ['reviews', 'Reviews', Tag],
];

const orderStatuses = ['PENDING', 'PAID', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED', 'EXPIRED'];
const auditEntities = ['Product', 'Inventory', 'Order', 'Coupon', 'Banner', 'PaymentRefund', 'ReturnRequest', 'Review'];

function Metric({ label, value, detail, icon: Icon }) {
  return <article className={styles.metric}><span className={styles.metricIcon}><Icon size={18} /></span><p>{label}</p><strong>{value}</strong><small>{detail}</small></article>;
}

const paymentCurrency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const formatPaise = (paise) => paymentCurrency.format((paise || 0) / 100);

export default function Admin() {
  useDocumentMeta('Admin Control Room | WEIRO', 'WEIRO store administration.');
  const { user, signOut } = useAuth();
  const [tab, setTab] = useState('overview');
  const [mobileNav, setMobileNav] = useState(false);
  if (user.role !== 'ADMIN') return <main className={styles.denied}><ShieldCheck size={34} /><h1>Admin access required</h1><p>This area is restricted to authorised WEIRO administrators.</p><Link to="/">Return to storefront</Link></main>;

  const selectTab = (nextTab) => { setTab(nextTab); setMobileNav(false); };
  return <div className={styles.shell}>
    <aside className={`${styles.sidebar} ${mobileNav ? styles.open : ''}`}>
      <div className={styles.brand}><span>WEIRO</span><small>CONTROL ROOM</small><button className={styles.closeNav} onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <nav>{tabs.map(([key, label, Icon]) => <button className={tab === key ? styles.activeNav : ''} onClick={() => selectTab(key)} key={key}><Icon size={17} />{label}</button>)}</nav>
      <div className={styles.sidebarBottom}><Link to="/">View storefront</Link><button onClick={signOut}><LogOut size={16} />Sign out</button></div>
    </aside>
    {mobileNav && <button className={styles.scrim} onClick={() => setMobileNav(false)} aria-label="Close navigation" />}
    <main className={styles.main}>
      <header className={styles.topbar}><button className={styles.menu} onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20} /></button><div><p className={styles.kicker}>WEIRO / ADMINISTRATION</p><h1>{tabs.find(([key]) => key === tab)?.[1]}</h1></div><div className={styles.adminUser}><span>{user.firstName?.[0]}{user.lastName?.[0]}</span><div><strong>{user.firstName} {user.lastName}</strong><small>Administrator</small></div></div></header>
      <section className={styles.content} key={tab}>
        {tab === 'overview' && <AdminResource load={adminApi.getOverview}>{data => <Overview data={data} />}</AdminResource>}
        {tab === 'products' && <AdminResource load={adminApi.getTaxonomy}>{taxonomy =>
          <AdminList load={adminApi.getProducts} label="products">{(data, onRefresh, total) =>
            <Products data={data} total={total} categories={taxonomy.categories} onRefresh={onRefresh} />}
          </AdminList>}
        </AdminResource>}
        {tab === 'orders' && <AdminList load={adminApi.getOrders} label="orders" filterLabel="Order status" filterOptions={orderStatuses}>{(data, onRefresh, total) =>
          <Orders data={data} total={total} onRefresh={onRefresh} />}
        </AdminList>}
        {tab === 'returns' && <Returns />}
        {tab === 'inventory' && <AdminList load={adminApi.getInventory} label="inventory">{(data, onRefresh) =>
          <Inventory data={data} onRefresh={onRefresh} />}
        </AdminList>}
        {tab === 'customers' && <AdminList load={adminApi.getCustomers} label="customers">{(data, _, total) =>
          <Customers data={data} total={total} />}
        </AdminList>}
        {tab === 'marketing' && <Marketing />}
        {tab === 'reviews' && <AdminList label="reviews" load={adminApi.getReviews}>{(items, refresh) =>
          <Panel title="Review moderation"><Table headers={['Product', 'Rating', 'Review', 'Publication']} rows={items.map(row =>
            [row.product.name, row.rating, [row.title, row.body].filter(Boolean).join(' — '), <ReviewPublication key={row.id} row={row} refresh={refresh} />])} /></Panel>}
        </AdminList>}
        {tab === 'audit' && <AdminList load={adminApi.getAudit} label="audit history" filterLabel="Entity type" filterOptions={auditEntities}>{(data, _, total) =>
          <AuditHistory data={data} total={total} />}
        </AdminList>}
      </section>
    </main>
  </div>;
}

function AdminResource({ load, page, search, status, revision = 0, children }) {
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const requestKey = JSON.stringify([page, search, status, revision, retry]);
  useEffect(() => {
    let active = true;
    load({ page, search, status })
      .then(data => { if (active) setResult({ key: requestKey, data }); })
      .catch(error => { if (active) setResult({ key: requestKey, error: error.message }); });
    return () => { active = false; };
  }, [load, page, search, status, requestKey]);
  if (result?.key !== requestKey) return <p className={styles.empty} role="status">Loading records…</p>;
  if (result.error) return <div className={styles.error} role="alert">{result.error} <button onClick={() => setRetry(n => n + 1)}>Retry</button></div>;
  return children(result.data);
}

function AdminList({ load, label, filterLabel, filterOptions, revision = 0, children }) {
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [updates, setUpdates] = useState(0);
  return <>
    <form className={styles.toolbar} onSubmit={event => { event.preventDefault(); setPage(1); setSearch(draft.trim()); }}>
      <label className={styles.search}><Search size={16} /><input aria-label={`Search ${label}`} maxLength={120}
        value={draft} onChange={event => setDraft(event.target.value)} placeholder={`Search ${label}`} /></label>
      <button type="submit" className={styles.textButton}>Search</button>
      {search && <button type="button" className={styles.textButton} onClick={() => { setDraft(''); setSearch(''); setPage(1); }}>Clear search</button>}
      {filterOptions && <label>{filterLabel} <select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="">All</option>
        {filterOptions.map(value => <option key={value}>{value}</option>)}
      </select></label>}
    </form>
    <AdminResource load={load} page={page} search={search} status={status} revision={revision + updates}>
      {({ items, pagination }) => <>
        {children(items, () => setUpdates(n => n + 1), pagination.total)}
        {pagination.pages > 1 && <nav className={styles.pagination} aria-label={`${label} pages`}>
          <button disabled={pagination.page <= 1} onClick={() => setPage(pagination.page - 1)}>Previous</button>
          <span>Page {pagination.page} of {pagination.pages}</span>
          <button disabled={pagination.page >= pagination.pages} onClick={() => setPage(pagination.page + 1)}>Next</button>
        </nav>}
      </>}
    </AdminResource>
  </>;
}

function Overview({ data }) {
  const metrics = data.metrics || {};
  return <>
    <div className={styles.metricGrid}>
      <Metric label="Net captured revenue" value={formatPaise(metrics.revenueCents)}
        detail={`${formatPaise(metrics.capturedCents)} captured · ${formatPaise(metrics.refundedCents)} refunded`} icon={CircleDollarSign} />
      <Metric label="Total orders" value={metrics.orders || 0} detail={`${metrics.pendingOrders || 0} currently active`} icon={Boxes} />
      <Metric label="Customers" value={metrics.customers || 0} detail="Registered shoppers" icon={Users} />
      <Metric label="Live products" value={metrics.products || 0} detail={`${metrics.lowStock || 0} need attention`} icon={Package} />
    </div>
    {metrics.unreconciledRefunds > 0 && <p role="status">{metrics.unreconciledRefunds} historical payments are excluded from net revenue until their refunds are reconciled.</p>}
    <div className={styles.twoCol}>
      <Panel title="Recent payments"><Table headers={['Order', 'Customer', 'Status', 'Amount']} rows={(data.recentTransactions || []).map((item) => [item.order?.orderNumber, item.order?.user?.email, item.status, formatPaise(item.amountCents)])} /></Panel>
      <Panel title="Low stock alerts"><Table headers={['Product', 'Variant', 'Available']} rows={(data.lowStock || []).map((item) => [item.product.name, item.variant.name, item.available])} /></Panel>
    </div>
  </>;
}

const emptyProductForm = { name: '', slug: '', description: '', material: '925 Sterling Silver', style: 'Minimal', categoryId: '', price: '', compareAtPrice: '', images: [], variants: [], isFeatured: false, isNewArrival: false, isActive: true };

function Products({ data, total, categories, onRefresh }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(emptyProductForm);
  const [formError, setFormError] = useState('');

  const startEdit = (product) => {
    setEditingId(product.id);
    setAdding(true);
    setFormError('');
    setForm({
      name: product.name || '',
      slug: product.slug || '',
      description: product.description || '',
      material: product.material || '925 Sterling Silver',
      style: product.style || 'Minimal',
      categoryId: product.categoryId || product.category?.id || '',
      price: product.priceCents != null ? String(product.priceCents / 100) : '',
      compareAtPrice: product.compareAtCents != null ? String(product.compareAtCents / 100) : '',
      silverPurity: product.silverPurity,
      weightGrams: product.weightGrams,
      isFeatured: Boolean(product.isFeatured),
      isNewArrival: Boolean(product.isNewArrival),
      isActive: product.isActive !== false,
    });
  };

  const resetForm = () => {
    setAdding(false);
    setEditingId(null);
    setForm(emptyProductForm);
    setFormError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    try {
      if (editingId) await adminApi.updateProduct(editingId, form);
      else await adminApi.createProduct(form);
      resetForm();
      onRefresh();
    } catch (err) {
      setFormError(err.message);
    }
  };

  return <>
    <div className={styles.toolbar}>
      <button className={styles.primary} onClick={() => { if (adding) resetForm(); else { setEditingId(null); setForm(emptyProductForm); setAdding(true); } }}>{adding ? 'Close form' : '+ Add product'}</button>
    </div>
    {adding && <form className={styles.formCard} onSubmit={submit}>
      <h2>{editingId ? 'Edit product' : 'Add product'}</h2>
      {formError && <p className={styles.inlineError}>{formError}</p>}
      <div className={styles.formGrid}>
        {[['name', 'Product name'], ['slug', 'Slug'], ['description', 'Description'], ['material', 'Material'], ['style', 'Style'], ['price', 'Price in INR'], ['compareAtPrice', 'Compare-at price (optional)']].map(([key, label]) => (
          <label key={key}>{label}<input required={['name', 'slug', 'description', 'material', 'style', 'price'].includes(key)} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>
        ))}
        <label>Category
          <select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
            <option value="">Select category</option>
            {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
          </select>
        </label>
        {!editingId && <>
          <label>Image URLs (one per line)<textarea rows="3" onChange={(event) => setForm({ ...form, images: event.target.value.split('\n').filter(Boolean) })} /></label>
          <label>Variants (SKU|name|size|quantity per line)<textarea rows="3" onChange={(event) => setForm({ ...form, variants: event.target.value.split('\n').filter(Boolean).map((line) => { const [sku, name, size, quantity] = line.split('|'); return { sku, name, size, quantity }; }) })} /></label>
        </>}
      </div>
      <div className={styles.checkboxRow}>
        <label><input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} /> Featured</label>
        <label><input type="checkbox" checked={form.isNewArrival} onChange={(e) => setForm({ ...form, isNewArrival: e.target.checked })} /> New arrival</label>
        <label><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Published</label>
      </div>
      <div style={{ display: 'flex', gap: '10px' }}>
        <button className={styles.primary}>{editingId ? 'Save changes' : 'Create product'}</button>
        <button type="button" className={styles.textButton} onClick={resetForm}>Cancel</button>
      </div>
    </form>}
    <Panel title={`${total} products`}>
      <Table
       
        headers={['Product', 'Category', 'Price', 'Available', 'State', 'Actions']}
        rows={data.map((product) => [
          product.name,
          product.category?.name,
          formatCurrency(product.priceCents / 100),
          product.variants.reduce((sum, item) => sum + (item.inventory ? item.inventory.quantity - item.inventory.reserved : 0), 0),
          product.isActive ? 'Published' : 'Archived',
          <span key={product.id} style={{ display: 'inline-flex', gap: '12px' }}>
            <button className={styles.textButton} onClick={() => startEdit(product)}>Edit</button>
            {product.isActive && <button className={styles.textButton} onClick={async () => { await adminApi.archiveProduct(product.id); onRefresh(); }}>Archive</button>}
          </span>,
        ])}
      />
    </Panel>
  </>;
}

function Orders({ data, total, onRefresh }) {
  const [updateError, setUpdateError] = useState('');
  const update = async (orderId, status, tracking) => {
    setUpdateError('');
    try {
      await adminApi.updateOrderStatus(orderId, status, tracking);
      onRefresh();
    } catch (error) {
      setUpdateError(error.message);
    }
  };
  const nextStatus = { PAID: 'PROCESSING', PROCESSING: 'SHIPPED', SHIPPED: 'DELIVERED' };
  const rows = data.map((order) => {
    const canCancel = order.status === 'PENDING' && !order.payment?.razorpayOrderId &&
      !['AUTHORIZED', 'PAID', 'REFUNDED'].includes(order.payment?.status) &&
      ['RESERVED', 'RELEASED'].includes(order.inventoryStatus);
    const allowed = canCancel ? 'CANCELLED' :
      (order.payment?.status === 'PAID' || (order.status === 'SHIPPED' && order.payment?.status === 'REFUNDED')) && order.inventoryStatus === 'CONSUMED' ? nextStatus[order.status] : undefined;
    return [
      order.orderNumber, order.user?.email, new Date(order.createdAt).toLocaleDateString('en-IN'),
      formatCurrency(order.totalCents / 100), order.status,
      <div key={order.id}>{order.payment?.paymentAttempts?.map((attempt) =>
        <p key={attempt.id}>{attempt.razorpayPaymentId} · {attempt.reviewReason}</p>
      )}</div>,
      allowed === 'SHIPPED' ? <form key={order.id} onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        update(order.id, 'SHIPPED', { carrier: fields.get('carrier'), trackingCode: fields.get('trackingCode') });
      }}>
        <input required aria-label="Carrier" name="carrier" placeholder="Carrier" maxLength={120} />
        <input required aria-label="Tracking code" name="trackingCode" placeholder="Tracking code" maxLength={200} />
        <button type="submit">Mark shipped</button>
      </form> : <select key={order.id} aria-label={`Update order ${order.orderNumber}`} value={order.status} disabled={!allowed}
        onChange={(event) => update(order.id, event.target.value)}>
        <option>{order.status}</option>{allowed && <option>{allowed}</option>}
      </select>,
      <OrderRefunds key={order.id} order={order} onRefresh={onRefresh} />,
    ];
  });
  return <Panel title={`${total} orders`}>
    {updateError && <p role="alert" className={styles.inlineError}>{updateError}</p>}
    <Table headers={['Order', 'Customer', 'Date', 'Total', 'Status', 'Payment review', 'Update', 'Refunds']} rows={rows} />
  </Panel>;
}

function Returns() {
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    adminApi.getReturns(page).then((result) => { if (active) setData(result); })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [page, revision]);
  const refresh = () => setRevision((value) => value + 1);
  return <Panel title="Returns">
    <button onClick={refresh}>Refresh returns</button>
    {error && <p role="alert">{error}</p>}
    {data ? <>
      {data.items.length === 0 && <p>No return requests.</p>}
      {data.items.map((row) => <ReturnActions key={row.id} row={row} onRefresh={refresh} />)}
      {data.total > 25 && <nav><button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span> Page {page} </span><button disabled={page * 25 >= data.total} onClick={() => setPage(page + 1)}>Next</button></nav>}
    </> : !error && <p>Loading returns...</p>}
  </Panel>;
}

function ReturnActions({ row, onRefresh }) {
  const [restock, setRestock] = useState(false);
  const [amount, setAmount] = useState((row.maximumCents / 100).toFixed(2));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(status) {
    setBusy(true);
    setError('');
    try {
      const amountCents = Math.round(Number(amount) * 100);
      if (status === 'REFUNDED' && !window.confirm('Issue a refund of ' + formatPaise(amountCents) + '?')) return;
      await adminApi.updateReturn(row, { status, restock, amountCents }, 'return-' + row.id + '-' + row.refunds.length);
      onRefresh();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <article><h3>{row.orderNumber} / {row.orderItem.productName}</h3>
    <p>{row.orderItem.sku} / Quantity {row.orderItem.quantity} / {row.status}</p><p>{row.reason}</p>
    {row.refunds.map((refund, i) => <p key={i}>{formatPaise(refund.amountCents)} / {refund.status}</p>)}
    {row.status === 'REQUESTED' && <><button disabled={busy} onClick={() => act('APPROVED')}>Approve</button>
      <button disabled={busy} onClick={() => act('REJECTED')}>Reject</button></>}
    {row.status === 'APPROVED' && <><label><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} />All returned units are fit for resale</label>
      <button disabled={busy} onClick={() => act('RECEIVED')}>Record receipt</button></>}
    {row.status === 'RECEIVED' && row.maximumCents === 0 && <p>No merchandise refund due.</p>}
    {row.status === 'RECEIVED' && row.maximumCents > 0 && row.refunds.every((item) => item.status === 'FAILED') && <form onSubmit={(e) => { e.preventDefault(); act('REFUNDED'); }}>
      <label>Refund amount (INR)<input required type="number" min="0.01" max={row.maximumCents / 100} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
      <button disabled={busy}>Issue return refund</button></form>}
    {error && <p role="alert">{error}</p>}
  </article>;
}

function OrderRefunds({ order, onRefresh }) {
  const { payment } = order;
  const storageKey = `weiro-refund-attempt:${order.id}`;
  const [attempt, setAttempt] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(storageKey)); } catch { return null; }
  });
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!payment?.razorpayPaymentId || !['PAID', 'REFUNDED'].includes(payment.status)) return null;
  const refunds = payment.refunds || [];
  const remaining = payment.amountCents - refunds.reduce((total, refund) => total + (refund.status === 'FAILED' ? 0 : refund.amountCents), 0);

  function remember(value) {
    setAttempt(value);
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The server retains the request once received. */ }
  }

  async function submit(event) {
    event.preventDefault();
    const paise = attempt?.amountCents ?? (amount.trim() ? Math.round(Number(amount) * 100) : remaining);
    if (!Number.isSafeInteger(paise) || paise <= 0 || (!attempt && paise > remaining)) {
      setError('Enter an amount within the available captured balance.');
      return;
    }
    if (!attempt && !window.confirm(`Refund ${formatPaise(paise)} for order ${order.orderNumber}?`)) return;
    const current = attempt || { key: crypto.randomUUID(), amountCents: paise };
    remember(current);
    setBusy(true);
    setError('');
    try {
      const refund = await adminApi.refundOrder(order.id, current.amountCents, current.key);
      remember(null);
      if (refund.status === 'FAILED') setError('Razorpay rejected the refund. No amount was deducted.');
      else onRefresh();
    } catch (requestError) {
      if ([400, 403, 404, 409].includes(requestError.status)) remember(null);
      setError(requestError.message);
    } finally { setBusy(false); }
  }

  return <details>
    <summary>{refunds.length ? `${refunds.length} refund${refunds.length === 1 ? '' : 's'}` : 'Manage refunds'}</summary>
    {refunds.length > 0 && <ul>{refunds.map((refund) =>
      <li key={refund.id}>{formatPaise(refund.amountCents)} · {refund.status.toLowerCase()}</li>
    )}</ul>}
    {!payment.refundLedgerComplete && <p>Historical refund needs reconciliation.</p>}
    {payment.refundLedgerComplete && (attempt || (payment.status === 'PAID' && remaining > 0)) && <form onSubmit={submit}>
      {attempt ? <p>Retry ${formatPaise(attempt.amountCents)}</p> : <label>Amount in ₹
        <input type="number" min="0.01" step="0.01" max={remaining / 100} placeholder="Full remaining balance"
          value={amount} onChange={(event) => setAmount(event.target.value)} disabled={busy} />
      </label>}
      <button type="submit" className={styles.textButton} disabled={busy}>{attempt ? 'Retry refund request' : 'Review refund'}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </details>;
}

function Inventory({ data, onRefresh }) {
  const [target, setTarget] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('ADMIN_ADJUSTMENT');
  const [adjustError, setAdjustError] = useState('');
  const submitAdjustment = async (event) => {
    event.preventDefault();
    setAdjustError('');
    try {
      await adminApi.adjustInventory(target.variantId, Number(amount), reason);
      setTarget(null);
      setAmount('');
      onRefresh();
    } catch (err) {
      setAdjustError(err.message);
    }
  };
  return <>
    {target && <Modal label="Adjust stock" onClose={() => setTarget(null)}><div className={styles.modalBackdrop} onClick={() => setTarget(null)}>
      <form className={styles.modalCard} onClick={(e) => e.stopPropagation()} onSubmit={submitAdjustment}>
        <h2>Adjust stock</h2>
        <p className={styles.modalSub}>{target.product.name} — {target.variant.name} (On hand: {target.quantity})</p>
        {adjustError && <p className={styles.inlineError}>{adjustError}</p>}
        <label>Quantity adjustment (+/-)<input required type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="e.g. 10 or -2" /></label>
        <label>Reason<input required value={reason} onChange={(e) => setReason(e.target.value)} /></label>
        <div style={{ display: 'flex', gap: '10px', marginTop: '14px' }}>
          <button className={styles.primary}>Apply adjustment</button>
          <button type="button" className={styles.textButton} onClick={() => setTarget(null)}>Cancel</button>
        </div>
      </form>
    </div></Modal>}
    <Panel title="Inventory movement"><Table headers={['Product', 'Variant', 'On hand', 'Reserved', 'Available', 'Low-stock threshold', 'Adjust']} rows={data.map((item) => [item.product.name, item.variant.name, item.quantity, item.reserved, item.quantity - item.reserved, item.lowStockAt, <button key={item.variantId} className={styles.textButton} onClick={() => { setTarget(item); setAmount(''); setAdjustError(''); }}>Adjust stock</button>])} /></Panel>
  </>;
}

function Customers({ data, total }) { return <Panel title={`${total} customers`}><Table headers={['Customer', 'Email', 'Orders', 'Joined']} rows={data.map((customer) => [`${customer.firstName} ${customer.lastName}`, customer.email, customer._count.orders, new Date(customer.createdAt).toLocaleDateString('en-IN')])} /></Panel>; }

function Marketing() {
  const [form, setForm] = useState({ code: '', discountType: 'PERCENTAGE', discountValue: '', maxUses: '' });
  const [banner, setBanner] = useState({ title: '', subtitle: '', imageUrl: '', href: '' });
  const [couponRevision, refreshCoupons] = useState(0);
  const [bannerRevision, refreshBanners] = useState(0);
  const [couponError, setCouponError] = useState('');
  const [bannerError, setBannerError] = useState('');
  const submit = async (event) => { event.preventDefault(); setCouponError(''); try { await adminApi.createCoupon(form); setForm({ ...form, code: '', discountValue: '' }); refreshCoupons(n => n + 1); } catch (err) { setCouponError(err.message); } };
  const createMarketingBanner = async (event) => { event.preventDefault(); setBannerError(''); try { await adminApi.createBanner(banner); setBanner({ title: '', subtitle: '', imageUrl: '', href: '' }); refreshBanners(n => n + 1); } catch (err) { setBannerError(err.message); } };
  return <div className={styles.marketingGrid}><Panel title="Coupons">{couponError && <p className={styles.inlineError} style={{ margin: '12px 18px 0' }}>{couponError}</p>}<form className={styles.inlineForm} onSubmit={submit}><input required placeholder="Code" value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} /><select value={form.discountType} onChange={(event) => setForm({ ...form, discountType: event.target.value })}><option>PERCENTAGE</option><option>FIXED</option></select><input required type="number" placeholder="Value" value={form.discountValue} onChange={(event) => setForm({ ...form, discountValue: event.target.value })} /><button className={styles.primary}>Create</button></form><AdminList load={adminApi.getCoupons} label="coupons" revision={couponRevision}>{(items) => <Table headers={['Code', 'Type', 'Value', 'Uses']} rows={items.map((coupon) => [coupon.code, coupon.discountType, coupon.discountValue, `${coupon.uses}/${coupon.maxUses || '∞'}`])} />}</AdminList></Panel><Panel title="Newsletter subscribers"><AdminList load={adminApi.getNewsletter} label="newsletter">{(items) => <Table headers={['Email', 'Status', 'Joined']} rows={items.map((item) => [item.email, item.isConfirmed ? 'Confirmed' : 'Pending', new Date(item.createdAt).toLocaleDateString('en-IN')])} />}</AdminList></Panel><Panel title="Homepage banners">{bannerError && <p className={styles.inlineError} style={{ margin: '12px 18px 0' }}>{bannerError}</p>}<form className={styles.bannerForm} onSubmit={createMarketingBanner}>{[['title', 'Title'], ['subtitle', 'Subtitle'], ['imageUrl', 'Image URL'], ['href', 'Link']].map(([key, label]) => <input key={key} required={key === 'title' || key === 'imageUrl'} placeholder={label} value={banner[key]} onChange={(event) => setBanner({ ...banner, [key]: event.target.value })} />)}<button className={styles.primary}>Publish banner</button></form><AdminList load={adminApi.getBanners} label="banners" revision={bannerRevision}>{(items, refresh) => <Table headers={['Title', 'Status', 'Action']} rows={items.map((item) => [item.title, item.isActive ? 'Active' : 'Archived', <button key={item.id} className={styles.textButton} onClick={async () => { await adminApi.archiveBanner(item.id); refresh(); }}>Archive</button>])} />}</AdminList></Panel><Panel title="Catalogue taxonomy"><AdminResource load={adminApi.getTaxonomy}>{data => <Table headers={['Type', 'Name', 'Products']} rows={[(data.categories || []).map((item) => ['Category', item.name, item._count.products]), (data.collections || []).map((item) => ['Collection', item.name, item._count.products])].flat()} />}</AdminResource></Panel></div>;
}

function ReviewPublication({ row, refresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit() {
    setBusy(true);
    setError('');
    try { await adminApi.moderateReview(row.id, !row.isApproved); refresh(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <><button disabled={busy} onClick={submit}>{row.isApproved ? 'Unpublish' : 'Publish'}</button>{error && <p role="alert">{error}</p>}</>;
}

function AuditHistory({ data, total }) {
  const format = value => {
    if (!value) return '—';
    try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
  };
  return <Panel title={total + ' audit entries'}>
    {data.length > 0 && <a download="weiro-audit-page.json"
      href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(data, null, 2))}>
      Download this page as JSON
    </a>}
    <Table headers={['Time', 'Admin', 'Action', 'Record', 'Changes']} rows={data.map(entry => [
      new Date(entry.createdAt).toLocaleString('en-IN'),
      entry.admin.email,
      entry.action,
      [entry.entityType, entry.entityId].filter(Boolean).join(' · '),
      <details key={entry.id}>
        <summary>View changes</summary>
        <p>Before</p><pre className={styles.auditValue}>{format(entry.previousValue)}</pre>
        <p>After</p><pre className={styles.auditValue}>{format(entry.newValue)}</pre>
      </details>,
    ])} />
  </Panel>;
}

function Panel({ title, children }) { return <article className={styles.panel}><div className={styles.panelHeader}><h2>{title}</h2><ChevronDown size={16} /></div>{children}</article>; }
function Table({ headers, rows }) {
  return <div className={styles.tableWrap}><table>
    <thead><tr>{headers.map(header => <th key={header}>{header}</th>)}</tr></thead>
    <tbody>{rows.length ? rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) =>
      <td key={cellIndex}>{cell}</td>)}</tr>) : <tr><td colSpan={headers.length} className={styles.empty}>No records found</td></tr>}</tbody>
  </table></div>;
}
