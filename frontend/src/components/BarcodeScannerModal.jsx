import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, Search } from 'lucide-react';
import Modal from './Modal';

export default function BarcodeScannerModal({ open, onClose, onDetected }) {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const scannerRef = useRef(null);

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setManualCode('');
      setCameraError('');
    }
    return () => {
      stopCamera();
    };
  }, [open]);

  const startCamera = async () => {
    setCameraError('');
    try {
      const qr = new Html5Qrcode('ims-qr-reader');
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 150 } },
        (decodedText) => {
          stopCamera();
          onDetected(decodedText);
          onClose();
        },
        () => {}
      );
      setCameraActive(true);
    } catch (err) {
      setCameraError(
        err?.message || 'Camera unavailable or permission denied. Use USB/manual entry below.'
      );
      setCameraActive(false);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onDetected(manualCode.trim());
    onClose();
  };

  return (
    <Modal open={open} onClose={onClose} title="Barcode & QR Scanner">
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center">
          <div id="ims-qr-reader" className="mx-auto w-full max-w-xs overflow-hidden rounded-lg" />
          {!cameraActive && (
            <div className="py-4 space-y-3">
              <Camera className="w-10 h-10 text-slate-400 mx-auto" />
              <p className="text-sm text-slate-600">
                Scan product barcodes or generated QR labels with your webcam/phone camera.
              </p>
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                <Camera className="w-4 h-4" />
                Start Camera Scanner
              </button>
            </div>
          )}
          {cameraActive && (
            <button
              type="button"
              onClick={stopCamera}
              className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white"
            >
              Stop Camera
            </button>
          )}
          {cameraError && <p className="mt-2 text-xs text-amber-700 bg-amber-50 p-2 rounded">{cameraError}</p>}
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <Keyboard className="w-3.5 h-3.5" />
            USB Hardware Scanner / Manual Code
          </label>
          <div className="flex gap-2">
            <input
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Scan or type barcode / SKU (e.g. 890172511101)"
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
            >
              <Search className="w-4 h-4" />
              Lookup
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
