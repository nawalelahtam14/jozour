import { Router } from 'express';
import { all, get, run, tx } from '../db.js';
import { auth } from '../auth.js';
import { bad, notify, now, round2, setting, toNum } from '../utils.js';
import { completeSubOrder } from '../orderService.js';

const router = Router();
router.use(auth(['delivery']));

function agentOf(req) {
  return get('SELECT * FROM delivery_agents WHERE user_id = ?', [req.user.id]);
}

function taskView(so) {
  return {
    ...so,
    is_cold_chain: !!so.is_cold_chain,
    items: all('SELECT * FROM order_items WHERE sub_order_id = ? ORDER BY id', [so.id]),
  };
}

router.get('/me', (req, res) => {
  const agent = agentOf(req);
  if (!agent) return bad(res, 404, 'لا يوجد ملف مندوب توصيل');
  const completed = get("SELECT COUNT(*) AS c FROM sub_orders WHERE delivery_agent_id = ? AND status = 'delivered'", [agent.id])?.c || 0;
  const active = get("SELECT COUNT(*) AS c FROM sub_orders WHERE delivery_agent_id = ? AND status IN ('accepted','preparing','ready','out_for_delivery')", [agent.id])?.c || 0;
  const pending = get("SELECT COUNT(*) AS c FROM sub_orders WHERE delivery_agent_id = ? AND status = 'pending_merchant'", [agent.id])?.c || 0;
  const fee = Number(setting('agent_fee_per_order', 15));
  res.json({ agent, stats: { completed, active, pending, fee_per_order: fee, total_earnings: round2(completed * fee) } });
});

router.get('/tasks', (req, res) => {
  const agent = agentOf(req);
  if (!agent) return bad(res, 404, 'لا يوجد ملف مندوب توصيل');
  const filter = req.query.filter ? String(req.query.filter) : 'active';
  let where = 'so.delivery_agent_id = ?';
  if (filter === 'active') where += " AND so.status IN ('accepted','preparing','ready','out_for_delivery')";
  else if (filter === 'history') where += " AND so.status = 'delivered'";
  const rows = all(
    `SELECT so.*, o.code AS order_code, o.customer_name, o.phone AS customer_phone, o.governorate, o.city, o.area, o.details, o.notes,
            o.payment_method, o.total AS order_total, o.payment_status, s.name AS store_name, s.address AS store_address, COALESCE(m.contact_phone, m.whatsapp) AS store_phone,
            d.id AS delivery_id, d.status AS delivery_status, d.accepted_at AS delivery_accepted_at, d.note AS delivery_note, z.eta_hours, z.supports_cold_chain
     FROM sub_orders so JOIN orders o ON o.id = so.order_id JOIN stores s ON s.id = so.store_id JOIN merchants m ON m.id = s.merchant_id
     LEFT JOIN deliveries d ON d.sub_order_id = so.id LEFT JOIN delivery_zones z ON z.id = so.zone_id
     WHERE ${where} ORDER BY so.id DESC LIMIT 100`,
    [agent.id]
  );
  res.json({ items: rows.map(taskView) });
});

router.get('/tasks/:id', (req, res) => {
  const agent = agentOf(req);
  const so = get(
    `SELECT so.*, o.code AS order_code, o.customer_name, o.phone AS customer_phone, o.governorate, o.city, o.area, o.details, o.notes,
            o.payment_method, o.total AS order_total, o.payment_status, s.name AS store_name, s.address AS store_address, COALESCE(m.contact_phone, m.whatsapp) AS store_phone,
            d.id AS delivery_id, d.status AS delivery_status, z.eta_hours
     FROM sub_orders so JOIN orders o ON o.id = so.order_id JOIN stores s ON s.id = so.store_id JOIN merchants m ON m.id = s.merchant_id
     LEFT JOIN deliveries d ON d.sub_order_id = so.id LEFT JOIN delivery_zones z ON z.id = so.zone_id
     WHERE so.id = ? AND so.delivery_agent_id = ?`,
    [toNum(req.params.id), agent.id]
  );
  if (!so) return bad(res, 404, 'المهمة غير موجودة أو غير مسندة إليك');
  res.json({ item: taskView(so) });
});

router.post('/tasks/:id/accept', (req, res) => {
  const agent = agentOf(req);
  const so = get('SELECT * FROM sub_orders WHERE id = ? AND delivery_agent_id = ?', [toNum(req.params.id), agent.id]);
  if (!so) return bad(res, 404, 'المهمة غير موجودة أو غير مسندة إليك');
  if (['delivered', 'cancelled', 'rejected'].includes(so.status)) return bad(res, 400, 'المهمة منتهية بالفعل');
  const d = get('SELECT * FROM deliveries WHERE sub_order_id = ?', [so.id]);
  if (d) run("UPDATE deliveries SET accepted_at = ?, status = CASE WHEN status = 'assigned' THEN 'accepted' ELSE status END WHERE id = ?", [now(), d.id]);
  else run("INSERT INTO deliveries(sub_order_id,agent_id,status,accepted_at) VALUES(?,?,'accepted',?)", [so.id, agent.id, now()]);
  notify(get('SELECT user_id FROM orders WHERE id = ?', [so.order_id])?.user_id, 'المندوب في الطريق إليك قريبًا', `تم إسناد طلبك للمندوب ${agent.name}.`, 'delivery', `/orders/${so.order_id}`);
  res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]) });
});

router.post('/tasks/:id/pickup', (req, res) => {
  const agent = agentOf(req);
  const so = get('SELECT * FROM sub_orders WHERE id = ? AND delivery_agent_id = ?', [toNum(req.params.id), agent.id]);
  if (!so) return bad(res, 404, 'المهمة غير موجودة أو غير مسندة إليك');
  if (!['accepted', 'preparing', 'ready'].includes(so.status)) return bad(res, 400, 'لا يمكن بدء التوصيل في حالة المهمة الحالية');
  const ts = now();
  tx(() => {
    run("UPDATE sub_orders SET status = 'out_for_delivery', ready_at = COALESCE(ready_at, ?), picked_at = ? WHERE id = ?", [ts, ts, so.id]);
    const d = get('SELECT * FROM deliveries WHERE sub_order_id = ?', [so.id]);
    if (d) run("UPDATE deliveries SET agent_id = ?, status = 'picked_up', accepted_at = COALESCE(accepted_at, ?), picked_up_at = ? WHERE id = ?", [agent.id, ts, ts, d.id]);
    else run("INSERT INTO deliveries(sub_order_id,agent_id,status,accepted_at,picked_up_at) VALUES(?,?,'picked_up',?,?)", [so.id, agent.id, ts, ts]);
    run("UPDATE orders SET status = 'out_for_delivery', updated_at = ? WHERE id = ? AND status IN ('pending_merchant','accepted','preparing','ready')", [ts, so.order_id]);
  });
  notify(get('SELECT user_id FROM orders WHERE id = ?', [so.order_id])?.user_id, 'طلبك خرج للتوصيل 🚚', `المندوب ${agent.name} في طريقه إليك${so.is_cold_chain ? ' مع سلسلة التبريد' : ''}.`, 'delivery', `/orders/${so.order_id}`);
  res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]) });
});

router.post('/tasks/:id/deliver', (req, res) => {
  const agent = agentOf(req);
  const so = get('SELECT * FROM sub_orders WHERE id = ? AND delivery_agent_id = ?', [toNum(req.params.id), agent.id]);
  if (!so) return bad(res, 404, 'المهمة غير موجودة أو غير مسندة إليك');
  if (so.status !== 'out_for_delivery') return bad(res, 400, 'يجب بدء التوصيل أولًا قبل تأكيد التسليم');
  const ts = now();
  const out = tx(() => {
    const result = completeSubOrder(so.id);
    const d = get('SELECT * FROM deliveries WHERE sub_order_id = ?', [so.id]);
    if (d) run("UPDATE deliveries SET status = 'delivered', delivered_at = ?, note = ? WHERE id = ?", [ts, req.body?.note || d.note, d.id]);
    else run("INSERT INTO deliveries(sub_order_id,agent_id,status,picked_up_at,delivered_at) VALUES(?,?,'delivered',?,?)", [so.id, agent.id, ts, ts]);
    return result;
  });
  if (out.error) return bad(res, 400, out.error);
  res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]), message: 'تم تأكيد التسليم واحتساب العمولة' });
});

router.post('/tasks/:id/fail', (req, res) => {
  const agent = agentOf(req);
  const so = get('SELECT * FROM sub_orders WHERE id = ? AND delivery_agent_id = ?', [toNum(req.params.id), agent.id]);
  if (!so) return bad(res, 404, 'المهمة غير موجودة أو غير مسندة إليك');
  if (so.status !== 'out_for_delivery') return bad(res, 400, 'يمكن تسجيل تعذر التسليم بعد بدء التوصيل فقط');
  const note = String(req.body?.note || 'تعذر التسليم — العميل غير متواجد').slice(0, 300);
  const ts = now();
  run("UPDATE sub_orders SET status = 'ready', picked_at = NULL WHERE id = ?", [so.id]);
  const d = get('SELECT * FROM deliveries WHERE sub_order_id = ?', [so.id]);
  if (d) run("UPDATE deliveries SET status = 'failed', note = ? WHERE id = ?", [note, d.id]);
  run("UPDATE orders SET updated_at = ? WHERE id = ?", [ts, so.order_id]);
  for (const admin of all("SELECT id FROM users WHERE role = 'admin' AND is_active = 1")) {
    notify(admin.id, 'تعذر تسليم طلب', `المندوب ${agent.name} سجّل تعذر تسليم الطلب الفرعي #${so.id}: ${note}`, 'delivery', '/admin/orders');
  }
  notify(get('SELECT user_id FROM orders WHERE id = ?', [so.order_id])?.user_id, 'تعذر توصيل طلبك', `المندوب لم يتمكن من التسليم: ${note}. سيتواصل معك الدعم الفني.`, 'order', `/orders/${so.order_id}`);
  res.json({ item: get('SELECT * FROM sub_orders WHERE id = ?', [so.id]), message: 'تم تسجيل تعذر التسليم وإبلاغ الإدارة' });
});

router.get('/earnings', (req, res) => {
  const agent = agentOf(req);
  const fee = Number(setting('agent_fee_per_order', 15));
  const items = all(
    `SELECT so.id AS sub_order_id, so.delivered_at, so.delivered_at AS day, so.area, s.name AS store_name, d.delivered_at AS delivery_delivered_at
     FROM sub_orders so JOIN stores s ON s.id = so.store_id JOIN merchants m ON m.id = s.merchant_id LEFT JOIN deliveries d ON d.sub_order_id = so.id
     WHERE so.delivery_agent_id = ? AND so.status = 'delivered' ORDER BY so.delivered_at DESC LIMIT 100`,
    [agent.id]
  );
  res.json({
    fee_per_order: fee,
    total_earnings: round2(items.length * fee),
    completed: items.length,
    items: items.map((i) => ({ ...i, fee })),
  });
});

export default router;
