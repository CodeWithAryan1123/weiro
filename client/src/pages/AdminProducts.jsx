import PhotoUpload from '../components/PhotoUpload';
import { useState } from 'react';
import * as adminApi from '../services/adminApi';
import { formatCurrency } from '../utils/currency';
import styles from './Admin.module.css';
import { ConfirmAction, Panel, Table } from './AdminShared';

const emptyProductForm = { name: '', slug: '', description: '', material: '925 Sterling Silver', silverPurity: '925 Sterling Silver', weightGrams: '', style: 'Minimal', categoryId: '', price: '', compareAtPrice: '', fitNotes: '', imageUrls: '', collectionIds: [], variants: [], isFeatured: false, isNewArrival: false, isActive: true };

export function Products({ data, total, categories, collections, onRefresh }) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [originalImages, setOriginalImages] = useState([]);
  const [editingVariants, setEditingVariants] = useState([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(emptyProductForm);
  const [formError, setFormError] = useState('');

  const startEdit = (product) => {
    setEditingId(product.id);
    setOriginalImages(product.images || []);
    setEditingVariants(product.variants || []);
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
      silverPurity: product.silverPurity || '925 Sterling Silver',
      weightGrams: product.weightGrams ?? '',
      collectionIds: (product.collections || []).map(link => link.collectionId),
      fitNotes: product.fitNotes || '',
      imageUrls: (product.images || []).map(image => image.url).join('\n'),
      isFeatured: Boolean(product.isFeatured),
      isNewArrival: Boolean(product.isNewArrival),
      isActive: product.isActive !== false,
    });
  };

  const resetForm = () => {
    setAdding(false);
    setEditingId(null);
    setOriginalImages([]);
    setEditingVariants([]);
    setForm(emptyProductForm);
    setFormError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError('');
    setSaving(true);
    try {
      const { imageUrls, ...fields } = form;
      const urls = imageUrls.split('\n').map(url => url.trim()).filter(Boolean);
      if (!editingId || urls.join('\n') !== originalImages.map(image => image.url).join('\n')) {
        fields.images = urls.map(url => originalImages.find(image => image.url === url) || { url });
      }
      if (editingId) await adminApi.updateProduct(editingId, fields);
      else await adminApi.createProduct(fields);
      resetForm();
      onRefresh();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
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
        {[['name', 'Product name'], ['slug', 'Slug'], ['description', 'Description'], ['material', 'Material'], ['silverPurity', 'Silver purity'], ['weightGrams', 'Weight (grams)'], ['style', 'Style'], ['price', 'Price in INR'], ['compareAtPrice', 'Compare-at price (optional)']].map(([key, label]) => (
          <label key={key}>{label}<input required={['name', 'slug', 'description', 'material', 'style', 'price'].includes(key)} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>
        ))}
        <label>Category
          <select required value={form.categoryId} onChange={(event) => setForm({ ...form, categoryId: event.target.value })}>
            <option value="">Select category</option>
            {categories.map((cat) => <option key={cat.id} value={cat.id}>{cat.name}</option>)}
          </select>
        </label>
        <fieldset><legend>Collections</legend>{collections?.map(row => <label key={row.id}><input type="checkbox"
          checked={form.collectionIds.includes(row.id)} onChange={e => setForm({ ...form, collectionIds: e.target.checked ?
            [...form.collectionIds, row.id] : form.collectionIds.filter(id => id !== row.id) })} />{row.name}</label>)}</fieldset>
        <PhotoUpload onSave={url => setForm(current => ({ ...current, imageUrls: [current.imageUrls, url].filter(Boolean).join('\n') }))} />
        <label>Product photo URLs (one per line, first photo is the cover)
          <textarea rows="3" value={form.imageUrls} onChange={event => setForm({ ...form, imageUrls: event.target.value })} />
        </label>
        <label>Measurements and fit (optional)
          <textarea rows="3" maxLength={600} placeholder="Enter verified dimensions and units" value={form.fitNotes}
            onChange={event => setForm({ ...form, fitNotes: event.target.value })} />
        </label>
        {!editingId &&
          <label>Variants (SKU|name|size|quantity per line)<textarea rows="3" onChange={(event) => setForm({ ...form, variants: event.target.value.split('\n').filter(Boolean).map((line) => { const [sku, name, size, quantity] = line.split('|'); return { sku, name, size, quantity }; }) })} /></label>
        }
      </div>
      <div className={styles.checkboxRow}>
        <label><input type="checkbox" checked={form.isFeatured} onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })} /> Featured</label>
        <label><input type="checkbox" checked={form.isNewArrival} onChange={(e) => setForm({ ...form, isNewArrival: e.target.checked })} /> New arrival</label>
        <label><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Published</label>
      </div>
      <div style={{ display: 'flex', gap: '10px' }}>
        <button className={styles.primary} disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create product'}</button>
        <button type="button" className={styles.textButton} onClick={resetForm}>Cancel</button>
      </div>
    </form>}
    {editingId && <VariantCreate productId={editingId} saved={row => setEditingVariants(rows => [...rows, row])} />}
    {editingId && editingVariants.length > 0 && <Panel title="Product variants">
      <div className={styles.editorList}>{editingVariants.map(variant => <VariantEditor key={variant.id} productId={editingId} variant={variant} />)}</div>
    </Panel>}
    <Panel title={`${total} products`}>
      <Table
        headers={['Product', 'Category', 'Price', 'Available', 'State', 'Actions']}
        rows={data.map((product) => [
          product.name,
          product.category?.name,
          formatCurrency(product.priceCents / 100),
          product.variants.filter(item => item.isActive !== false).reduce((sum, item) => sum + (item.inventory ? item.inventory.quantity - item.inventory.reserved : 0), 0),
          product.isActive ? 'Published' : 'Archived',
          <span key={product.id} style={{ display: 'inline-flex', gap: '12px' }}>
            <button className={styles.textButton} onClick={() => startEdit(product)}>Edit</button>
            {product.isActive && <ConfirmAction label="Archive product" subject={product.name} message="This removes the piece from the storefront and prevents new purchases." action={() => adminApi.archiveProduct(product.id)} onComplete={onRefresh} />}
          </span>,
        ])}
      />
    </Panel>
  </>;
}

function VariantCreate({ productId, saved }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return <form className={styles.editor} onSubmit={async e => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try { const row = await adminApi.addVariant(productId, Object.fromEntries(new FormData(form))); saved(row); form.reset(); setMessage('Variant added.'); }
    catch (err) { setMessage(err.message); } finally { setBusy(false); }
  }}><h3>Add a variant</h3>{[['sku','SKU'],['name','Variant name'],['size','Size'],['quantity','Opening stock'],['price','Price override (INR)']].map(([key,label]) =>
    <label key={key}>{label}<input name={key} required={['sku','name'].includes(key)} /></label>)}
    <button disabled={busy}>Add variant</button><span role="status">{message}</span></form>;
}

function VariantEditor({ productId, variant }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const submit = async event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setNotice(null);
    try {
      await adminApi.updateVariant(productId, variant.id, data);
      setNotice({ text: 'Variant saved.' });
    } catch (error) { setNotice({ error: true, text: error.message }); }
    finally { setBusy(false); }
  };
  return <form className={styles.editor} onSubmit={submit}>
    <label>SKU<input name="sku" required defaultValue={variant.sku} /></label>
    <label>Name<input name="name" required defaultValue={variant.name} /></label>
    <label>Size<input name="size" defaultValue={variant.size || ''} /></label>
    <label>Price override (INR)<input name="price" type="number" min=".01" step=".01" defaultValue={variant.priceCents == null ? '' : variant.priceCents / 100} /></label>
    <button className={styles.primary} disabled={busy}>{busy ? 'Saving…' : 'Save variant'}</button>
    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
  </form>;
}
