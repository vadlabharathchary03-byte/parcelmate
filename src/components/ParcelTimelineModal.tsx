import React, { useState } from 'react';
import { X, Clock, UserCheck, Package, ShieldAlert, Image as ImageIcon } from 'lucide-react';
import type { Parcel } from '../../shared/types';
import { AlertBadge, StatusBadge } from './BrandHeaderControls';

export function ParcelTimelineModal({
  parcel,
  onClose,
}: {
  parcel: Parcel | null;
  onClose: () => void;
}) {
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  if (!parcel) return null;

  const activePhoto = parcel.photos[activePhotoIdx] || parcel.photos[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div className="pm-card max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--pm-border)] pb-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <h2 className="text-xl font-extrabold">{parcel.parcelCode}</h2>
              <StatusBadge status={parcel.status} />
              <AlertBadge level={parcel.alertLevel} hours={parcel.holdingHours} />
            </div>
            <p className="text-sm pm-text-muted mt-1">
              {parcel.courierCompany} · Tracking <span className="font-mono">{parcel.trackingNumber}</span> ·{' '}
              Flat <span className="font-semibold text-[var(--pm-text-primary)]">{parcel.flatNumber}</span> (
              {parcel.residentName})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 pm-text-muted hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Photos & Metadata */}
          <div className="space-y-4">
            <div className="rounded-2xl overflow-hidden border border-[var(--pm-border)] bg-black/40 aspect-[4/3] relative">
              {activePhoto ? (
                <>
                  <img
                    src={activePhoto.url}
                    alt={activePhoto.caption || parcel.parcelCode}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent p-3.5 text-xs text-white">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-[#FF6B00] font-semibold uppercase text-[10px]">
                        {activePhoto.photoType}
                      </span>
                      <span className="opacity-80">{new Date(activePhoto.createdAt).toLocaleString('en-IN')}</span>
                    </div>
                    <p className="mt-1 font-medium">{activePhoto.caption || activePhoto.fileName}</p>
                    <p className="text-[11px] text-white/75">
                      Uploaded by {activePhoto.uploadedByName} ({activePhoto.uploadedByRole})
                    </p>
                  </div>
                </>
              ) : (
                <div className="h-full flex flex-col items-center justify-center pm-text-muted text-sm gap-2">
                  <ImageIcon className="w-8 h-8 opacity-50" />
                  No parcel photograph uploaded
                </div>
              )}
            </div>

            {parcel.photos.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {parcel.photos.map((ph, idx) => (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                      idx === activePhotoIdx ? 'border-[#FF6B00]' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={ph.url} alt={ph.caption} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)]">
                <span className="pm-text-muted block">Current Custodian</span>
                <span className="font-semibold text-sm">{parcel.currentCustodian}</span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)]">
                <span className="pm-text-muted block">Condition & Weight</span>
                <span className="font-semibold text-sm">
                  {parcel.condition} · {parcel.parcelSize} ({parcel.weightKg} kg)
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)]">
                <span className="pm-text-muted block">Sender & Category</span>
                <span className="font-semibold text-sm">
                  {parcel.senderName} ({parcel.category})
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)]">
                <span className="pm-text-muted block">COD / Invoice</span>
                <span className="font-semibold text-sm">
                  {parcel.isCod ? `COD ₹${parcel.codAmount}` : 'Prepaid'} ·{' '}
                  {parcel.invoiceAttached ? 'Invoice Attached' : 'No Invoice'}
                </span>
              </div>
            </div>

            {parcel.eligibilityFlagReason && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Eligibility Policy Notice</span>
                  {parcel.eligibilityFlagReason}
                </div>
              </div>
            )}
          </div>

          {/* Tracking Timeline */}
          <div className="space-y-3">
            <h3 className="font-bold text-sm uppercase tracking-wider pm-text-muted flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#FF6B00]" /> Custody & Tracking Timeline
            </h3>
            <div className="space-y-4 relative before:absolute before:left-[15px] before:top-2 before:bottom-2 before:w-0.5 before:bg-[var(--pm-border)]">
              {(parcel.timeline || []).map((ev, i) => (
                <div key={ev.id} className="relative pl-10">
                  <div
                    className={`w-8 h-8 rounded-full absolute left-0 top-0 flex items-center justify-center border ${
                      i === (parcel.timeline?.length || 1) - 1
                        ? 'bg-[#FF6B00] border-[#FF6B00] text-white'
                        : 'bg-[var(--pm-bg-card)] border-[var(--pm-border)] text-[#FF9F43]'
                    }`}
                  >
                    {ev.status.includes('Delivered') || ev.status.includes('Collected') ? (
                      <UserCheck className="w-4 h-4" />
                    ) : (
                      <Package className="w-4 h-4" />
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-[var(--pm-bg-elevated)] border border-[var(--pm-border)] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{ev.status}</span>
                      <span className="text-[11px] pm-text-muted">
                        {new Date(ev.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-xs pm-text-muted">{ev.description}</p>
                    <p className="text-[11px] opacity-75">
                      By {ev.actorName} ({ev.actorRole.replace('_', ' ')})
                    </p>
                    {ev.notes && <p className="text-xs text-[#FF9F43] pt-0.5">Note: {ev.notes}</p>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
