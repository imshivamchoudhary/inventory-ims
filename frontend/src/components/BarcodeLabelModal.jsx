import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import Modal from './Modal';

export default function BarcodeLabelModal({ product, onClose }) {
  const [qrUrl, setQrUrl] = useState('');

  useEffect(() => {
    if (!product) return;
    const payload = product.barcode || product.sku;
    QRCode.toDataURL(payload, { width: 180, margin: 1 })
      .then(setQrUrl)
      .catch(() => setQrUrl(''));
  }, [product]);

  if (!product) return null;

  return (
    <Modal open={Boolean(product)} onClose={onClose} title="Printable Barcode & QR Label">
      <div className="space-y-4">
        <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 bg-white text-center space-y-2">
          <div className="text-base font-bold text-slate-900">
            {product.name} {product.variant_label ? `(${product.variant_label})` : ''}
          </div>
          <div className="text-xs text-slate-500">SKU: {product.sku}</div>
          {qrUrl && <img src={qrUrl} alt="QR Label" className="mx-auto w-36 h-36" />}
          <div className="font-mono text-sm tracking-widest text-slate-800 bg-slate-100 inline-block px-3 py-1 rounded">
            *{product.barcode || product.sku}*
          </div>
          {product.default_sell_price > 0 && (
            <div className="text-sm font-semibold text-slate-700">
              MRP: ₹{product.default_sell_price.toFixed(2)} / {product.base_unit}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Printer className="w-4 h-4" />
            Print Label
          </button>
        </div>
      </div>
    </Modal>
  );
}
