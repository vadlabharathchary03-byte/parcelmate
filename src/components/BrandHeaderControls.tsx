import React from 'react';
import { Moon, Sun, Globe, Package, X, AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import type { AlertLevel, ParcelStatus } from '../../shared/types';

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FF6B00] to-[#FF9F43] flex items-center justify-center shadow-orange-sm shrink-0">
        <Package className="w-5 h-5 text-white" strokeWidth={2.2} />
      </div>
      {!compact && (
        <div className="leading-tight">
          <span className="font-extrabold text-lg tracking-tight">
            Parcel<span className="text-[#FF6B00]">Mate</span>
          </span>
          <span className="block text-[10px] font-medium pm-text-muted tracking-wide uppercase">
            Smart Society Hub
          </span>
        </div>
      )}
    </div>
  );
}

export function LanguageSwitch({ compact = false }: { compact?: boolean }) {
  const { lang } = useI18n();
  const { updateLanguage } = useAuth();

  return (
    <div
      className="inline-flex items-center rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] p-0.5 text-xs font-semibold"
      role="group"
      aria-label="Language switcher"
    >
      <button
        type="button"
        onClick={() => void updateLanguage('en')}
        className={`px-2.5 py-1.5 rounded-lg transition-colors flex items-center gap-1 ${
          lang === 'en'
            ? 'bg-[#FF6B00] text-white'
            : 'pm-text-muted hover:text-[var(--pm-text-primary)]'
        }`}
      >
        {!compact && <Globe className="w-3.5 h-3.5" />}
        EN
      </button>
      <button
        type="button"
        onClick={() => void updateLanguage('hi')}
        className={`px-2.5 py-1.5 rounded-lg transition-colors font-devanagari ${
          lang === 'hi'
            ? 'bg-[#FF6B00] text-white'
            : 'pm-text-muted hover:text-[var(--pm-text-primary)]'
        }`}
      >
        हिंदी
      </button>
    </div>
  );
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label="Toggle theme"
      className="p-2 rounded-xl border border-[var(--pm-border)] bg-[var(--pm-bg-elevated)] hover:border-[#FF6B00]/60 transition-colors"
    >
      {theme === 'dark' ? (
        <Sun className="w-4 h-4 text-[#FF9F43]" />
      ) : (
        <Moon className="w-4 h-4 text-slate-700" />
      )}
    </button>
  );
}

export function StatusBadge({ status }: { status: ParcelStatus }) {
  const { tStatus } = useI18n();
  let cls = 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30';
  if (status === 'Delivered' || status === 'Self Collected') {
    cls = 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30';
  } else if (status === 'Out for Delivery' || status === 'Collected by Delivery Staff') {
    cls = 'bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/30';
  } else if (status === 'Delivery Scheduled' || status === 'Assigned to Staff' || status === 'Self Pickup Selected') {
    cls = 'bg-orange-500/15 text-orange-700 dark:text-[#FF9F43] border-orange-500/30';
  } else if (status === 'Awaiting Resident Action' || status === 'Received at Gate' || status === 'Registered') {
    cls = 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30';
  } else if (status === 'Unclaimed' || status === 'Damaged' || status === 'Delivery Failed') {
    cls = 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30';
  } else if (status === 'Rescheduling Required' || status === 'Under Review') {
    cls = 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/30';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${cls}`}>
      {tStatus(status)}
    </span>
  );
}

export function AlertBadge({ level, hours }: { level: AlertLevel; hours: number }) {
  const map: Record<AlertLevel, { label: string; cls: string }> = {
    green: { label: `${hours}h · Normal`, cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' },
    yellow: { label: `${hours}h · Reminder Due`, cls: 'bg-yellow-500/15 text-yellow-700 dark:text-yellow-400 border-yellow-500/30' },
    orange: { label: `${hours}h · Deadline Near`, cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30' },
    red: { label: `${hours}h · Overdue`, cls: 'bg-red-500/15 text-red-700 dark:text-red-400 border-red-500/30' },
  };
  const cfg = map[level];
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function SkeletonCard() {
  return (
    <div className="pm-card p-5 animate-pulse space-y-3">
      <div className="h-40 rounded-xl bg-black/5 dark:bg-white/5" />
      <div className="h-4 w-2/3 rounded bg-black/10 dark:bg-white/10" />
      <div className="h-3 w-1/2 rounded bg-black/5 dark:bg-white/5" />
    </div>
  );
}

export function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="pm-card max-w-md w-full p-6 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className={`p-2 rounded-xl ${danger ? 'bg-red-500/15 text-red-400' : 'bg-[#FF6B00]/15 text-[#FF6B00]'}`}>
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold">{title}</h3>
          </div>
          <button type="button" onClick={onClose} className="pm-text-muted hover:text-[var(--pm-text-primary)]">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm pm-text-muted leading-relaxed">{message}</p>
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold border border-[var(--pm-border)] hover:bg-[var(--pm-bg-elevated)]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className={`px-4 py-2 rounded-xl text-sm font-semibold text-white ${
              danger ? 'bg-red-600 hover:bg-red-500' : 'bg-[#FF6B00] hover:bg-[#e86000]'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ToastNotice({
  notice,
  onDismiss,
}: {
  notice: { type: 'success' | 'error' | 'info'; text: string } | null;
  onDismiss: () => void;
}) {
  if (!notice) return null;
  const styles =
    notice.type === 'error'
      ? 'border-red-500/40 bg-red-950/90 text-red-100'
      : notice.type === 'success'
      ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
      : 'border-[#FF6B00]/40 bg-[#1C1C1C] text-white';

  const Icon =
    notice.type === 'error' ? AlertTriangle : notice.type === 'success' ? CheckCircle2 : Info;

  return (
    <div className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl border shadow-2xl flex items-center gap-3 animate-fade-up ${styles}`}>
      <Icon className="w-5 h-5 shrink-0 text-[#FF9F43]" />
      <p className="text-sm font-medium flex-1">{notice.text}</p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss message">
        <X className="w-4 h-4 opacity-70 hover:opacity-100" />
      </button>
    </div>
  );
}
