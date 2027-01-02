import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';

export function SplashIntro() {
  const [phase, setPhase] = useState<'enter' | 'exit' | 'done'>(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return 'done';
    }
    return 'enter';
  });
  const { t } = useI18n();

  useEffect(() => {
    if (phase !== 'enter') return;
    const exitTimer = window.setTimeout(() => setPhase('exit'), 2600);
    const doneTimer = window.setTimeout(() => setPhase('done'), 3200);
    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
    };
  }, [phase]);

  if (phase === 'done') return null;

  return (
    <div
      role="status"
      aria-label="ParcelMate loading"
      onClick={() => setPhase('exit')}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0B0B0B] text-white select-none transition-all duration-[600ms] ${
        phase === 'exit' ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Subtle burnt-orange ambient glow */}
      <div
        className="absolute w-80 h-80 rounded-full blur-3xl pointer-events-none pm-splash-glow"
        style={{
          background: 'radial-gradient(circle, rgba(255,107,0,0.28) 0%, rgba(255,159,67,0.06) 55%, transparent 75%)',
        }}
      />

      <div className="relative flex flex-col items-center gap-5 px-6 text-center">
        {/* Animated ParcelMate Box Icon */}
        <div className="relative flex items-center justify-center pm-splash-logo">
          <div className="absolute -inset-3 rounded-3xl border border-[#FF6B00]/30 pm-splash-ring" />
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-[#FF6B00] to-[#FF9F43] flex items-center justify-center shadow-[0_14px_45px_-8px_rgba(255,107,0,0.65)]">
            <Package className="w-10 h-10 text-white" strokeWidth={2.2} />
          </div>
        </div>

        {/* Brand Title & Tagline Reveal */}
        <div className="space-y-2 overflow-hidden">
          <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight pm-splash-title">
            Parcel<span className="text-[#FF6B00]">Mate</span>
          </h1>
          <p className="text-xs sm:text-sm font-medium tracking-widest uppercase text-[#B5B5B5] pm-splash-sub">
            {t('tagline')}
          </p>
        </div>

        {/* Sleek Orange Progress Sweep */}
        <div className="w-44 h-1 rounded-full bg-white/10 overflow-hidden mt-1">
          <div className="h-full rounded-full bg-gradient-to-r from-[#FF6B00] to-[#FF9F43] pm-splash-bar" />
        </div>
      </div>
    </div>
  );
}
