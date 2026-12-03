import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { badInput } from '../utils/input.js';
import { prisma } from '../utils/prisma.js';

export async function uploadImage(req, res, next) {
  try {
    const content = req.body;
    if (!Buffer.isBuffer(content) || content.length < 16 || content.readUInt16BE(0) !== 0xffd8 ||
        content[2] !== 0xff || content.readUInt16BE(content.length - 2) !== 0xffd9) throw badInput('Choose a valid JPEG photo');
    const id = createHash('sha256').update(content).digest('hex');
    await prisma.storeImage.upsert({ where: { id }, create: { id, content }, update: {}, select: { id: true } });
    res.status(201).json({ url: '/api/media/' + id });
  } catch (error) { next(error); }
}

export async function serveImage(req, res, next) {
  try {
    const { id } = req.params;
    if (!/^[0-9a-f]{64}$/.test(id)) return res.sendStatus(404);
    let content;
    let type = 'image/jpeg';
    if (req.query.width === '360') {
      try {
        content = await readFile(new URL('../../prisma/catalogue/thumbs/' + id + '.webp', import.meta.url));
        type = 'image/webp';
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
    }
    if (!content) {
      const row = await prisma.storeImage.findUnique({ where: { id }, select: { content: true } });
      if (!row) return res.sendStatus(404);
      content = row.content;
    }
    res.set({ 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=31536000, immutable',
      'Cross-Origin-Resource-Policy': 'cross-origin' }).type(type).send(Buffer.isBuffer(content) ? content : Buffer.from(content));
  } catch (error) { next(error); }
}
