import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { X, Printer } from 'lucide-react';

export default function BarcodeModal({ product, onClose }) {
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

    let labelsHtml = '';
    for (let i = 0; i < count; i++) {
      labelsHtml += `
        <div class="label">
          <div class="name">${product.name}</div>
          ${svgHtml}
          ${showPrice ? `<div class="price">${Number(finalPrice).toFixed(2)} ج.م</div>` : ''}
        </div>
      `;
    }

    const win = window.open('', '_blank', 'width=600,height=600');
    win.document.write(`
      <!doctype html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="UTF-8" />
        <title>طباعة باركود - ${product.name}</title>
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
    <div
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '16px',
      }}
    >
      <div className="card" style={{ width: '100%', maxWidth: '420px', margin: 0 }}>
        <div className="card-header">
          <h3 style={{ margin: 0 }}>طباعة ملصق الباركود</h3>
          <button className="btn btn-light" onClick={onClose}><X size={16} /></button>
        </div>

        {/* معاينة الاستيكر */}
        <div style={{ border: '1px dashed #94a3b8', borderRadius: '8px', padding: '16px', textAlign: 'center', background: '#fff', marginBottom: '16px' }}>
          <div style={{ fontWeight: 700, marginBottom: '6px' }}>{product.name}</div>
          <svg ref={svgRef}></svg>
          {showPrice && (
            <div style={{ fontWeight: 700, fontSize: '16px', marginTop: '4px', color: '#0f172a' }}>
              {Number(finalPrice).toFixed(2)} ج.م
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '4px', fontWeight: 600 }}>عدد الملصقات للطباعة</label>
            <input
              className="input"
              type="number"
              min="1"
              max="100"
              style={{ width: '100%' }}
              value={copies}
              onChange={(e) => setCopies(e.target.value)}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
            <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
            <span>إظهار السعر على الملصق</span>
          </label>

          <button className="btn btn-primary" style={{ justifyContent: 'center' }} onClick={handlePrint}>
            <Printer size={16} /> طباعة الملصقات ({copies})
          </button>
        </div>
      </div>
    </div>
  );
}