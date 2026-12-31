import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import QRCode from 'qrcode';
import { Camera, QrCode, RefreshCw, Upload, X, Printer, CheckCircle2 } from 'lucide-react';
import { compressImageFileToBase64 } from '../lib/api';

export function CameraPhotoCapture({
  onCaptured,
  onClose,
}: {
  onCaptured: (dataUrl: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [camError, setCamError] = useState<string | null>(null);

  const startCamera = async () => {
    setCamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch {
      setCamError('Camera unavailable or permission denied. You can upload a photo from your device below.');
    }
  };

  useEffect(() => {
    void startCamera();
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const snapPhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 800;
    canvas.height = video.videoHeight || 600;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setPreview(canvas.toDataURL('image/jpeg', 0.85));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImageFileToBase64(file);
    setPreview(compressed);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="pm-card max-w-lg w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Camera className="w-5 h-5 text-[#FF6B00]" /> Parcel Camera Capture
          </h3>
          <button type="button" onClick={onClose} className="pm-text-muted hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl overflow-hidden bg-black aspect-[4/3] relative flex items-center justify-center border border-[var(--pm-border)]">
          {preview ? (
            <img src={preview} alt="Captured parcel" className="w-full h-full object-cover" />
          ) : camError ? (
            <div className="p-6 text-center space-y-3">
              <p className="text-sm text-amber-400">{camError}</p>
            </div>
          ) : (
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-sm font-semibold cursor-pointer hover:border-[#FF6B00]/60 flex items-center gap-2">
            <Upload className="w-4 h-4" />
            Upload Photo
            <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} />
          </label>

          <div className="flex gap-2">
            {preview ? (
              <>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-sm font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className="w-4 h-4" /> Retake
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCaptured(preview);
                    onClose();
                  }}
                  className="px-4 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white text-sm font-semibold flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" /> Use Photo
                </button>
              </>
            ) : (
              !camError && (
                <button
                  type="button"
                  onClick={snapPhoto}
                  className="px-5 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white text-sm font-semibold flex items-center gap-1.5"
                >
                  <Camera className="w-4 h-4" /> Snap Photo
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function QrScannerModal({
  open,
  title = 'Scan Parcel or Pickup QR Code',
  onDetected,
  onClose,
}: {
  open: boolean;
  title?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [camStatus, setCamStatus] = useState<'starting' | 'active' | 'unavailable'>('starting');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let rafId = 0;

    async function init() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCamStatus('active');

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const scanLoop = () => {
          if (cancelled || !videoRef.current || !ctx) return;
          const v = videoRef.current;
          if (v.readyState === v.HAVE_ENOUGH_DATA) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height);
            if (decoded?.data) {
              onDetected(decoded.data);
              onClose();
              return;
            }
          }
          rafId = requestAnimationFrame(scanLoop);
        };
        rafId = requestAnimationFrame(scanLoop);
      } catch {
        setCamStatus('unavailable');
      }
    }

    void init();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, [open, onDetected, onClose]);

  const scanUploadedQrImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(data.data, data.width, data.height);
        if (decoded?.data) {
          onDetected(decoded.data);
          onClose();
        } else {
          alert('No readable QR code found in that image.');
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="pm-card max-w-md w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <QrCode className="w-5 h-5 text-[#FF6B00]" /> {title}
          </h3>
          <button type="button" onClick={onClose} className="pm-text-muted hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-xl overflow-hidden bg-black aspect-square relative flex items-center justify-center border border-[var(--pm-border)]">
          {camStatus === 'unavailable' ? (
            <div className="p-6 text-center space-y-2">
              <QrCode className="w-10 h-10 mx-auto text-[#FF6B00] opacity-80" />
              <p className="text-sm pm-text-muted">
                Camera unavailable. Upload a QR screenshot or enter the Parcel ID / QR token below.
              </p>
            </div>
          ) : (
            <>
              <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
              <div className="absolute inset-8 border-2 border-[#FF6B00]/80 rounded-2xl pointer-events-none" />
            </>
          )}
        </div>

        <div className="space-y-2.5">
          <label className="w-full px-3.5 py-2 rounded-xl border border-[var(--pm-border)] text-sm font-semibold cursor-pointer hover:border-[#FF6B00]/60 flex items-center justify-center gap-2">
            <Upload className="w-4 h-4" /> Scan QR from Image File
            <input type="file" accept="image/*" className="hidden" onChange={scanUploadedQrImage} />
          </label>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualCode.trim()) return;
              onDetected(manualCode.trim());
              onClose();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Or enter Parcel ID (e.g. PM-10025)"
              className="pm-input flex-1 px-3.5 py-2 rounded-xl text-sm"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white text-sm font-semibold"
            >
              Lookup
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function PrintableQrLabelModal({
  parcel,
  onClose,
}: {
  parcel: {
    parcelCode: string;
    qrToken: string;
    flatNumber: string;
    towerName: string;
    residentName: string;
    courierCompany: string;
    storageLocation: string;
  } | null;
  onClose: () => void;
}) {
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    if (!parcel) return;
    void QRCode.toDataURL(parcel.qrToken, { width: 220, margin: 1 }).then(setQrUrl);
  }, [parcel]);

  if (!parcel) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="pm-card max-w-sm w-full p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold">Printable Parcel QR Label</h3>
          <button type="button" onClick={onClose}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div id="pm-printable-label" className="bg-white text-black p-5 rounded-xl border border-slate-300 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2">
            <span className="font-extrabold text-base">ParcelMate</span>
            <span className="text-xs font-bold px-2 py-0.5 rounded bg-orange-100 text-orange-800">
              {parcel.storageLocation}
            </span>
          </div>
          <div className="flex items-center gap-4">
            {qrUrl && <img src={qrUrl} alt={parcel.parcelCode} className="w-28 h-28 shrink-0" />}
            <div className="space-y-1 text-xs">
              <p className="font-extrabold text-base">{parcel.parcelCode}</p>
              <p className="font-bold text-sm">Flat {parcel.flatNumber}</p>
              <p className="text-slate-600">{parcel.towerName}</p>
              <p className="font-semibold">{parcel.residentName}</p>
              <p className="text-slate-500">{parcel.courierCompany}</p>
            </div>
          </div>
          <p className="text-[10px] font-mono text-slate-500 break-all">{parcel.qrToken}</p>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="w-full py-2.5 rounded-xl bg-[#FF6B00] hover:bg-[#e86000] text-white font-semibold flex items-center justify-center gap-2"
        >
          <Printer className="w-4 h-4" /> Print Label
        </button>
      </div>
    </div>
  );
}
