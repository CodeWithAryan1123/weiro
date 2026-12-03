import PhotoUpload from '../components/PhotoUpload';
import { useState } from 'react';
import * as adminApi from '../services/adminApi';
import styles from './Admin.module.css';
import { formatPaise } from '../utils/adminCurrency';
import { AdminResource, AdminList, ConfirmAction, Panel, Table } from './AdminShared';

function Coupons() {
  const [editing, setEditing] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = () => setRevision(value => value + 1);
  return <Panel title="Coupons">
    <div className={styles.editorList}>
      {editing ? <CouponEditor key={editing.id} coupon={editing} finish={() => { setEditing(null); refresh(); }} cancel={() => setEditing(null)} />
        : <CouponEditor finish={refresh} />}
    </div>
    <AdminList load={adminApi.getCoupons} label="coupons" revision={revision}>{items =>
      <Table headers={['Code', 'Discount', 'Uses', 'State', 'Actions']} rows={items.map(coupon => [
        coupon.code, coupon.discountType === 'PERCENTAGE' ? coupon.discountValue + '%' : formatPaise(coupon.discountValue),
        coupon.uses + '/' + (coupon.maxUses ?? '∞'),
        !coupon.isActive ? 'Inactive' : coupon.expiresAt && Date.parse(coupon.expiresAt) <= Date.now() ? 'Expired' : 'Active',
        <div className={styles.actionRow} key={coupon.id}>
          <button className={styles.textButton} onClick={() => setEditing(coupon)}>Edit coupon</button>
          <ConfirmAction label={coupon.isActive ? 'Deactivate coupon' : 'Activate coupon'} subject={coupon.code}
            message={coupon.isActive ? 'Stops new uses of this code.' : 'Allows new uses while the code is within its limits.'}
            action={() => adminApi.updateCoupon(coupon.id, { isActive: !coupon.isActive })} onComplete={refresh} />
        </div>,
      ])} />}
    </AdminList>
  </Panel>;
}

function CouponEditor({ coupon, finish, cancel }) {
  const [kind, setKind] = useState(coupon?.discountType || 'PERCENTAGE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expiry = coupon?.expiresAt ? new Date(coupon.expiresAt) : null;
  const localExpiry = expiry && new Date(expiry.getTime() - expiry.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const submit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const { code, amount, minimum, maxUses, expiresAt } = Object.fromEntries(new FormData(form));
    const data = { code, discountType: kind, discountValue: kind === 'FIXED' ? Math.round(Number(amount) * 100) : Number(amount),
      minimumCents: Math.round(Number(minimum) * 100), maxUses, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null };
    setError('');
    setBusy(true);
    try {
      if (coupon) await adminApi.updateCoupon(coupon.id, data);
      else { await adminApi.createCoupon(data); form.reset(); setKind('PERCENTAGE'); }
      finish();
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  };
  return <form className={styles.editor} onSubmit={submit}>
    <h3>{coupon ? 'Edit ' + coupon.code : 'Create coupon'}</h3>
    {!coupon && <label>Code<input name="code" required /></label>}
    <label>Discount type<select value={kind} onChange={event => setKind(event.target.value)}><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed amount</option></select></label>
    <label>{kind === 'FIXED' ? 'Discount (INR)' : 'Discount (%)'}
      <input key={kind} type="number" name="amount" min={kind === 'FIXED' ? '.01' : 1} step={kind === 'FIXED' ? '.01' : 1}
        max={kind === 'PERCENTAGE' ? 100 : undefined} required defaultValue={coupon?.discountType === kind ? coupon.discountValue / (kind === 'FIXED' ? 100 : 1) : ''} />
    </label>
    <label>Minimum spend (INR)<input type="number" name="minimum" min="0" step=".01" defaultValue={(coupon?.minimumCents ?? 0) / 100} /></label>
    <label>Maximum uses<input type="number" name="maxUses" min="1" defaultValue={coupon?.maxUses ?? ''} /></label>
    <label>Expires (local time)<input type="datetime-local" name="expiresAt" defaultValue={localExpiry || ''} /></label>
    <div className={styles.actionRow}><button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : coupon ? 'Save coupon' : 'Create coupon'}</button>
      {cancel && <button type="button" className={styles.textButton} disabled={busy} onClick={cancel}>Cancel</button>}
    </div>
    {error && <p role="alert" className={styles.inlineError}>{error}</p>}
  </form>;
}

export function Marketing() {
  return <div className={styles.marketingGrid}>
    <Coupons />
    <Banners />
    <Panel title="Newsletter subscribers"><AdminList load={adminApi.getNewsletter} label="newsletter">{items =>
      <Table headers={['Email', 'Status', 'Joined']} rows={items.map(item =>
        [item.email, item.isConfirmed ? 'Confirmed' : 'Pending', new Date(item.createdAt).toLocaleDateString()])} />}
    </AdminList></Panel>
    <Taxonomy />
  </div>;
}

function Banners() {
  const [selected, setSelected] = useState(null);
  const [revision, setRevision] = useState(0);
  return <Panel title="Homepage banners">
    <BannerEditor key={selected?.id || 'new'} banner={selected} close={() => setSelected(null)}
      onSave={() => setRevision(value => value + 1)} />
    <AdminList load={adminApi.getBanners} label="banners" revision={revision}>{(items, refresh) =>
      <Table headers={['Title', 'Priority', 'State', 'Actions']} rows={items.map(item => [
        item.title, item.sortOrder, item.isActive ? 'Published' : 'Archived',
        <div key={item.id} className={styles.actionRow}>
          <button type="button" onClick={() => setSelected(item)}>Edit banner</button>
          {item.isActive && <ConfirmAction label="Archive banner" subject={item.title}
            message="Remove this banner from homepage rotation." action={() => adminApi.archiveBanner(item.id)}
            onComplete={() => { setSelected(null); refresh(); }} />}
        </div>,
      ])} />}
    </AdminList>
  </Panel>;
}

function BannerEditor({ banner, close, onSave }) {
  const [imageUrl, setImageUrl] = useState(banner?.imageUrl || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const data = { ...Object.fromEntries(fields), isActive: fields.has('published') };
    delete data.published;
    setBusy(true);
    setError('');
    try {
      if (banner) await adminApi.updateBanner(banner.id, data);
      else await adminApi.createBanner(data);
      form.reset();
      setImageUrl('');
      close();
      onSave();
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <form className={styles.editor} onSubmit={submit}>
    <h3>{banner ? 'Edit banner' : 'Create banner'}</h3>
    <label>Title<input name="title" required defaultValue={banner?.title || ''} /></label>
    <label>Subtitle<input name="subtitle" defaultValue={banner?.subtitle || ''} /></label>
    <label>Storefront link<input name="href" placeholder="/shop" defaultValue={banner?.href || ''} /></label>
    <label>Priority (lowest displays first)<input name="sortOrder" type="number" required defaultValue={banner?.sortOrder ?? 0} /></label>
    <PhotoUpload onSave={setImageUrl} />
    <label>Image URL<input name="imageUrl" required value={imageUrl} onChange={event => setImageUrl(event.target.value)} /></label>
    <label className={styles.checkField}><input name="published" type="checkbox" defaultChecked={banner?.isActive ?? false} />Published</label>
    <div className={styles.actionRow}>
      <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save banner'}</button>
      {banner && <button type="button" disabled={busy} onClick={close}>Cancel</button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function Taxonomy() {
  const [selected, setSelected] = useState(null);
  const [revision, setRevision] = useState(0);
  return <Panel title="Catalogue taxonomy">
    <div className={styles.actionRow}>
      <button onClick={() => setSelected({ type: 'category' })}>Add category</button>
      <button onClick={() => setSelected({ type: 'collection' })}>Add collection</button>
    </div>
    {selected && <TaxonomyEditor key={selected.id || selected.type} row={selected} close={() => setSelected(null)}
      refresh={() => setRevision(value => value + 1)} />}
    <AdminResource load={adminApi.getTaxonomy} revision={revision}>{data =>
      <Table headers={['Type', 'Name', 'Products', 'Published products', 'Actions']} rows={['category', 'collection'].flatMap(type =>
        data[type === 'category' ? 'categories' : 'collections'].map(row => [
          type, row.name, row._count.products, row.publishedProducts,
          <button key={row.id} onClick={() => setSelected({ ...row, type })}>Edit</button>,
        ]))} />}
    </AdminResource>
  </Panel>;
}

function TaxonomyEditor({ row, close, refresh }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await adminApi.saveTaxonomy(row.type, row.id, Object.fromEntries(new FormData(event.currentTarget)));
      close();
      refresh();
    } catch (error) { setError(error.message); }
    finally { setBusy(false); }
  }
  return <form className={styles.editor} onSubmit={submit}>
    <h3>{row.id ? 'Edit ' : 'Add '}{row.type}</h3>
    <label>Name<input name="name" defaultValue={row.name} required /></label>
    <label>Slug<input name="slug" defaultValue={row.slug} required /></label>
    <label>Description<input name="description" defaultValue={row.description || ''} /></label>
    <div className={styles.actionRow}>
      <button className={styles.primary} disabled={busy}>Save {row.type}</button>
      <button type="button" disabled={busy} onClick={close}>Cancel</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </form>;
}
