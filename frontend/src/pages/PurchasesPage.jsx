import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  ShoppingBag,
  Plus,
  Trash2,
  CheckCircle,
  RefreshCw,
  RotateCcw,
  Building2,
  Printer,
  X,
  ShieldAlert,
  Check,
  Package,
  ChevronDown,
  ChevronUp,
  Barcode,
  Copy,
  LayoutGrid,
  List,
  AlertTriangle,
  Save,
  Banknote,
  CreditCard,
  Smartphone,
  Wallet,
  Clock,
  DollarSign,
} from 'lucide-react';
import { api } from '../api/client';
import {
  formatDateOnly,
  formatMoney,
  formatQty,
  resolveAssetUrl,
} from '../utils/format';
import { getDaysUntilExpiry, isValidDateString } from '../utils/expiry';
import { printPurchaseInvoice } from '../utils/print';
import PurchaseReturnModal from '../components/PurchaseReturnModal';
import {
  InvoiceCommandBar,
  InvoiceTotalsBox,
  SHARED_INVOICE_STYLES,
} from '../components/InvoiceShared';

const PAYMENT_MODES = [
  { id: 'cash', label: 'نقدي', Icon: Banknote },
  { id: 'visa', label: 'فيزا', Icon: CreditCard },
  { id: 'instapay', label: 'إنستاباي', Icon: Smartphone },
  { id: 'wallet', label: 'محفظة', Icon: Wallet },
  { id: 'credit', label: 'الأجل', Icon: Clock },
  { id: 'partial', label: 'سداد', Icon: DollarSign },
];

const PURCHASES_STYLES = `
${SHARED_INVOICE_STYLES}
.df-pur-supplier-grid {
  display: grid;
  grid-template-columns: minmax(180px, 1.2fr) minmax(150px, 0.9fr) minmax(180px, 1.2fr) auto;
  gap: 10px;
  align-items: end;
}
@media (max-width: 860px) { .df-pur-supplier-grid { grid-template-columns: 1fr 1fr; } }
@media (max-width: 560px) { .df-pur-supplier-grid { grid-template-columns: 1fr; } }

.df-pur-pay-grid {
  flex: 1;
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 6px;
}
@media (max-width: 960px) { .df-pur-pay-grid { grid-template-columns: repeat(3, 1fr); } }
.df-pur-pay-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 6px;
  border-radius: var(--df-radius-md);
  border: 1px solid var(--df-border);
  background: var(--df-bg-surface);
  color: #334155;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
}
.df-pur-pay-btn:hover { background: #f8fafc; border-color: var(--df-border-strong); }
.df-pur-pay-btn.active {
  background: var(--df-primary);
  border-color: var(--df-primary);
  color: #ffffff;
}
.df-pur-pay-btn.is-credit.active {
  background: var(--df-danger);
  border-color: var(--df-danger);
}
.df-pur-pay-btn.is-partial.active {
  background: var(--df-warning);
  border-color: var(--df-warning);
}

.df-pur-mode-switch {
  display: inline-flex;
  border: 1px solid var(--df-primary-border);
  border-radius: var(--df-radius-md);
  overflow: hidden;
  background: var(--df-bg-surface);
}
.df-pur-mode-btn {
  border: 0;
  background: transparent;
  color: var(--df-text-secondary);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 700;
  padding: 5px 10px;
  cursor: pointer;
}
.df-pur-mode-btn + .df-pur-mode-btn { border-right: 1px solid var(--df-primary-border); }
.df-pur-mode-btn.active { background: var(--df-navy); color: #ffffff; }

.df-pur-supplier-bar {
  padding: 10px 12px;
  background: #f8fafc;
  border-bottom: 1px solid var(--df-border);
  display: grid;
  grid-template-columns: minmax(220px, 1fr) minmax(220px, 1.3fr) auto;
  gap: 10px;
  align-items: end;
}
@media (max-width: 780px) { .df-pur-supplier-bar { grid-template-columns: 1fr; } }

.df-pur-cart-scroll { max-height: 44vh; overflow-y: auto; }

.df-pur-bottom-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(370px, 0.95fr);
  gap: 12px;
  align-items: start;
  margin-top: 12px;
}
@media (max-width: 1020px) { .df-pur-bottom-grid { grid-template-columns: 1fr; } }

.df-pur-box {
  background: #f8fafc;
  border: 1px solid var(--df-border);
  border-radius: var(--df-radius-md);
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.df-pur-box.is-discount {
  background: #fffbeb;
  border-color: var(--df-warning-border);
}
.df-pur-two-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.df-pur-three-cols { display: grid; grid-template-columns: 0.9fr 1fr 1.2fr; gap: 6px; }
@media (max-width: 520px) {
  .df-pur-three-cols { grid-template-columns: 1fr; }
}
.df-pur-quick-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.df-pur-chip {
  border: 1px solid var(--df-border);
  background: #ffffff;
  color: #334155;
  border-radius: var(--df-radius-sm);
  padding: 2px 7px;
  font-size: 11px;
  font-weight: 700;
  font-family: inherit;
  cursor: pointer;
}
.df-pur-chip:hover { background: var(--df-primary-soft); border-color: var(--df-primary); color: var(--df-primary); }

.df-pur-expiry-expired { border-color: var(--df-danger) !important; background: var(--df-danger-soft) !important; }
.df-pur-expiry-soon { border-color: var(--df-warning) !important; background: #fffbeb !important; }

.df-pur-prod-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(165px, 1fr));
  gap: 10px;
  max-height: 430px;
  overflow-y: auto;
}
.df-pur-prod-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  border: 1px solid var(--df-border);
  border-radius: 7px;
  background: var(--df-bg-surface);
  padding: 0;
  overflow: hidden;
  text-align: right;
  font-family: inherit;
  cursor: pointer;
}
.df-pur-prod-card:hover { border-color: var(--df-primary); }
.df-pur-prod-card.is-in-invoice { border-color: var(--df-success); background: #f0fdf4; }
.df-pur-prod-thumb {
  width: 100%;
  height: 76px;
  background: var(--df-bg-subtle);
  border-bottom: 1px solid var(--df-border-light);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  position: relative;
}
.df-pur-prod-thumb img { width: 100%; height: 100%; object-fit: cover; }
.df-pur-prod-corner {
  position: absolute;
  top: 6px;
  left: 6px;
  font-size: 10px;
  font-weight: 800;
  padding: 1px 6px;
  border-radius: var(--df-radius-sm);
  background: var(--df-success);
  color: #fff;
}
.df-pur-prod-info { padding: 8px; display: flex; flex-direction: column; gap: 4px; flex: 1; }
.df-pur-prod-name { font-size: 12.5px; font-weight: 700; color: var(--df-text); }
.df-pur-prod-footer {
  border-top: 1px solid var(--df-border-light);
  padding: 6px 8px;
  background: #fafcfe;
  display: flex;
  justify-content: space-between;
  font-size: 11.5px;
}
.df-pur-submit-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.df-pur-row-actions { display: inline-flex; align-items: center; gap: 4px; }
.df-table tbody tr.is-flash { background: #dbeafe !important; }
.df-table tbody tr.is-in-invoice { background: #f0fdf4; }
`;

const makeRowId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const createRowForProduct = (product) => ({
  rowId: makeRowId(),
  product_id: String(product.id),
  quantity: '1',
  unit_cost:
    product.cost_price !== null && product.cost_price !== undefined
      ? String(product.cost_price)
      : '',
  expiry_date: '',
  batch_code: '',
});

const calculateRowTotal = (row) => {
  if (!row.product_id) return 0;
  const qty = Number(row.quantity);
  const cost = Number(row.unit_cost);
  if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) return 0;
  return qty * cost;
};

const getExpiryInputMeta = (expiryDate) => {
  if (!expiryDate) return { inputCls: '', hintText: 'اختياري', hintCls: '' };
  const days = getDaysUntilExpiry(expiryDate);
  if (days === null) return { inputCls: '', hintText: '', hintCls: '' };
  if (days < 0) return { inputCls: 'df-pur-expiry-expired', hintText: 'منتهي بالفعل', hintCls: 'is-danger' };
  if (days <= 30) return { inputCls: 'df-pur-expiry-soon', hintText: `قريب (${days === 0 ? 'اليوم' : `${days} يوم`})`, hintCls: 'is-warning' };
  return { inputCls: '', hintText: `صالح (${days} يوم)`, hintCls: 'is-success' };
};

export default function PurchasesPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  const [treasuries, setTreasuries] = useState([]);
  const [companyInfo, setCompanyInfo] = useState(null);
  const [categories, setCategories] = useState([]);
  const [brands, setBrands] = useState([]);
  const [barcodeConflict, setBarcodeConflict] = useState(null);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [quickAddModal, setQuickAddModal] = useState({
    open: false,
    saving: false,
    name: '',
    barcode: '',
    category_id: '',
    brand_id: '',
    unit: 'قطعة',
    cost_price: '',
    sale_price: '',
    expiry_date: '',
  });
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [newSupplier, setNewSupplier] = useState({ name: '', phone: '', address: '' });
  const [savingSupplier, setSavingSupplier] = useState(false);

  const [supplierId, setSupplierId] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMode, setPaymentMode] = useState('cash');
  const [treasuryByMethod, setTreasuryByMethod] = useState({
    cash: '',
    visa: '',
    instapay: '',
    wallet: '',
    partial: '',
  });
  const [paidAmount, setPaidAmount] = useState('');

  const [discountRate, setDiscountRate] = useState('');
  const [discountValue, setDiscountValue] = useState('');

  const [extraChargeRate, setExtraChargeRate] = useState('');
  const [extraChargeValue, setExtraChargeValue] = useState('');
  const [extraChargeName, setExtraChargeName] = useState('');

  const [rows, setRows] = useState([]);

  const [barcodeTerm, setBarcodeTerm] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [showCatalog, setShowCatalog] = useState(true);
  const [scanMode, setScanMode] = useState('increment');
  const [catalogView, setCatalogView] = useState('table');
  const [flashRowId, setFlashRowId] = useState(null);
  const [pendingSupplierSwitch, setPendingSupplierSwitch] = useState(null);

  const [loading, setLoading] = useState(true);
  const [submittingAction, setSubmittingAction] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });

  const barcodeInputRef = useRef(null);
  const currency = companyInfo?.currency || 'ج.م';

  const showMessage = useCallback((type, text) => {
    setMessage({ type, text });
    if (type === 'error') window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const flashRow = useCallback((rowId) => {
    setFlashRowId(rowId);
    setTimeout(() => setFlashRowId((curr) => (curr === rowId ? null : curr)), 900);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [suppliersData, productsData, categoriesData, brandsData, treasuriesData] = await Promise.all([
        api.get('/purchases/suppliers'),
        api.get('/inventory/products', { params: { status: 'active' } }),
        api.get('/inventory/categories').catch(() => []),
        api.get('/inventory/brands').catch(() => []),
        api.get('/treasury/accounts').catch(() => []),
      ]);
      const safeTreasuries = Array.isArray(treasuriesData)
        ? treasuriesData.filter((t) => t.is_active !== false)
        : [];
      setSuppliers(Array.isArray(suppliersData) ? suppliersData : []);
      setProducts(Array.isArray(productsData) ? productsData : []);
      setCategories(Array.isArray(categoriesData) ? categoriesData : []);
      setBrands(Array.isArray(brandsData) ? brandsData : []);
      setTreasuries(safeTreasuries);

      if (safeTreasuries.length > 0) {
        const findByAliases = (aliases) => {
          const hit = safeTreasuries.find((t) =>
            aliases.some((a) => String(t.name || '').toLowerCase().includes(a))
          );
          return hit ? String(hit.id) : String(safeTreasuries[0].id);
        };
        const cashId = findByAliases(['درج', 'نقدي', 'كاش']);
        const visaId = findByAliases(['فيزا', 'visa']);
        const instapayId = findByAliases(['انستاباي', 'إنستاباي', 'instapay']);
        const walletId = findByAliases(['محفظة', 'wallet']);
        setTreasuryByMethod((prev) => ({
          cash: prev.cash || cashId,
          visa: prev.visa || visaId,
          instapay: prev.instapay || instapayId,
          wallet: prev.wallet || walletId,
          partial: prev.partial || cashId,
        }));
      }
    } catch (err) {
      if (err.status !== 401) showMessage('error', err.message || 'تعذر تحميل بيانات المشتريات.');
    } finally {
      setLoading(false);
    }
  }, [showMessage]);

  useEffect(() => {
    loadData();
    api
      .get('/company', { skipAuthRedirect: true })
      .then((data) => {
        if (data && typeof data === 'object') setCompanyInfo(data);
      })
      .catch(() => {});
  }, [loadData]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && pendingSupplierSwitch !== null) {
        setPendingSupplierSwitch(null);
      } else if (e.key === 'F2' && supplierId && pendingSupplierSwitch === null) {
        e.preventDefault();
        barcodeInputRef.current?.focus();
        barcodeInputRef.current?.select();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [supplierId, pendingSupplierSwitch]);

  const productCountBySupplier = useMemo(() => {
    const counts = new Map();
    products.forEach((p) => {
      if (p.supplier_id !== null && p.supplier_id !== undefined && p.supplier_id !== '') {
        const key = String(p.supplier_id);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });
    return counts;
  }, [products]);

  const selectedSupplier = useMemo(
    () => suppliers.find((s) => String(s.id) === String(supplierId)) || null,
    [suppliers, supplierId]
  );

  const supplierProducts = useMemo(() => {
    if (!supplierId) return [];
    return products.filter((p) => String(p.supplier_id ?? '') === String(supplierId));
  }, [products, supplierId]);

  const filteredSupplierProducts = useMemo(() => {
    const q = barcodeTerm.trim().toLowerCase();
    if (!q) return supplierProducts;
    return supplierProducts.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(q) ||
        String(p.barcode || '').toLowerCase().includes(q)
    );
  }, [supplierProducts, barcodeTerm]);

  const qtyInInvoiceByProduct = useMemo(() => {
    const totals = new Map();
    rows.forEach((r) => {
      if (!r.product_id) return;
      const qty = Number(r.quantity);
      const validQty = Number.isFinite(qty) && qty > 0 ? qty : 0;
      const key = String(r.product_id);
      totals.set(key, Number(((totals.get(key) || 0) + validQty).toFixed(3)));
    });
    return totals;
  }, [rows]);

  const filledRows = rows.filter((r) => r.product_id);
  const uniqueProductsCount = new Set(filledRows.map((r) => String(r.product_id))).size;
  const totalUnits = Number(
    filledRows.reduce((sum, r) => sum + (Number(r.quantity) > 0 ? Number(r.quantity) : 0), 0).toFixed(3)
  );
  const subtotal = Number(rows.reduce((sum, r) => sum + calculateRowTotal(r), 0).toFixed(2));

  const safeDiscRate = Number(discountRate) > 0 ? Number(discountRate) : 0;
  const safeDiscVal = Number(discountValue) > 0 ? Number(discountValue) : 0;
  const discountAmount = Math.min(
    subtotal,
    Number((safeDiscVal + (subtotal * safeDiscRate) / 100).toFixed(2))
  );
  const baseAfterDiscount = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));

  const safeExtraRate = Number(extraChargeRate) > 0 ? Number(extraChargeRate) : 0;
  const safeExtraVal = Number(extraChargeValue) > 0 ? Number(extraChargeValue) : 0;
  const extraChargeAmount = Number(
    (safeExtraVal + (baseAfterDiscount * safeExtraRate) / 100).toFixed(2)
  );

  const finalTotal = Math.max(0, Number((baseAfterDiscount + extraChargeAmount).toFixed(2)));

  const isCreditMode = paymentMode === 'credit';
  const isPartialMode = paymentMode === 'partial';
  const activeTreasuryId = isCreditMode
    ? ''
    : (treasuryByMethod[paymentMode] || (treasuries[0] ? String(treasuries[0].id) : ''));
  const selectedTreasury = useMemo(
    () => treasuries.find((t) => String(t.id) === String(activeTreasuryId)) || null,
    [treasuries, activeTreasuryId]
  );

  const partialPaidNumeric = isPartialMode && paidAmount !== '' ? Number(paidAmount) : 0;
  const partialRemaining = isPartialMode
    ? Math.max(0, Number((finalTotal - (Number.isFinite(partialPaidNumeric) ? partialPaidNumeric : 0)).toFixed(2)))
    : 0;

  const applySupplierChange = useCallback((nextId) => {
    setSupplierId(nextId);
    setRows([]);
    setBarcodeTerm('');
    setShowDropdown(false);
    setPendingSupplierSwitch(null);
    setMessage({ type: '', text: '' });
    if (nextId) setTimeout(() => barcodeInputRef.current?.focus(), 60);
  }, []);

  const handleSupplierSelect = (nextId) => {
    if (String(nextId) === String(supplierId)) return;
    if (filledRows.length > 0) {
      setPendingSupplierSwitch(String(nextId));
      return;
    }
    applySupplierChange(String(nextId));
  };

  const addProductToInvoice = useCallback(
    (product, forceNewRow = false) => {
      if (!product) return;
      const productIdStr = String(product.id);
      const shouldCreateNew = forceNewRow || scanMode === 'new_row';
      let targetRowId = null;

      setRows((prev) => {
        const cleaned = prev.filter((r) => r.product_id);
        if (!shouldCreateNew) {
          for (let i = cleaned.length - 1; i >= 0; i -= 1) {
            if (String(cleaned[i].product_id) === productIdStr) {
              const target = cleaned[i];
              targetRowId = target.rowId;
              const nextQty = Number(((Number(target.quantity) || 0) + 1).toFixed(3));
              return cleaned.map((r, idx) => (idx === i ? { ...r, quantity: String(nextQty) } : r));
            }
          }
        }
        const newRow = createRowForProduct(product);
        targetRowId = newRow.rowId;
        return [...cleaned, newRow];
      });

      setTimeout(() => targetRowId && flashRow(targetRowId), 20);
    },
    [scanMode, flashRow]
  );

  const checkBarcodeBeforeAdd = async (rawBarcode) => {
    const clean = String(rawBarcode || '').trim();
    if (!clean) return null;

    const localMatch = products.find(
      (p) => p.barcode && String(p.barcode).trim().toLowerCase() === clean.toLowerCase()
    );
    if (localMatch) {
      const supName =
        suppliers.find((s) => String(s.id) === String(localMatch.supplier_id))?.name ||
        localMatch.supplier_name ||
        'غير محدد';
      return { ...localMatch, supplier_name: supName };
    }

    try {
      const res = await api.get('/inventory/products/check-barcode', { params: { barcode: clean } });
      return res?.exists ? res.product : null;
    } catch {
      return null;
    }
  };

  const openQuickAddForTerm = async (term) => {
    if (!supplierId) {
      return showMessage('error', 'اختر المورد أولاً لربط الصنف الجديد بقائمته.');
    }
    const clean = String(term || '').trim();
    const looksLikeBarcode = /^[0-9A-Za-z\-_]{4,}$/.test(clean);
    const conflict = looksLikeBarcode ? await checkBarcodeBeforeAdd(clean) : null;

    setBarcodeConflict(conflict);
    setShowDropdown(false);
    setQuickAddModal({
      open: true,
      saving: false,
      name: looksLikeBarcode ? '' : clean,
      barcode: looksLikeBarcode ? clean : '',
      category_id: categories[0]?.id ? String(categories[0].id) : '',
      brand_id: '',
      unit: 'قطعة',
      cost_price: '',
      sale_price: '',
      expiry_date: '',
    });
  };

  const handleQuickAddSubmit = async (e) => {
    e.preventDefault();
    const name = quickAddModal.name.trim();
    const barcode = quickAddModal.barcode.trim();
    const salePrice = Number(quickAddModal.sale_price);
    const costPrice = quickAddModal.cost_price === '' ? 0 : Number(quickAddModal.cost_price);

    if (!name) return showMessage('error', 'يرجى إدخال اسم الصنف.');
    if (!Number.isFinite(salePrice) || salePrice <= 0) {
      return showMessage('error', 'يرجى إدخال سعر بيع صحيح أكبر من صفر.');
    }

    if (barcode) {
      const conflict = await checkBarcodeBeforeAdd(barcode);
      if (conflict) {
        setBarcodeConflict(conflict);
        return showMessage(
          'error',
          `الباركود "${barcode}" مسجل مسبقاً للصنف "${conflict.name}" (المورد: ${conflict.supplier_name || 'غير محدد'}).`
        );
      }
    }

    setQuickAddModal((prev) => ({ ...prev, saving: true }));
    try {
      const created = await api.post('/inventory/products', {
        name,
        barcode: barcode || null,
        supplier_id: Number(supplierId),
        category_ids: quickAddModal.category_id ? [Number(quickAddModal.category_id)] : [],
        brand_id: quickAddModal.brand_id ? Number(quickAddModal.brand_id) : null,
        unit: quickAddModal.unit || 'قطعة',
        cost_price: Number.isFinite(costPrice) && costPrice >= 0 ? costPrice : 0,
        sale_price: salePrice,
        expiry_date: quickAddModal.expiry_date || null,
      });

      await loadData();
      const newRow = {
        ...createRowForProduct(created),
        unit_cost: quickAddModal.cost_price !== '' ? String(costPrice) : String(created.cost_price ?? ''),
        expiry_date: quickAddModal.expiry_date || '',
      };
      setRows((prev) => [...prev.filter((r) => r.product_id), newRow]);
      flashRow(newRow.rowId);

      setQuickAddModal((prev) => ({ ...prev, open: false, saving: false }));
      setBarcodeTerm('');
      setBarcodeConflict(null);
      showMessage('success', `تمت إضافة "${created.name}" لقائمة المورد وإدراجه في الفاتورة.`);
    } catch (err) {
      setQuickAddModal((prev) => ({ ...prev, saving: false }));
      if (err.status === 409) {
        showMessage('error', `الباركود "${barcode}" مستخدم بالفعل لصنف آخر في المخزون.`);
      } else if (err.status !== 401) {
        showMessage('error', err.message || 'تعذر إضافة الصنف السريع.');
      }
    }
  };

  const handleBarcodeSubmit = async (e) => {
    e.preventDefault();
    setShowDropdown(false);
    if (!supplierId) {
      return showMessage('error', 'اختر المورد أولاً لعرض منتجاته والبدء في تسجيل الأصناف.');
    }
    const term = barcodeTerm.trim();
    if (!term) return barcodeInputRef.current?.focus();
    const lower = term.toLowerCase();

    const match =
      supplierProducts.find((p) => p.barcode && String(p.barcode).trim().toLowerCase() === lower) ||
      supplierProducts.find((p) => String(p.name || '').trim().toLowerCase() === lower) ||
      (filteredSupplierProducts.length === 1 ? filteredSupplierProducts[0] : null);

    if (match) {
      addProductToInvoice(match);
      setBarcodeTerm('');
      setBarcodeConflict(null);
      showMessage('success', `تمت إضافة "${match.name}" إلى الفاتورة.`);
      setTimeout(() => barcodeInputRef.current?.focus(), 20);
      return;
    }

    const conflict = await checkBarcodeBeforeAdd(term);
    if (conflict) {
      setBarcodeConflict(conflict);
      showMessage(
        'error',
        `الباركود/الصنف "${term}" موجود في المخزون تحت اسم "${conflict.name}" (المورد: ${conflict.supplier_name || 'غير محدد'}) وليس ضمن مورد الفاتورة الحالي.`
      );
      return;
    }
    setBarcodeConflict(null);
    showMessage('error', `لم يتم العثور على "${term}" ضمن منتجات المورد المختار — يمكنك فتح «إضافة سريعة» من القائمة.`);
  };

  const handleAddSupplier = async (e) => {
    e.preventDefault();
    const cleanName = newSupplier.name.trim();
    if (!cleanName) return showMessage('error', 'يرجى إدخال اسم المورد.');

    setSavingSupplier(true);
    try {
      const created = await api.post('/purchases/suppliers', {
        name: cleanName,
        phone: newSupplier.phone.trim(),
        address: newSupplier.address.trim(),
      });
      setNewSupplier({ name: '', phone: '', address: '' });
      setShowSupplierForm(false);
      await loadData();
      if (created?.id && filledRows.length === 0) setSupplierId(String(created.id));
      showMessage('success', `تمت إضافة المورد "${created?.name || cleanName}" بنجاح.`);
    } catch (err) {
      if (err.status !== 401) showMessage('error', err.message || 'فشل إضافة المورد.');
    } finally {
      setSavingSupplier(false);
    }
  };

  const updateRow = (rowId, field, value) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, [field]: value } : r)));
  };

  const duplicateRowForExpiry = (row) => {
    const product = products.find((p) => String(p.id) === String(row.product_id));
    if (!product) return;
    const clone = {
      rowId: makeRowId(),
      product_id: String(row.product_id),
      quantity: '1',
      unit_cost: row.unit_cost !== '' ? row.unit_cost : String(product.cost_price ?? ''),
      expiry_date: '',
      batch_code: '',
    };
    setRows((prev) => {
      const idx = prev.findIndex((item) => item.rowId === row.rowId);
      if (idx === -1) return [...prev, clone];
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
  };

  const handleSaveInvoice = async (shouldPrint = false) => {
    setMessage({ type: '', text: '' });
    if (!supplierId) return showMessage('error', 'يرجى اختيار المورد أولاً.');
    if (filledRows.length === 0) return showMessage('error', 'يرجى إضافة صنف واحد على الأقل.');

    const payloadItems = [];
    for (const row of filledRows) {
      const product = products.find((p) => String(p.id) === String(row.product_id));
      const prodName = product?.name || `#${row.product_id}`;
      const qty = Number(row.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        return showMessage('error', `كمية غير صالحة للصنف "${prodName}".`);
      }
      if (row.unit_cost === '' || row.unit_cost === null || row.unit_cost === undefined) {
        return showMessage('error', `يرجى إدخال سعر الشراء للصنف "${prodName}".`);
      }
      const cost = Number(row.unit_cost);
      if (!Number.isFinite(cost) || cost < 0) {
        return showMessage('error', `سعر الشراء للصنف "${prodName}" غير صالح.`);
      }
      const expiryDate = String(row.expiry_date || '').trim();
      if (expiryDate && !isValidDateString(expiryDate)) {
        return showMessage('error', `تاريخ الصلاحية للصنف "${prodName}" غير صالح.`);
      }
      payloadItems.push({
        product_id: Number(row.product_id),
        product_name: prodName,
        quantity: qty,
        unit_cost: cost,
        subtotal: Number((qty * cost).toFixed(2)),
        expiry_date: expiryDate || null,
        batch_code: String(row.batch_code || '').trim(),
      });
    }

    if (isPartialMode) {
      const parsed = paidAmount === '' ? NaN : Number(paidAmount);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= finalTotal) {
        return showMessage('error', 'أدخل المبلغ المسدد الآن (أكبر من صفر وأقل من الصافي).');
      }
    }

    const effectivePaidToSend = isCreditMode ? 0 : isPartialMode ? Number(paidAmount) : finalTotal;
    if (effectivePaidToSend > 0 && treasuries.length > 0 && !activeTreasuryId) {
      return showMessage('error', 'يرجى اختيار الخزينة المرتبطة بطريقة الدفع.');
    }

    setSubmittingAction(shouldPrint ? 'print' : 'save');
    try {
      const data = await api.post('/purchases/invoices', {
        supplier_id: Number(supplierId),
        treasury_id: activeTreasuryId ? Number(activeTreasuryId) : null,
        notes: notes.trim(),
        payment_method: paymentMode,
        paid_amount: effectivePaidToSend,
        discount_rate: safeDiscRate,
        discount_value: safeDiscVal,
        discount_amount: discountAmount,
        extra_charge_name: extraChargeAmount > 0 ? (extraChargeName.trim() || 'إضافة') : '',
        extra_charge_rate: safeExtraRate,
        extra_charge_value: safeExtraVal,
        extra_charge_amount: extraChargeAmount,
        items: payloadItems,
      });

      showMessage('success', data?.message || 'تم حفظ فاتورة الشراء وتحديث المخزون بنجاح.');
      setNotes('');
      setDiscountRate('');
      setDiscountValue('');
      setExtraChargeRate('');
      setExtraChargeValue('');
      setExtraChargeName('');
      setPaidAmount('');
      setPaymentMode('cash');
      setRows([]);
      setBarcodeTerm('');
      await loadData();

      if (shouldPrint) {
        const receiptInvoice = {
          ...(data?.invoice || {}),
          invoice_number: data?.invoice?.invoice_number || data?.invoice_number || 'PUR-NEW',
          supplier_name: selectedSupplier?.name || 'مورد نقدي',
          payment_method: paymentMode,
          subtotal,
          discount_amount: discountAmount,
          extra_charge_name: extraChargeAmount > 0 ? (extraChargeName.trim() || 'إضافة') : '',
          extra_charge_amount: extraChargeAmount,
          total_amount: finalTotal,
          paid_amount: effectivePaidToSend,
          remaining_amount: isCreditMode ? finalTotal : isPartialMode ? partialRemaining : 0,
          notes: notes.trim(),
        };
        await printPurchaseInvoice(receiptInvoice, payloadItems, companyInfo);
      }
    } catch (err) {
      if (err.status !== 401) showMessage('error', err.message || 'فشل حفظ فاتورة الشراء.');
    } finally {
      setSubmittingAction(null);
    }
  };

  return (
    <div className="df-page">
      <style>{PURCHASES_STYLES}</style>

      <header className="df-topbar">
        <div className="df-topbar-brand">
          <div className="df-topbar-icon">
            <ShoppingBag size={20} />
          </div>
          <div>
            <h1 className="df-topbar-title">فاتورة شراء (توريد مخزون)</h1>
            <div className="df-topbar-subtitle">
              السلة بعرض الشاشة الكامل • سعر الشراء مفتوح للتعديل • الكتالوج مفلتر حسب المورد المختار
            </div>
          </div>
        </div>
        <div className="df-topbar-actions">
          <button
            type="button"
            className={`df-btn ${showSupplierForm ? 'df-btn-soft-primary' : ''}`}
            onClick={() => setShowSupplierForm((p) => !p)}
          >
            <Building2 size={15} /> إضافة مورد سريع
            {showSupplierForm ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          <button
            type="button"
            className="df-btn df-btn-soft-danger"
            onClick={() => setShowReturnModal(true)}
          >
            <RotateCcw size={15} /> مرتجع شراء
          </button>
          <button type="button" className="df-btn" onClick={loadData} disabled={loading}>
            <RefreshCw size={15} className={loading ? 'df-spin' : ''} /> تحديث
          </button>
        </div>
      </header>

      {message.text && (
        <div className={`df-alert df-alert-${message.type === 'error' ? 'error' : 'success'}`}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
            {message.type === 'error' ? <ShieldAlert size={16} /> : <Check size={16} />}
            {message.text}
          </span>
          <button type="button" className="df-alert-close" onClick={() => setMessage({ type: '', text: '' })}>
            <X size={16} />
          </button>
        </div>
      )}

      {showSupplierForm && (
        <div className="df-panel">
          <div className="df-panel-header is-light">
            <h3 className="df-panel-title">
              <Building2 size={16} color="#0b74de" /> إضافة مورد سريع
            </h3>
            <button type="button" className="df-btn df-btn-sm" onClick={() => setShowSupplierForm(false)}>
              إغلاق
            </button>
          </div>
          <div className="df-panel-body">
            <form onSubmit={handleAddSupplier} className="df-pur-supplier-grid" noValidate>
              <div>
                <label className="df-label">اسم المورد <span className="df-required">*</span></label>
                <input type="text" className="df-input" value={newSupplier.name} onChange={(e) => setNewSupplier((p) => ({ ...p, name: e.target.value }))} />
              </div>
              <div>
                <label className="df-label">رقم الهاتف</label>
                <input type="text" className="df-input df-ltr" value={newSupplier.phone} onChange={(e) => setNewSupplier((p) => ({ ...p, phone: e.target.value }))} />
              </div>
              <div>
                <label className="df-label">العنوان</label>
                <input type="text" className="df-input" value={newSupplier.address} onChange={(e) => setNewSupplier((p) => ({ ...p, address: e.target.value }))} />
              </div>
              <button type="submit" className="df-btn df-btn-primary" disabled={savingSupplier}>
                {savingSupplier ? <RefreshCw size={14} className="df-spin" /> : <Plus size={15} />} حفظ المورد
              </button>
            </form>
          </div>
        </div>
      )}

      <InvoiceCommandBar
        label={selectedSupplier ? `إدخال صنف / باركود — ${selectedSupplier.name} (F2)` : 'إدخال صنف / باركود (اختر المورد أولاً)'}
        placeholder={supplierId ? 'امسح باركود الصنف أو ابحث باسمه...' : 'اختر المورد أولاً من السلة لتفعيل البحث'}
        searchInputRef={barcodeInputRef}
        searchTerm={barcodeTerm}
        onSearchChange={(val) => {
          setBarcodeTerm(val);
          setShowDropdown(Boolean(val.trim()));
        }}
        showDropdown={showDropdown}
        dropdownProducts={filteredSupplierProducts}
        getProductPrice={(p) => Number(p.cost_price || 0)}
        getProductStock={(p) => Number(p.stock_qty || 0)}
        onPickProduct={(product) => {
          addProductToInvoice(product);
          setBarcodeTerm('');
          setShowDropdown(false);
          barcodeInputRef.current?.focus();
        }}
        onQuickAdd={openQuickAddForTerm}
        onSearchSubmit={handleBarcodeSubmit}
        onRefresh={loadData}
        loading={loading}
        disabled={!supplierId}
        showCatalog={showCatalog}
        onToggleCatalog={() => setShowCatalog((p) => !p)}
        uniqueItemsCount={uniqueProductsCount}
        totalUnits={totalUnits}
        finalTotal={finalTotal}
        currency={currency}
        bottomRow={
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', flexWrap: 'wrap' }}>
            <label className="df-label" style={{ marginBottom: 0, whiteSpace: 'nowrap' }}>طريقة الدفع:</label>
            <div className="df-pur-pay-grid">
              {PAYMENT_MODES.map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPaymentMode(id);
                    setPaidAmount('');
                  }}
                  className={`df-pur-pay-btn ${
                    id === 'credit' ? 'is-credit' : id === 'partial' ? 'is-partial' : ''
                  } ${paymentMode === id ? 'active' : ''}`}
                >
                  <Icon size={14} />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            <div style={{ minWidth: 220 }}>
              <select
                className="df-select"
                disabled={isCreditMode || treasuries.length === 0}
                value={activeTreasuryId}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setTreasuryByMethod((prev) => ({ ...prev, [paymentMode]: nextVal }));
                }}
                title="الخزينة / الدرج المرتبط بطريقة الدفع المختارة"
              >
                {isCreditMode ? (
                  <option value="">آجل — بدون خصم من الخزائن</option>
                ) : treasuries.length === 0 ? (
                  <option value="">لا توجد خزائن نشطة</option>
                ) : (
                  treasuries.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({formatMoney(t.balance, currency)})
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
        }
      />

      <section className="df-panel">
        <div className="df-panel-header">
          <h2 className="df-panel-title">
            <ShoppingBag size={16} color="#38bdf8" />
            فاتورة الشراء الحالية
            <span className="df-badge df-badge-info df-num" style={{ background: '#0b74de', color: '#fff', borderColor: '#0b74de' }}>
              {uniqueProductsCount} صنف • {formatQty(totalUnits)} وحدة
            </span>
          </h2>
          {rows.length > 0 && (
            <button type="button" className="df-btn df-btn-soft-danger df-btn-sm" onClick={() => setRows([])}>
              <Trash2 size={13} /> تفريغ الفاتورة
            </button>
          )}
        </div>

        <div className="df-pur-supplier-bar">
          <div>
            <label className="df-label">المورد <span className="df-required">*</span></label>
            <select className="df-select" value={supplierId} onChange={(e) => handleSupplierSelect(e.target.value)}>
              <option value="">-- اختر المورد لعرض منتجاته --</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({productCountBySupplier.get(String(s.id)) || 0} صنف)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="df-label">ملاحظات الفاتورة</label>
            <input
              type="text"
              className="df-input"
              placeholder="رقم فاتورة المورد أو ملاحظات..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
          <div className="df-pur-mode-switch" title="أسلوب التعامل عند مسح نفس الباركود">
            <button type="button" className={`df-pur-mode-btn ${scanMode === 'increment' ? 'active' : ''}`} onClick={() => setScanMode('increment')}>
              تجميع (+1)
            </button>
            <button type="button" className={`df-pur-mode-btn ${scanMode === 'new_row' ? 'active' : ''}`} onClick={() => setScanMode('new_row')}>
              صف جديد
            </button>
          </div>
        </div>

        <div className="df-pur-cart-scroll">
          <table className="df-table df-table-light">
            <thead>
              <tr>
                <th style={{ minWidth: 220 }}>الصنف / الباركود</th>
                <th className="df-text-center" style={{ width: 110 }}>الكمية</th>
                <th className="df-text-center" style={{ width: 130 }}>سعر الشراء ({currency})</th>
                <th className="df-text-center" style={{ width: 170 }}>تاريخ انتهاء الصلاحية</th>
                <th className="df-text-center" style={{ width: 120 }}>رقم التشغيلة</th>
                <th className="df-text-left" style={{ width: 120 }}>الإجمالي</th>
                <th className="df-text-center" style={{ width: 78 }}>إجراء</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan="7" className="df-empty" style={{ padding: '26px 12px' }}>
                    <Barcode size={26} color="#94a3b8" />
                    <span>
                      {supplierId
                        ? 'امسح الباركود بالأعلى أو اضغط على أي صنف من كتالوج المورد بالأسفل لإضافته.'
                        : 'اختر المورد أولاً لعرض منتجاته والبدء في تسجيل فاتورة الشراء.'}
                    </span>
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const product = products.find((p) => String(p.id) === String(row.product_id));
                  const expiryMeta = getExpiryInputMeta(row.expiry_date);
                  return (
                    <tr key={row.rowId} className={flashRowId === row.rowId ? 'is-flash' : ''}>
                      <td>
                        <strong style={{ color: '#1b2a4a' }}>{product?.name || 'صنف'}</strong>
                        <div style={{ marginTop: 2, display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                          {product?.barcode && <span className="df-barcode-pill">{product.barcode}</span>}
                          <span className="df-hint df-num" style={{ marginTop: 0 }}>
                            رصيد: {formatQty(product?.stock_qty)}
                            {product?.expiry_date ? ` • أقرب صلاحية: ${formatDateOnly(product.expiry_date)}` : ''}
                          </span>
                        </div>
                      </td>
                      <td className="df-text-center">
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          className="df-input df-num df-text-center"
                          value={row.quantity}
                          onChange={(e) => updateRow(row.rowId, 'quantity', e.target.value)}
                        />
                      </td>
                      <td className="df-text-center">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          placeholder="0.00"
                          className="df-input df-num df-text-center"
                          value={row.unit_cost}
                          onChange={(e) => updateRow(row.rowId, 'unit_cost', e.target.value)}
                        />
                      </td>
                      <td className="df-text-center">
                        <input
                          type="date"
                          className={`df-input df-num df-text-center ${expiryMeta.inputCls}`}
                          value={row.expiry_date}
                          onChange={(e) => updateRow(row.rowId, 'expiry_date', e.target.value)}
                        />
                        {expiryMeta.hintText && <span className={`df-hint ${expiryMeta.hintCls}`}>{expiryMeta.hintText}</span>}
                      </td>
                      <td className="df-text-center">
                        <input
                          type="text"
                          className="df-input df-text-center"
                          placeholder="اختياري"
                          value={row.batch_code}
                          onChange={(e) => updateRow(row.rowId, 'batch_code', e.target.value)}
                        />
                      </td>
                      <td className="df-text-left df-num" style={{ fontWeight: 800, color: '#0b74de' }}>
                        {formatMoney(calculateRowTotal(row), currency)}
                      </td>
                      <td className="df-text-center">
                        <div className="df-pur-row-actions">
                          <button type="button" className="df-btn df-btn-soft-primary df-btn-sm" onClick={() => duplicateRowForExpiry(row)} title="دفعة أخرى بصلاحية مختلفة">
                            <Copy size={12} />
                          </button>
                          <button type="button" className="df-btn df-btn-soft-danger df-btn-sm" onClick={() => setRows((p) => p.filter((x) => x.rowId !== row.rowId))} title="حذف">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="df-pur-bottom-grid">
        <section className="df-panel">
          <div className="df-panel-header is-light">
            <h3 className="df-panel-title">
              <Package size={16} color="#0b74de" />
              {selectedSupplier ? `منتجات المورد: ${selectedSupplier.name}` : 'منتجات المورد المختار'}
              {selectedSupplier && <span className="df-badge df-badge-info df-num">{filteredSupplierProducts.length} صنف</span>}
            </h3>
            {selectedSupplier && supplierProducts.length > 0 && (
              <div className="df-pur-mode-switch">
                <button type="button" className={`df-pur-mode-btn ${catalogView === 'table' ? 'active' : ''}`} onClick={() => setCatalogView('table')} title="جدول"><List size={14} /></button>
                <button type="button" className={`df-pur-mode-btn ${catalogView === 'grid' ? 'active' : ''}`} onClick={() => setCatalogView('grid')} title="بطاقات"><LayoutGrid size={14} /></button>
              </div>
            )}
          </div>
          <div className="df-panel-body">
            {!showCatalog ? (
              <div className="df-empty" style={{ padding: '18px 12px' }}>
                <span>الكتالوج مخفي — اضغط زر &ldquo;الكتالوج&rdquo; بالأعلى لإظهاره.</span>
              </div>
            ) : !selectedSupplier ? (
              <div className="df-empty">
                <Building2 size={30} color="#94a3b8" />
                <strong>اختر المورد أولاً لعرض منتجاته المفلترة هنا</strong>
              </div>
            ) : filteredSupplierProducts.length === 0 ? (
              <div className="df-empty">
                <Package size={30} color="#94a3b8" />
                <strong>لا توجد أصناف مطابقة لهذا المورد</strong>
              </div>
            ) : catalogView === 'grid' ? (
              <div className="df-pur-prod-grid">
                {filteredSupplierProducts.map((product) => {
                  const qtyAdded = qtyInInvoiceByProduct.get(String(product.id)) || 0;
                  const img = resolveAssetUrl(product.image_url);
                  return (
                    <button key={product.id} type="button" className={`df-pur-prod-card ${qtyAdded > 0 ? 'is-in-invoice' : ''}`} onClick={() => addProductToInvoice(product)}>
                      <div className="df-pur-prod-thumb">
                        {img ? <img src={img} alt={product.name} loading="lazy" /> : <Package size={24} color="#94a3b8" />}
                        {qtyAdded > 0 && <span className="df-pur-prod-corner df-num">×{formatQty(qtyAdded)}</span>}
                      </div>
                      <div className="df-pur-prod-info">
                        <div className="df-pur-prod-name">{product.name}</div>
                        {product.barcode && <span className="df-barcode-pill">{product.barcode}</span>}
                      </div>
                      <div className="df-pur-prod-footer df-num">
                        <strong style={{ color: '#0b74de' }}>{formatMoney(product.cost_price, currency)}</strong>
                        <span>رصيد: {formatQty(product.stock_qty)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="df-table-wrap" style={{ maxHeight: 420 }}>
                <table className="df-table df-table-light">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th className="df-text-center">الرصيد</th>
                      <th className="df-text-center">آخر تكلفة</th>
                      <th className="df-text-center">إجراء</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSupplierProducts.map((product) => {
                      const qtyAdded = qtyInInvoiceByProduct.get(String(product.id)) || 0;
                      return (
                        <tr key={product.id} className={`is-clickable ${qtyAdded > 0 ? 'is-in-invoice' : ''}`} onClick={() => addProductToInvoice(product)}>
                          <td>
                            <strong>{product.name}</strong>
                            {qtyAdded > 0 && <span className="df-badge df-badge-success df-num" style={{ marginRight: 6 }}>×{formatQty(qtyAdded)}</span>}
                          </td>
                          <td className="df-text-center df-num">{formatQty(product.stock_qty)}</td>
                          <td className="df-text-center df-num"><strong style={{ color: '#0b74de' }}>{formatMoney(product.cost_price, currency)}</strong></td>
                          <td className="df-text-center">
                            <button type="button" className="df-btn df-btn-soft-primary df-btn-sm"><Plus size={12} /> إضافة</button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <aside className="df-panel">
          <div className="df-panel-header is-light">
            <h3 className="df-panel-title">
              <CheckCircle size={16} color="#0b74de" /> الاعتماد والحساب
            </h3>
            <span className="df-badge df-badge-info df-num">{formatMoney(finalTotal, currency)}</span>
          </div>
          <div className="df-panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="df-pur-box is-discount">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <label className="df-label" style={{ marginBottom: 0, color: '#92400e' }}>الخصم (نسبة / قيمة)</label>
                <div className="df-pur-quick-chips">
                  {[0, 5, 10].map((pct) => (
                    <button key={pct} type="button" className="df-pur-chip df-num" onClick={() => setDiscountRate(pct === 0 ? '' : String(pct))}>
                      {pct === 0 ? 'بدون' : `${pct}%`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="df-pur-two-cols">
                <div>
                  <label className="df-label" style={{ fontSize: 10.5 }}>نسبة الخصم %</label>
                  <input type="number" step="any" min="0" className="df-input df-num" placeholder="0%" value={discountRate} onChange={(e) => setDiscountRate(e.target.value)} />
                </div>
                <div>
                  <label className="df-label" style={{ fontSize: 10.5 }}>قيمة الخصم ({currency})</label>
                  <input type="number" step="any" min="0" className="df-input df-num" placeholder="0.00" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
                </div>
              </div>
            </div>

            <div className="df-pur-box">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <label className="df-label" style={{ marginBottom: 0, color: '#1b2a4a' }}>إضافة / ضريبة / مصاريف إضافية</label>
                <div className="df-pur-quick-chips">
                  {[0, 5, 14].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="df-pur-chip df-num"
                      onClick={() => {
                        setExtraChargeRate(pct === 0 ? '' : String(pct));
                        if (pct > 0 && !extraChargeName.trim()) setExtraChargeName('ضريبة');
                      }}
                    >
                      {pct === 0 ? 'بدون' : `${pct}%`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="df-pur-three-cols">
                <div>
                  <label className="df-label" style={{ fontSize: 10.5 }}>إضافة بنسبة %</label>
                  <input type="number" step="any" min="0" className="df-input df-num" placeholder="0%" value={extraChargeRate} onChange={(e) => setExtraChargeRate(e.target.value)} />
                </div>
                <div>
                  <label className="df-label" style={{ fontSize: 10.5 }}>إضافة قيمة ({currency})</label>
                  <input type="number" step="any" min="0" className="df-input df-num" placeholder="0.00" value={extraChargeValue} onChange={(e) => setExtraChargeValue(e.target.value)} />
                </div>
                <div>
                  <label className="df-label" style={{ fontSize: 10.5 }}>اسم الإضافة</label>
                  <input type="text" className="df-input" placeholder="مثال: شحن / ضريبة" value={extraChargeName} onChange={(e) => setExtraChargeName(e.target.value)} />
                </div>
              </div>
            </div>

            {isPartialMode && (
              <div>
                <label className="df-label">المبلغ المسدد الآن للمورد ({currency})</label>
                <input type="number" step="any" min="0" className="df-input df-num" placeholder="أدخل الجزء المسدد..." value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
              </div>
            )}

            <InvoiceTotalsBox
              netLabel="الصافي للتوريد"
              netValue={finalTotal}
              currency={currency}
              rows={[
                { label: 'عدد الأصناف / الكميات', value: `${uniqueProductsCount} صنف (${formatQty(totalUnits)})` },
                { label: 'الإجمالي الفرعي', value: formatMoney(subtotal, currency) },
                ...(selectedTreasury && !isCreditMode
                  ? [{ label: 'الخزينة المختارة', value: selectedTreasury.name }]
                  : []),
                ...(discountAmount > 0 ? [{ label: 'إجمالي الخصم', value: `- ${formatMoney(discountAmount, currency)}`, style: { color: '#b45309' } }] : []),
                ...(extraChargeAmount > 0
                  ? [{ label: extraChargeName.trim() || 'إضافة', value: `+ ${formatMoney(extraChargeAmount, currency)}`, style: { color: '#0369a1' } }]
                  : []),
                ...(isPartialMode ? [{ label: 'المتبقي (آجل للمورد)', value: formatMoney(partialRemaining, currency), style: { color: '#dc2626' } }] : []),
                ...(isCreditMode ? [{ label: 'الحالة', value: 'آجل بالكامل', style: { color: '#dc2626' } }] : []),
              ]}
            />

            <div className="df-pur-submit-row">
              <button
                type="button"
                className="df-btn df-btn-success"
                disabled={Boolean(submittingAction) || !supplierId || filledRows.length === 0}
                onClick={() => handleSaveInvoice(false)}
              >
                {submittingAction === 'save' ? <RefreshCw size={15} className="df-spin" /> : <Save size={15} />} حفظ وتوريد
              </button>
              <button
                type="button"
                className="df-btn df-btn-primary"
                disabled={Boolean(submittingAction) || !supplierId || filledRows.length === 0}
                onClick={() => handleSaveInvoice(true)}
              >
                {submittingAction === 'print' ? <RefreshCw size={15} className="df-spin" /> : <Printer size={15} />} حفظ وطباعة
              </button>
            </div>
          </div>
        </aside>
      </div>

      {pendingSupplierSwitch !== null && (
        <div className="df-overlay">
          <div className="df-modal">
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <AlertTriangle size={16} color="#fbbf24" /> تغيير المورد وتفريغ الفاتورة؟
              </h3>
              <button type="button" className="df-modal-close" onClick={() => setPendingSupplierSwitch(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="df-modal-body">
              <p style={{ margin: 0 }}>
                تحتوي الفاتورة على <strong>{filledRows.length}</strong> بند من المورد الحالي. سيتم تفريغها عند التبديل.
              </p>
            </div>
            <div className="df-modal-footer">
              <button type="button" className="df-btn" onClick={() => setPendingSupplierSwitch(null)}>إلغاء</button>
              <button type="button" className="df-btn df-btn-danger" onClick={() => applySupplierChange(pendingSupplierSwitch)}>تأكيد التبديل</button>
            </div>
          </div>
        </div>
      )}

      {quickAddModal.open && (
        <div className="df-overlay">
          <div className="df-modal" style={{ maxWidth: 560 }}>
            <div className="df-panel-header">
              <h3 className="df-panel-title">
                <Plus size={16} color="#38bdf8" /> إضافة سريعة لصنف — {selectedSupplier?.name}
              </h3>
              <button type="button" className="df-modal-close" onClick={() => setQuickAddModal((p) => ({ ...p, open: false }))}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleQuickAddSubmit}>
              <div className="df-modal-body" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {barcodeConflict && (
                  <div className="df-alert df-alert-error" style={{ gridColumn: '1 / -1', margin: 0 }}>
                    <span>
                      تنبيه: الباركود مسجل مسبقاً للصنف <strong>{barcodeConflict.name}</strong> (المورد: {barcodeConflict.supplier_name || 'غير محدد'}).
                    </span>
                  </div>
                )}
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="df-label">اسم الصنف *</label>
                  <input className="df-input" value={quickAddModal.name} onChange={(e) => setQuickAddModal((p) => ({ ...p, name: e.target.value }))} required />
                </div>
                <div>
                  <label className="df-label">الباركود</label>
                  <input
                    className="df-input df-ltr"
                    value={quickAddModal.barcode}
                    onBlur={async (e) => setBarcodeConflict(await checkBarcodeBeforeAdd(e.target.value))}
                    onChange={(e) => setQuickAddModal((p) => ({ ...p, barcode: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="df-label">الوحدة</label>
                  <input className="df-input" value={quickAddModal.unit} onChange={(e) => setQuickAddModal((p) => ({ ...p, unit: e.target.value }))} />
                </div>
                <div>
                  <label className="df-label">التصنيف</label>
                  <select className="df-select" value={quickAddModal.category_id} onChange={(e) => setQuickAddModal((p) => ({ ...p, category_id: e.target.value }))}>
                    <option value="">-- بدون تصنيف --</option>
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="df-label">الماركة</label>
                  <select className="df-select" value={quickAddModal.brand_id} onChange={(e) => setQuickAddModal((p) => ({ ...p, brand_id: e.target.value }))}>
                    <option value="">-- بدون ماركة --</option>
                    {brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="df-label">سعر الشراء ({currency})</label>
                  <input type="number" step="any" min="0" className="df-input df-num" value={quickAddModal.cost_price} onChange={(e) => setQuickAddModal((p) => ({ ...p, cost_price: e.target.value }))} />
                </div>
                <div>
                  <label className="df-label">سعر البيع ({currency}) *</label>
                  <input type="number" step="any" min="0.01" className="df-input df-num" value={quickAddModal.sale_price} onChange={(e) => setQuickAddModal((p) => ({ ...p, sale_price: e.target.value }))} required />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="df-label">تاريخ الصلاحية (اختياري)</label>
                  <input type="date" className="df-input df-num" value={quickAddModal.expiry_date} onChange={(e) => setQuickAddModal((p) => ({ ...p, expiry_date: e.target.value }))} />
                </div>
              </div>
              <div className="df-modal-footer">
                <button type="button" className="df-btn" onClick={() => setQuickAddModal((p) => ({ ...p, open: false }))}>إلغاء</button>
                <button type="submit" className="df-btn df-btn-success" disabled={quickAddModal.saving || Boolean(barcodeConflict)}>
                  {quickAddModal.saving ? 'جاري الحفظ...' : 'حفظ وإضافة للفاتورة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
        <PurchaseReturnModal
          isOpen={showReturnModal}
          onClose={() => setShowReturnModal(false)}
          suppliers={suppliers}
          products={products}
          treasuries={treasuries}
          currency={currency}
          onSuccess={async (data) => {
            showMessage('success', data?.message || 'تم تسجيل مرتجع الشراء وتحديث المخزون بنجاح.');
            await loadData();
          }}
        />
    </div>
  );
  
}