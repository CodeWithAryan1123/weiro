import { lazy, Suspense, useState } from 'react';
import { BarChart3, Boxes, CircleDollarSign, LayoutDashboard, LogOut, Menu, Package, ShieldCheck, Tag, Users, X } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import * as adminApi from '../services/adminApi';
import styles from './Admin.module.css';
import { useDocumentMeta } from '../utils/useDocumentMeta';
import { formatPaise } from '../utils/adminCurrency';
import { AdminResource, AdminList, DownloadPage, ConfirmAction, Panel, Table } from './AdminShared';

const Products = lazy(() => import('./AdminProducts').then(module => ({ default: module.Products })));
const Orders = lazy(() => import('./AdminOrders').then(module => ({ default: module.Orders })));
const Returns = lazy(() => import('./AdminOrders').then(module => ({ default: module.Returns })));
const Customers = lazy(() => import('./AdminOrders').then(module => ({ default: module.Customers })));
const Marketing = lazy(() => import('./AdminMarketing').then(module => ({ default: module.Marketing })));
const Inventory = lazy(() => import('./AdminInventory').then(module => ({ default: module.Inventory })));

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
const auditEntities = ['Product', 'Inventory', 'Order', 'Coupon', 'Banner', 'PaymentRefund', 'ReturnRequest', 'Review', 'User', 'Category', 'Collection'];

function Metric({ label, value, detail, icon: Icon }) {
  return <article className={styles.metric}><span className={styles.metricIcon}><Icon size={18} /></span><p>{label}</p><strong>{value}</strong><small>{detail}</small></article>;
}


export default function Admin() {
  useDocumentMeta('Admin Control Room | WEIRO', 'WEIRO store administration.');
  const { user, signOut } = useAuth();
  const [params, setParams] = useSearchParams();
  const requestedTab = params.get('tab');
  const tab = tabs.some(([key]) => key === requestedTab) ? requestedTab : 'overview';
  const [range, setRange] = useState('all');
  const [mobileNav, setMobileNav] = useState(false);
  if (user.role !== 'ADMIN') return <main className={styles.denied}><ShieldCheck size={34} /><h1>Admin access required</h1><p>This area is restricted to authorised WEIRO administrators.</p><Link to="/">Return to storefront</Link></main>;

  const selectTab = (nextTab) => { setParams({ tab: nextTab }); setMobileNav(false); };
  return <div className={styles.shell}>
    <aside className={`${styles.sidebar} ${mobileNav ? styles.open : ''}`}>
      <div className={styles.brand}><span>WEIRO</span><small>CONTROL ROOM</small><button className={styles.closeNav} onClick={() => setMobileNav(false)} aria-label="Close navigation"><X size={18} /></button></div>
      <nav aria-label="Admin navigation">{tabs.map(([key, label, Icon]) => <button aria-current={tab === key ? 'page' : undefined} className={tab === key ? styles.activeNav : ''} onClick={() => selectTab(key)} key={key}><Icon size={17} />{label}</button>)}</nav>
      <div className={styles.sidebarBottom}><Link to="/account?tab=profile">Profile and password</Link><Link to="/">View storefront</Link><button onClick={signOut}><LogOut size={16} />Sign out</button></div>
    </aside>
    {mobileNav && <button className={styles.scrim} onClick={() => setMobileNav(false)} aria-label="Close navigation" />}
    <main className={styles.main}>
      <header className={styles.topbar}><button className={styles.menu} onClick={() => setMobileNav(true)} aria-label="Open navigation"><Menu size={20} /></button><div><p className={styles.kicker}>WEIRO / ADMINISTRATION</p><h1>{tabs.find(([key]) => key === tab)?.[1]}</h1></div><div className={styles.adminUser}><span>{user.firstName?.[0]}{user.lastName?.[0]}</span><div><strong>{user.firstName} {user.lastName}</strong><small>Administrator</small></div></div></header>
      <section className={styles.content} key={params.toString()}>
        <Suspense fallback={<p role="status">Loading section…</p>}>
        {tab === 'overview' && <>
          <label className={styles.reportRange}>Revenue by order date <select value={range} onChange={event => setRange(event.target.value)}>
            <option value="all">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
          </select></label>
          <AdminResource load={adminApi.getOverview} range={range}>{data => <Overview data={data} />}</AdminResource>
        </>}
        {tab === 'products' && <AdminResource load={adminApi.getTaxonomy}>{taxonomy =>
          <AdminList load={adminApi.getProducts} label="products" filterLabel="Publication" filterOptions={['Published', 'Archived']}>{(data, onRefresh, total) =>
            <Products data={data} total={total} categories={taxonomy.categories} collections={taxonomy.collections} onRefresh={onRefresh} />}
          </AdminList>}
        </AdminResource>}
        {tab === 'orders' && <AdminList load={adminApi.getOrders} label="orders" extra={params.has('attention') ? { attention: 'payment' } : undefined} initialSearch={params.get('search') || ''} filterLabel="Order status" filterOptions={orderStatuses}>{(data, onRefresh, total) =>
          <Orders data={data} total={total} onRefresh={onRefresh} />}
        </AdminList>}
        {tab === 'returns' && <Returns />}
        {tab === 'inventory' && <AdminList load={adminApi.getInventory} label="inventory" filterLabel="Availability" filterOptions={['Low stock']} initialStatus={params.get('status') || ''} initialSearch={params.get('search') || ''}>{(data, onRefresh) =>
          <Inventory data={data} onRefresh={onRefresh} />}
        </AdminList>}
        {tab === 'customers' && <AdminList load={adminApi.getCustomers} label="customers">{(data, _, total) =>
          <Customers data={data} total={total} />}
        </AdminList>}
        {tab === 'marketing' && <Marketing />}
        {tab === 'reviews' && <AdminList label="reviews" filterLabel="Publication" filterOptions={['Pending','Published']} load={adminApi.getReviews}>{(items, refresh) =>
          <Panel title="Review moderation"><Table headers={['Product', 'Rating', 'Review', 'Submitted', 'Publication']} rows={items.map(row =>
            [row.product.name, row.rating, [row.title, row.body].filter(Boolean).join(' — '), new Date(row.createdAt).toLocaleDateString(), <ReviewPublication key={row.id} row={row} refresh={refresh} />])} /></Panel>}
        </AdminList>}
        {tab === 'audit' && <AdminList load={adminApi.getAudit} label="audit history" filterLabel="Entity type" filterOptions={auditEntities}>{(data, _, total) =>
          <AuditHistory data={data} total={total} />}
        </AdminList>}
        </Suspense>
      </section>
    </main>
  </div>;
}

function Notifications() {
  const [revision, setRevision] = useState(0);
  return <Panel title="Notifications"><button onClick={() => setRevision(n => n + 1)}>Refresh notifications</button>
    <AdminResource load={adminApi.getNotifications} revision={revision}>{data => {
      const entries = [['orders','New orders','orders'],['returns','Return requests','returns'],['reviews','New reviews','reviews'],
        ['failedPayments','Payment alerts','orders&attention=payment'],['lowStock','Low-stock updates','inventory&status=Low+stock']];
      return <><ul>{entries.map(([key, title, tab]) => <li key={key}><Link to={'/admin?tab=' + tab}>{title}</Link> · {data[key] ?? 0} unread</li>)}</ul>
        {entries.some(([key]) => data[key] > 0) && <ConfirmAction label="Mark all as read" subject="Notifications"
          message="Acknowledge the updates in this summary." action={() => adminApi.readNotifications(data.snapshot)} onComplete={() => setRevision(n => n + 1)} />}</>;
    }}</AdminResource></Panel>;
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
    <DownloadPage name="sales-and-refunds" data={metrics} />
    <div className={styles.twoCol}>
      <Panel title="Recent orders"><Table headers={['Order','Status','Total']} rows={(data.recentOrders || []).map(row => [
        <Link key={row.id} to={'/admin?' + new URLSearchParams({ tab: 'orders', search: row.orderNumber })}>{row.orderNumber}</Link>, row.status, formatPaise(row.totalCents)])} /></Panel>
      <Panel title="Recent admin activity"><Table headers={['Time','Administrator','Action']} rows={(data.recentActivity || []).map(row =>
        [new Date(row.createdAt).toLocaleString(), row.admin?.email || 'Database operation', row.action])} /></Panel>
      <Panel title="Orders in selected period"><Table headers={['Status','Orders']} rows={(data.byStatus || []).map(row => [row.status,row._count])} /></Panel>
      <Notifications />
    </div>
    {metrics.unreconciledRefunds > 0 && <p role="status">{metrics.unreconciledRefunds} historical payments are excluded from net revenue until their refunds are reconciled.</p>}
    {data.paymentExceptions?.length > 0 && <Panel title="Payments needing review">
      <div className={styles.editorList}>{data.paymentExceptions.map(item => {
        const orderNumber = item.payment.order.orderNumber;
        return <div key={item.id}><Link to={'/admin?' + new URLSearchParams({ tab: 'orders', search: orderNumber })}>{orderNumber}</Link> · {item.reviewReason}</div>;
      })}</div>
    </Panel>}
    <div className={styles.twoCol}>
      <Panel title="Recent payments"><Table headers={['Order', 'Customer', 'Status', 'Amount']} rows={(data.recentTransactions || []).map((item) => [<Link key={item.id} to={'/admin?' + new URLSearchParams({ tab: 'orders', search: item.order?.orderNumber || '' })}>{item.order?.orderNumber}</Link>, item.order?.user?.email, item.status, formatPaise(item.amountCents)])} /></Panel>
      <Panel title="Low stock alerts"><Table headers={['Product', 'Variant', 'Available']} rows={(data.lowStock || []).map((item) => [<Link key={item.id} to={'/admin?' + new URLSearchParams({ tab: 'inventory', search: item.product.name })}>{item.product.name}</Link>, item.variant.name, item.available])} /></Panel>
    </div>
  </>;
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
      entry.admin?.email || 'Database operation',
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
