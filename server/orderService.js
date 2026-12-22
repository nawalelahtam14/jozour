import { all, get, run } from './db.js';
import { notify, now, round2, setting } from './utils.js';

export function recalcOrderStatus(orderId) {
  const subs = all('SELECT status FROM sub_orders WHERE order_id = ?', [orderId]);
  if (!subs.length) return null;
  const statuses = subs.map((s) => s.status);
  const every = (st) => statuses.every((s) => s === st);
  const some = (st) => statuses.some((s) => s === st);
  let status;
  if (every('delivered')) status = 'delivered';
  else if (every('cancelled') || every('rejected')) status = 'cancelled';
  else if (some('out_for_delivery')) status = 'out_for_delivery';
  else if (some('ready')) status = 'ready';
  else if (some('preparing')) status = 'preparing';
  else if (some('accepted')) status = 'accepted';
  else if (some('pending_merchant')) status = 'pending_merchant';
  else if (some('delivered')) status = 'partially_delivered';
  else status = 'cancelled';
  run('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', [status, now(), orderId]);
  if (status === 'delivered') {
    run("UPDATE orders SET payment_status = 'paid' WHERE id = ?", [orderId]);
    run("UPDATE payments SET status = 'paid' WHERE order_id = ?", [orderId]);
  }
  return status;
}

export function restoreStock(items) {
  for (const item of items) {
    if (item.variant_id) {
      run('UPDATE product_variants SET stock = stock + ? WHERE id = ?', [item.qty, item.variant_id]);
    } else {
      run('UPDATE products SET stock = stock + ? WHERE id = ?', [item.qty, item.product_id]);
    }
  }
}

export function cancelSubOrder(subOrderId, reason = 'تم الإلغاء') {
  const sub = get('SELECT * FROM sub_orders WHERE id = ?', [subOrderId]);
  if (!sub) return null;
  if (['delivered', 'cancelled', 'rejected'].includes(sub.status)) return sub;
  const items = all('SELECT * FROM order_items WHERE sub_order_id = ?', [subOrderId]);
  restoreStock(items);
  run('UPDATE sub_orders SET status = ?, cancellation_reason = ?, cancellation_reason_pending = NULL, cancelled_at = ? WHERE id = ?', [
    'cancelled',
    reason,
    now(),
    subOrderId,
  ]);
  recalcOrderStatus(sub.order_id);
  return sub;
}

export function merchantCommissionRate(merchant, storeId) {
  if (merchant && merchant.commission_rate != null) return Number(merchant.commission_rate);
  const store = get('SELECT category_id FROM stores WHERE id = ?', [storeId]);
  const cat = store?.category_id ? get('SELECT commission_rate FROM categories WHERE id = ?', [store.category_id]) : null;
  if (cat) return Number(cat.commission_rate);
  return Number(setting('default_commission', 10));
}

/**
 * Marks a sub-order as delivered and books the platform commission + merchant ledger entry.
 * Commission is calculated only at delivery (never at order creation).
 */
export function completeSubOrder(subOrderId) {
  const sub = get('SELECT * FROM sub_orders WHERE id = ?', [subOrderId]);
  if (!sub) return { error: 'الطلب الفرعي غير موجود' };
  if (sub.status === 'delivered') return { sub };
  const items = all('SELECT * FROM order_items WHERE sub_order_id = ?', [subOrderId]);
  const merchant = get('SELECT * FROM merchants WHERE id = ?', [sub.merchant_id]);
  const rate = merchantCommissionRate(merchant, sub.store_id);
  const base = round2(sub.subtotal - sub.discount);
  const commission = round2((base * rate) / 100);
  const net = round2(base - commission);
  const ts = now();
  run(
    `UPDATE sub_orders SET status = 'delivered', delivered_at = ?, commission_rate = ?, commission_amount = ?, merchant_net = ? WHERE id = ?`,
    [ts, rate, commission, net, subOrderId]
  );
  run(
    `INSERT INTO commissions(sub_order_id, merchant_id, store_id, category_id, base_amount, rate, amount, status, created_at)
     VALUES(?,?,?,?,?,?,?,?,?)
     ON CONFLICT(sub_order_id) DO UPDATE SET base_amount = excluded.base_amount, rate = excluded.rate, amount = excluded.amount, status = 'settled'`,
    [subOrderId, sub.merchant_id, sub.store_id, merchant?.main_category_id ?? null, base, rate, commission, 'settled', ts]
  );
  run(
    `INSERT INTO transactions(merchant_id, type, amount, ref_type, ref_id, note, created_at) VALUES(?,?,?,?,?,?,?)`,
    [sub.merchant_id, 'sale', net, 'sub_order', subOrderId, `صافي مستحقات الطلب #${subOrderId}`, ts]
  );
  for (const item of items) {
    run('UPDATE products SET sales_count = sales_count + ? WHERE id = ?', [item.qty, item.product_id]);
  }
  const order = get('SELECT * FROM orders WHERE id = ?', [sub.order_id]);
  const status = recalcOrderStatus(sub.order_id);
  notify(order.user_id, 'تم تسليم طلبك ✅', `تم تسليم الطلب ${order.code}. نرجو أن تنال المنتجات إعجابك، ولا تنسَ تقييمها.`, 'order', `/orders/${order.id}`);
  if (merchant) {
    notify(merchant.user_id, 'تم تسليم طلب بنجاح', `الطلب الفرعي #${subOrderId} تم تسليمه. صافي المستحق ${net} ج.م (عمولة التطبيق ${commission} ج.م).`, 'finance', '/merchant/finance');
  }
  return { sub: { ...sub, status: 'delivered', commission_rate: rate, commission_amount: commission, merchant_net: net }, orderStatus: status };
}

export function agentFee() {
  return Number(setting('agent_fee_per_order', 15));
}

export function statusTimeline(order, subs) {
  const steps = [
    { key: 'pending_merchant', label: 'تم إنشاء الطلب — في انتظار موافقة التاجر' },
    { key: 'accepted', label: 'تم قبول الطلب من التاجر' },
    { key: 'preparing', label: 'جاري تجهيز الطلب' },
    { key: 'ready', label: 'جاهز للاستلام' },
    { key: 'out_for_delivery', label: 'خرج للتوصيل' },
    { key: 'delivered', label: 'تم التسليم' },
  ];
  return steps;
}
