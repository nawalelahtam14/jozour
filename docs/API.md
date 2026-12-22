# توثيق واجهات REST — جذور Jozour

- **الأساس:** `https://<host>/api`
- **التنسيق:** JSON بالكامل (`Content-Type: application/json`)، النصوص العربية UTF-8.
- **المصادقة:** ترويسة `Authorization: Bearer <token>` (توكن HMAC موقّع من الخادم، صلاحية 30 يومًا).
- **الأخطاء:** `{ "error": "رسالة عربية" }` مع رمز HTTP المناسب (400 تحقق، 401 مصادقة، 403 صلاحية، 404 غير موجود، 409 تعارض).
- **الأدوار:** `customer` | `merchant` | `admin` | `delivery`. كل مسارات `/merchant/*` تتطلب تاجرًا **معتمدًا** (`status = approved`)، ما عدا `/merchant/me` و`/merchant/profile` و`/merchant/apply`.

## المصادقة — `/api/auth`
| الطريقة | المسار | الوصف |
|---|---|---|
| POST | `/register` | إنشاء حساب عميل: `{name, phone, email?, password, governorate?, city?, address?}` ← `{token, user}` |
| POST | `/merchant-register` | إنشاء حساب تاجر: `{name, phone, email?, password, store_name, main_category_id, description?, contact_phone?, address?, governorate?, city?, activity_proof?, logo_url?}` ← `{token, user}` (الحالة `pending`) |
| POST | `/login` | `{identifier | email | phone, password}` ← `{token, user}` |
| GET | `/me` | بيانات المستخدم الحالي |

## الكتالوج العام (بدون مصادقة)
| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/catalog/categories` | الأقسام الرئيسية مع تصنيفاتها الفرعية وعدد المنتجات |
| GET | `/catalog/home` | البانرات النشطة، الأقسام، الأكثر مبيعًا، الجديد، منتجات سينا، العروض، المتاجر المميزة، الأعلى تقييمًا، الإعلان |
| GET | `/catalog/products` | `q, category, subcategory, store, sort(newest|price_asc|price_desc|bestseller|rating|featured), discounted, featured, sina, min, max, limit, page` ← `{items,total,page,pages}` |
| GET | `/catalog/products/:id` | تفاصيل المنتج + الصور + المقاسات/الأوزان + التقييمات + مشابهة + المتجر + مناطق توصيل المتجر |
| GET | `/catalog/stores/:id` | صفحة المتجر المعتمد ومنتجاته |
| GET | `/catalog/search/suggest?q=` | اقتراحات بحث |
| GET | `/health` | حالة الخدمة |

## العميل — `/api/customer` (دور `customer`)
| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/cart` | السلة مفصّلة ومجمّعة حسب المتجر |
| POST | `/cart/items` | `{product_id, variant_id?, qty, options?{size,color}}` |
| PATCH | `/cart/items/:id` | `{qty}` (0 للحذف) |
| DELETE | `/cart/items/:id` / `/cart` | حذف عنصر / إفراغ السلة |
| GET/POST/DELETE | `/favorites[/:productId]` | المفضلة |
| GET/POST/PUT/DELETE | `/addresses[/:id]` | عناوين التوصيل |
| POST | `/orders` | إنشاء طلب: `{customer_name, phone, governorate, city, area, details, payment_method(cod|online), notes?, address_id?, coupon_code?}` — يقسّم الطلب تلقائيًا إلى طلبات فرعية لكل متجر، يخصم المخزون، يطبّق الكوبون، ويرفض الطلبات المبردة في مناطق بلا سلسلة تبريد |
| GET | `/orders` | سجل الطلبات |
| GET | `/orders/:id` | تفاصيل الطلب مع الخط الزمني للحالة |
| POST | `/orders/:id/cancel` | إلغاء الطلب (استعادة المخزون) |
| POST | `/orders/:id/review` | تقييم المنتجات/المتجر بعد التسليم |
| GET | `/complaints` / POST `/complaints` | تذاكر الدعم ومتابعتها |
| GET | `/faq` | الأسئلة الشائعة |

## التاجر — `/api/merchant` (دور `merchant`)
| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/me` | بيانات المتجر وحالته |
| PUT | `/profile` | تعديل بيانات المتجر (يعيد الحالة `pending` إذا كان مرفوضًا) |
| GET | `/dashboard` | مبيعات، صافي، عمولات، عدد الطلبات الجديدة، تنبيهات المخزون |
| GET/POST | `/products` | قائمة/إضافة منتج (يُنشر بعد موافقة الإدارة ما لم يكن `auto_approve_products` مفعّلًا) |
| GET/PUT/DELETE | `/products/:id` | عرض/تعديل/حذف منتج يملكه التاجر فقط |
| GET | `/orders` | طلبات المتجر الفرعية |
| POST | `/orders/:id/accept` | قبول الطلب |
| POST | `/orders/:id/reject` | `{reason}` — رفض الطلب واستعادة المخزون |
| POST | `/orders/:id/preparing` | بدء التجهيز |
| POST | `/orders/:id/ready` | جاهز للاستلام |
| GET/POST/PUT | `/custom-orders...` | الطلبات المخصصة وعروض الأسعار ومدة التنفيذ |
| GET/POST/DELETE | `/zones` | مناطق التوصيل المعتمدة للمتجر |
| GET | `/finance` | المبيعات، العمولات، صافي المستحقات، المعاملات |
| GET/POST | `/withdrawals` | طلب سحب المستحقات |
| GET | `/reports?period=daily|weekly|monthly` | تقارير المبيعات والأكثر مبيعًا |
| GET/POST/DELETE | `/promotions...` | طلبات التمييز والترويج |
| GET | `/reviews` | تقييمات العملاء |

## الإدارة — `/api/admin` (دور `admin`)
| المجموعة | المسارات |
|---|---|
| اللوحة | `GET /stats` (عملاء، تجار، متاجر نشطة، منتجات، طلبات، مبيعات، عمولات، صافي أرباح)، `GET /charts` |
| التجار | `GET /merchants?status=`, `PUT /merchants/:id` مع `{action: approve|reject{reason}|suspend{reason}|reactivate|commission{commission_rate}}` |
| المنتجات | `GET /products?status=&q=`, `PUT /products/:id` مع `{action: approve|reject|disable|enable|feature{days}|unfeature|edit}` — الموافقة تتطلب صورة |
| الأقسام | `GET/POST/PUT/DELETE /categories[/:id]` (تشمل التصنيفات الفرعية ونسبة العمولة لكل قسم) |
| الطلبات | `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `PUT /sub-orders/:id/assign{agent_id}`, `PUT /sub-orders/:id/status{status}` |
| العملاء | `GET /customers`, `PUT /customers/:id` (إيقاف/تفعيل) |
| الكوبونات | `GET/POST/PUT/DELETE /coupons[/:id]` (`code,type(percent|fixed),value,min_order,max_discount,usage_limit,starts_at,ends_at,is_active`) |
| البانرات | `GET/POST/PUT/DELETE /banners[/:id]` (`title,subtitle,image_url,link,position,starts_at,ends_at,is_active`) |
| التوصيل | `GET/POST/PUT/DELETE /zones[/:id]`, `GET/POST/PUT /agents[/:id]` |
| المالية | `GET /commissions`, `GET /withdrawals`, `PUT /withdrawals/:id` (`approve|reject|paid`), `GET /transactions` |
| الشكاوى | `GET /complaints`, `PUT /complaints/:id` (الرد وتغيير الحالة) |
| التقارير | `GET /reports`, `GET /reports/export?format=csv|pdf` |
| الإعدادات | `GET/PUT /settings` (نسب العمولة، رسوم المندوب، حد السحب، أسعار التمييز، الاشتراكات، خدمات التجار، تفعيل الدفع الإلكتروني…) |
| الترويج والخدمات | `/promotions`, `/services`, `/wholesale`, `/subscriptions` (إدارة مصادر الدخل الإضافية) |
| التدقيق | `GET /audit` — سجل العمليات الإدارية المهمة |

## المندوب — `/api/delivery` (دور `delivery`)
| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/tasks` | المهام المُسندة (الحالية والسجل) |
| GET | `/tasks/:id` | تفاصيل مهمة (بيانات العميل والعنوان) |
| POST | `/tasks/:id/accept` | قبول المهمة |
| POST | `/tasks/:id/pickup` | بدء التوصيل (`out_for_delivery`) |
| POST | `/tasks/:id/deliver` | تأكيد التسليم — **هنا تُحتسب عمولة التطبيق وصافي مستحقات التاجر** |
| POST | `/tasks/:id/fail` | `{note}` تسجيل تعذر التسليم وإبلاغ الإدارة |
| GET | `/earnings` | سجل التوصيلات وإجمالي المستحقات |

## الإشعارات والرفع
| الطريقة | المسار | الوصف |
|---|---|---|
| GET | `/api/notifications` | إشعارات المستخدم الحالي |
| POST | `/api/notifications/:id/read` و`/read-all` | تعليم كمقروء |
| POST | `/api/upload?type=product|store|banner|avatar|proof` | رفع صورة (multipart `file`) بعد التحقق من النوع والحجم ← `{url}` |

## منطق العمل الحرج
- **الطلبات متعددة التجار:** كل طلب رئيسي يُقسَّم إلى `sub_orders` لكل متجر، برسوم توصيل مستقلة وحالة مستقلة، وحالة الطلب الرئيسي تُشتق من حالات الطلبات الفرعية.
- **العمولة:** `base = subtotal - discount` (بدون رسوم التوصيل)، `commission = round2(base × rate / 100)`، `merchant_net = base - commission`. تُسجَّل فقط داخل `POST /delivery/tasks/:id/deliver` (أو تعليم الإدارة التسليم) — **لا عمولة عند الإنشاء**.
- **أولوية نسبة العمولة:** نسبة خاصة بالتاجر إن وُجدت ← نسبة القسم ← `default_commission` من الإعدادات.
- **سلسلة التبريد:** `is_cold_chain` على المنتج والمنطقة؛ يُرفض الطلب إذا كانت المنطقة لا تدعم التبريد أو كان المتجر لا يوصّل إليها.
- **عزل بيانات التجار:** كل استعلامات التاجر مقيّدة بـ `store_id/merchant_id` الخاص به؛ محاولة الوصول لطلب تاجر آخر ترجع 403/404.
