import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { X, Printer } from 'lucide-react';
import { escapeHtml, formatMoney } from '../utils/format';

export default function BarcodeModal({ product, onClose, currency = 'ج.م' }) {
  const svgRef = useRef(null);
  const [copies, setCopies] = useState(1);
  const [showPrice, setShowPrice] = useState(true);

  const codeValue = product.barcode || `PRD-${product.id}`;
  const finalPrice = product.discount_price || product.sale_price;

  useEffect(() => {
    if (svgRef.current) {
      try {
        JsBarcode(svgRef.current, codeValue, {
          format: 'CODE128',
          width: 2,
          height: 50,
          displayValue: true,
          fontSize: 13,
          margin: 4,
        });
      } catch {
        // تجاهل الأخطاء إذا كان الرمز غير مدعوم
      }
    }
  }, [codeValue]);

  const handlePrint = () => {
    const svgHtml = svgRef.current ? svgRef.current.outerHTML : '';
    const count = Math.max(1, Math.min(100, Number(copies) || 1));
    const safeName = escapeHtml(product.name);
    const priceText = escapeHtml(formatMoney(finalPrice, currency));

    let labelsHtml = '';
    for (let i = 0; i < count; i++) {
      labelsHtml += `
        <div class="label">
          <div class="name">${safeName}</div>
          ${svgHtml}
          ${showPrice ? `<div class="price">${priceText}</div>` : ''}
        </div>
      `;
    }

    const win = window.open('', '_blank', 'width=600,height=600');
    if (!win) return;

    win.document.write(`
      <!doctype html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8" />
        <title>طباعة باركود - ${safeName}</title>
        <style>
          body { font-family: Arial, sans-serif; margin: 10px; display: flex; flex-wrap: wrap; gap: 10px; }
          .label {
            width: 50mm; padding: 6px; border: 1px dashed #ccc; text-align: center;
            page-break-inside: avoid; display: flex; flex-direction: column; align-items: center;
          }
          .name { font-size: 12px; font-weight: bold; margin-bottom: 4px; }
          .price { font-size: 13px; font-weight: bold; margin-top: 2px; }
          svg { max-width: 100%; height: auto; }
          @media print { .label { border: none; } }
        </style>
      </head>
      <body>
        ${labelsHtml}
        <script>window.onload = () => { window.print(); window.close(); };</script>
      </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="df-overlay" style={{ zIndex: 1200 }}>
      <div className="df-modal" style={{ maxWidth: 420 }}>
        <div className="df-panel-header">
          <h3 className="df-panel-title">طباعة ملصق الباركود</h3>
          <button type="button" className="df-modal-close" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="df-modal-body">
          <div
            style={{
              border: '1px dashed #94a3b8',
              borderRadius: 8,
              padding: 16,
              textAlign: 'center',
              background: '#fff',
            }}
          >
            <div style={{ fontWeight: 700, marginBottom: 6 }}>{product.name}</div>
            <svg ref={svgRef} />
            {showPrice && (
              <div style={{ fontWeight: 700, fontSize: 16, marginTop: 4, color: '#0f172a' }}>
                {formatMoney(finalPrice, currency)}
              </div>
            )}
          </div>

          <div>
            <label className="df-label">عدد الملصقات للطباعة</label>
            <input
              className="df-input df-num"
              type="number"
              min="1"
              max="100"
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={showPrice}
              onChange={(e) => setShowPrice(e.target.checked)}
            />
            <span>إظهار السعر على الملصق</span>
          </label>
        </div>

        <div className="df-modal-footer">
          <button type="button" className="df-btn" onClick={onClose}>
            إغلاق
          </button>
          <button type="button" className="df-btn df-btn-primary" onClick={handlePrint}>
            <Printer size={16} /> طباعة الملصقات ({copies})
          </button>
        </div>
      </div>
    </div>
  );
}
