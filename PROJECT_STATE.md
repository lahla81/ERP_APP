# حالة مشروع ERP — هيلثي دمنهور

## 1. البنية والملفات النشطة
- **الواجهة:** React + Vite (`frontend/src`)
  - `App.jsx`: التنقل عبر `activeTab`؛ مفاتيح الخزينة والسندات: `cash-out` (صرف)، `cash-in` (توريد)، `treasury`.
  - `components/TreasuryVoucherForm.jsx`
  - `pages/PaymentVoucherPage.jsx` / `pages/ReceiptVoucherPage.jsx`
- **الخلفية:** Node.js + Express (`backend/src`)
  - `index.js`: يركّب `/api/treasury` على `routes/treasury.js`.
  - `routes/treasury.js`: الحسابات، البنود (CRUD)، الفواتير المفتوحة، السندات والتوزيع.

## 2. قاعدة البيانات (PostgreSQL)
- **طرق الدفع / الخزائن:** `درج النقدية`، `فيزا`، `انستاباي`، `محفظة`.
- **الصلاحيات:** `treasury.manage`، `treasury.edit_datetime` (جدول `permissions` يستخدم العمود `description` وليس `name`).
- **الربط:** السندات ترتبط بالخزائن، البنود، واختيارياً فواتير البيع/الشراء للتوزيع.

## 3. ما تم التحقق منه وما هو مؤجل
- تم ربط `cash-out` و`cash-in` في `App.jsx` وإصلاح إقلاع السيرفر.
- تم تأجيل تشديد أمان قاعدة البيانات (`pg_hba.conf` / `erp_app`).
- **مطلوب التحقق الفعلي:** حفظ سند صرف/قبض وتوزيعه على الفواتير بعد إعادة تسجيل الدخول.

## 4. قواعد التعديل في الجلسات القادمة
- عند تعديل ملف حرج، لصق نسخته الحالية الفعلية من الجهاز.
- إرفاق أول سطر أحمر من `Console` أو السيرفر عند أي خطأ.