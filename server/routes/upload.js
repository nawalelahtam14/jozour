import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { auth } from '../auth.js';
import { bad } from '../utils.js';

const router = Router();

const MIME_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};
const MAX_BYTES = 3 * 1024 * 1024;

export function uploadDir() {
  const dir = process.env.UPLOAD_DIR || path.join(process.cwd(), 'data', 'uploads');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

router.post('/', auth(), (req, res) => {
  const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : null;
  if (!dataUrl) return bad(res, 400, 'لم يتم إرسال صورة');
  const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!m) return bad(res, 400, 'صيغة الصورة غير مدعومة');
  const mime = m[1].toLowerCase();
  const ext = MIME_EXT[mime];
  if (!ext) return bad(res, 400, 'يُسمح فقط بصور JPG أو PNG أو WEBP أو GIF');
  const buf = Buffer.from(m[2].replace(/\s+/g, ''), 'base64');
  if (!buf.length) return bad(res, 400, 'الصورة فارغة');
  if (buf.length > MAX_BYTES) return bad(res, 413, 'حجم الصورة أكبر من 3 ميجابايت');
  // Magic-byte signature check (do not trust the declared mime type)
  const head = buf.subarray(0, 12);
  const isJpg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng = head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47;
  const isGif = buf.subarray(0, 4).toString('ascii') === 'GIF8';
  const isWebp = buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  const real = isJpg ? 'jpg' : isPng ? 'png' : isGif ? 'gif' : isWebp ? 'webp' : null;
  if (!real) return bad(res, 400, 'محتوى الملف ليس صورة صحيحة');
  const name = `${crypto.randomBytes(12).toString('hex')}.${real}`;
  fs.writeFileSync(path.join(uploadDir(), name), buf);
  res.status(201).json({ url: `/uploads/${name}`, bytes: buf.length });
});

export default router;
