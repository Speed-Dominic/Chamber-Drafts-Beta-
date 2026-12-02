import React, { useEffect } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export type ChamberButtonVariant = 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger';
export type ChamberButtonSize = 'sm' | 'md';

interface ChamberButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChamberButtonVariant;
  size?: ChamberButtonSize;
  children: React.ReactNode;
}

const BUTTON_VARIANTS: Record<ChamberButtonVariant, string> = {
  primary:
    'bg-[#0A1628] dark:bg-[#C59B43] hover:bg-[#132644] dark:hover:bg-[#D4AE5D] text-white dark:text-black border border-transparent shadow-xs',
  gold:
    'bg-[#C59B43] hover:bg-[#D4AE5D] text-[#0A1628] border border-transparent font-semibold shadow-xs',
  secondary:
    'bg-white dark:bg-[#0D1119] hover:bg-slate-50 dark:hover:bg-[#151C28] text-slate-800 dark:text-slate-100 border border-slate-200 dark:border-[#232B3A]',
  ghost:
    'bg-transparent hover:bg-slate-100 dark:hover:bg-[#121722] text-slate-700 dark:text-slate-300 border border-transparent',
  danger:
    'bg-red-700 hover:bg-red-800 text-white border border-transparent dark:bg-red-600 dark:hover:bg-red-500',
};

const BUTTON_SIZES: Record<ChamberButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 min-h-[34px]',
  md: 'px-4 py-2 text-xs sm:text-[13px] gap-2 min-h-[38px]',
};

export const ChamberButton: React.FC<ChamberButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-medium rounded-lg transition-all duration-150 active:scale-[0.985] whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};

interface SurfaceCardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const PADDING_MAP: Record<NonNullable<SurfaceCardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
};

export const SurfaceCard: React.FC<SurfaceCardProps> = ({
  children,
  className = '',
  padding = 'md',
}) => {
  return (
    <section
      className={`bg-white dark:bg-[#07090D] border border-slate-200/90 dark:border-[#1B2230] rounded-xl ${PADDING_MAP[padding]} ${className}`}
    >
      {children}
    </section>
  );
};

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  action,
  className = '',
}) => {
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-[#0A1628] dark:text-slate-100 tracking-[-0.01em]">
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0 flex items-center gap-2">{action}</div>}
    </div>
  );
};

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
}) => {
  return (
    <div
      className={`text-center flex flex-col items-center justify-center ${
        compact ? 'py-7 px-4' : 'py-10 px-6'
      }`}
    >
      <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-[#0D1119] border border-slate-200 dark:border-[#1E2533] flex items-center justify-center text-slate-500 dark:text-slate-400 mb-3">
        <Icon className="w-5 h-5" />
      </div>
      <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</h4>
      <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

interface StatusNoticeProps {
  tone: 'info' | 'success' | 'warning' | 'error';
  message: string;
  onDismiss?: () => void;
  action?: React.ReactNode;
  className?: string;
}

const NOTICE_STYLES: Record<StatusNoticeProps['tone'], string> = {
  info: 'bg-slate-50 dark:bg-[#0D1119] border-slate-200 dark:border-[#232B3A] text-slate-800 dark:text-slate-200',
  success:
    'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50 text-emerald-900 dark:text-emerald-200',
  warning:
    'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/50 text-amber-950 dark:text-amber-200',
  error:
    'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-900/50 text-red-900 dark:text-red-200',
};

export const StatusNotice: React.FC<StatusNoticeProps> = ({
  tone,
  message,
  onDismiss,
  action,
  className = '',
}) => {
  const Icon =
    tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${NOTICE_STYLES[tone]} ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0 opacity-85" />
        <span className="leading-relaxed">{message}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notice"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 opacity-75 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
};

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'max-w-lg',
  children,
  footer,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`chamber-stage-enter w-full ${maxWidthClass} bg-white dark:bg-[#07090D] border border-slate-200 dark:border-[#232B3A] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]`}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#1B2230] flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-[#0A1628] dark:text-slate-100 truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#121722] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0E14] border-t border-slate-200 dark:border-[#1B2230] flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning' | 'primary';
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
}) => {
  return (
    <ModalShell
      open={open}
      onClose={busy ? () => {} : onCancel}
      title={title}
      maxWidthClass="max-w-md"
      footer={
        <>
          <ChamberButton variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </ChamberButton>
          <ChamberButton
            variant={tone === 'danger' ? 'danger' : tone === 'warning' ? 'gold' : 'primary'}
            size="sm"
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Working...' : confirmLabel}
          </ChamberButton>
        </>
      }
    >
      <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
        {description}
      </p>
    </ModalShell>
  );
};
