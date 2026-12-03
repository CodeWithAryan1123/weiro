import { useState } from 'react';
import { uploadPhoto } from '../services/adminApi';

export default function PhotoUpload({ onSave }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function upload(event) {
    const input = event.currentTarget;
    const file = input.files[0];
    if (!file) return;
    setBusy(true);
    setMessage('');
    try {
      if (file.size > 3 * 1024 * 1024) throw new Error('Choose a JPEG up to 3 MB.');
      const { url } = await uploadPhoto(file);
      onSave(url);
      setMessage('Photo uploaded. Save the form to apply it.');
    } catch (error) {
      setMessage(error.message);
    } finally {
      input.value = '';
      setBusy(false);
    }
  }
  return <label>Upload a JPEG photo (up to 3 MB)
    <input type="file" accept="image/jpeg,.jpg,.jpeg" disabled={busy} onChange={upload} />
    <span role="status">{busy ? 'Uploading…' : message}</span>
  </label>;
}
