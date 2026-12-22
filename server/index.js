import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { initDb } from './db.js';
import { initAuth } from './auth.js';
import { seedIfEmpty } from './seed.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import customerRoutes from './routes/customer.js';
import merchantRoutes from './routes/merchant.js';
import adminRoutes from './routes/admin.js';
import deliveryRoutes from './routes/delivery.js';
import notificationRoutes from './routes/notifications.js';
import uploadRoutes, { uploadDir } from './routes/upload.js';

await initDb();
initAuth();
await seedIfEmpty();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '6mb' }));

// Security headers (no external CDN / external fonts needed)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

// Simple in-memory brute-force guard for auth endpoints
const hits = new Map();
app.use('/api/auth', (req, res, next) => {
  if (req.method !== 'POST') return next();
  const key = `${req.ip}|${req.path}`;
  const win = 60_000;
  const t = Date.now();
  const rec = hits.get(key);
  if (!rec || t - rec.start > win) {
    hits.set(key, { start: t, n: 1 });
    return next();
  }
  rec.n += 1;
  if (rec.n > 40) return res.status(429).json({ error: 'محاولات كثيرة، حاول بعد دقيقة' });
  next();
});
setInterval(() => {
  const t = Date.now();
  for (const [k, v] of hits) if (t - v.start > 60_000) hits.delete(k);
}, 60_000).unref();

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'jozour', time: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api', catalogRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/merchant', merchantRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/upload', uploadRoutes);

app.use('/uploads', express.static(uploadDir(), { maxAge: '7d', fallthrough: false }));

const distDir = path.join(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
}

app.use('/api', (req, res) => res.status(404).json({ error: 'المسار غير موجود' }));

// SPA fallback (works with any method/path that is not /api)
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) return res.status(503).send('الواجهة غير مبنية بعد. شغّل npm run build.');
  res.sendFile(indexFile);
});

app.use((err, req, res, next) => {
  const code = err?.type === 'entity.too.large' ? 413 : err?.status || 500;
  if (code >= 500) console.error('[jozour] error', err?.message);
  res.status(code).json({ error: code === 413 ? 'حجم البيانات كبير جدًا' : code === 400 ? 'طلب غير صالح' : 'حدث خطأ في الخادم' });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, '0.0.0.0', () => console.log(`Jozour running on 0.0.0.0:${port}`));
