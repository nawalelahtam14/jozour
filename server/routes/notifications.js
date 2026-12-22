import { Router } from 'express';
import { all, get, run } from '../db.js';
import { auth } from '../auth.js';
import { bad, now } from '../utils.js';

const router = Router();
router.use(auth());

router.get('/', (req, res) => {
  const items = all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 60', [req.user.id]);
  const unread = get('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND is_read = 0', [req.user.id])?.c ?? 0;
  res.json({ items, unread });
});

router.post('/:id/read', (req, res) => {
  const n = get('SELECT * FROM notifications WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  if (!n) return bad(res, 404, 'الإشعار غير موجود');
  run('UPDATE notifications SET is_read = 1 WHERE id = ?', [n.id]);
  res.json({ ok: true });
});

router.post('/read-all', (req, res) => {
  run('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.user.id]);
  res.json({ ok: true });
});

export default router;
