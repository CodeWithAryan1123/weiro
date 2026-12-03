// Offline delivery encoding. Run after building the client, with CHROME_BIN set.
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { withBrowser } from './browser-fixture.mjs';

const source = new URL('../../server/prisma/catalogue/', import.meta.url);
const output = new URL('thumbs/', source);
await mkdir(output, { recursive: true });
await withBrowser(() => {}, async ({ send }) => {
  for (const file of (await readdir(source)).filter(name => /^W\d+\.jpg$/.test(name))) {
    const bytes = await readFile(new URL(file, source));
    const id = createHash('sha256').update(bytes).digest('hex');
    const { result } = await send('Runtime.evaluate', {
      awaitPromise: true, returnByValue: true,
      expression: `(async () => {
        const img = new Image();
        img.src = 'data:image/jpeg;base64,${bytes.toString('base64')}';
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 360;
        canvas.height = Math.round(360 * img.height / img.width);
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/webp', 0.88);
      })()`,
    });
    if (!result.value?.startsWith('data:image/webp;base64,')) throw Error('Encoding failed for ' + file);
    await writeFile(new URL(id + '.webp', output), Buffer.from(result.value.split(',')[1], 'base64'));
  }
});
