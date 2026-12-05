import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { CHAMBER_DURATION, CHAMBER_EASE } from './ChamberMotion';

export {
  CHAMBER_EASE,
  CHAMBER_DURATION,
  ChamberAccordion,
  ChamberPageTransition,
  ChamberProgressBar,
  ChamberRevealSection,
  ChamberScrollTopButton,
  ChamberStaggerItem,
  ChamberStaggerList,
  ChamberToastViewport,
} from './ChamberMotion';
export type { ChamberToastItem } from './ChamberMotion';

export type ChamberButtonVariant =
  | 'primary'
  | 'gold'
  | 'secondary'
  | 'ghost'
  | 'danger'
  | 'translucent';
export type ChamberButtonSize = 'sm' | 'md';

interface ChamberButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ChamberButtonVariant;
  size?: ChamberButtonSize;
  pill?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

const BUTTON_VARIANTS: Record<ChamberButtonVariant, string> = {
  primary:
    'bg-[#0A1628] dark:bg-[#1677FF] hover:bg-[#132644] dark:hover:bg-[#2B85FF] text-white border border-transparent dark:border-[#3B82F6]/30 shadow-xs dark:shadow-[0_2px_12px_-2px_rgba(22,119,255,0.35)] hover:shadow-[0_6px_18px_-4px_rgba(125,211,252,0.38)] dark:hover:shadow-[0_6px_20px_-4px_rgba(125,211,252,0.32)]',
  gold:
    'bg-[#C59B43] hover:bg-[#D4AE5D] text-[#0A1628] dark:bg-[#1677FF] dark:hover:bg-[#2B85FF] dark:text-white border border-transparent font-semibold shadow-xs dark:shadow-[0_2px_12px_-2px_rgba(22,119,255,0.35)] hover:shadow-[0_6px_18px_-4px_rgba(125,211,252,0.35)] dark:hover:shadow-[0_6px_20px_-4px_rgba(125,211,252,0.32)]',
  secondary:
    'bg-white dark:bg-[#101010] hover:bg-slate-50 dark:hover:bg-[#16181E] text-slate-800 dark:text-white border border-slate-200 dark:border-[#20232B] hover:border-[#7DD3FC]/80 dark:hover:border-[#7DD3FC]/55 hover:shadow-[0_4px_14px_-4px_rgba(125,211,252,0.28)] dark:hover:shadow-[0_4px_16px_-4px_rgba(125,211,252,0.22)]',
  ghost:
    'bg-transparent hover:bg-slate-100/90 dark:hover:bg-[#101010] text-slate-700 dark:text-[#A1A1AA] dark:hover:text-white border border-transparent hover:border-[#7DD3FC]/40 dark:hover:border-[#7DD3FC]/30',
  danger:
    'bg-red-700 hover:bg-red-800 text-white border border-transparent dark:bg-red-600 dark:hover:bg-red-500 hover:shadow-[0_6px_16px_-4px_rgba(239,68,68,0.35)]',
  translucent:
    'bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/80 dark:hover:bg-[#16181E] text-white border border-white/25 dark:border-[#2A303D] hover:border-[#7DD3FC]/65 dark:hover:border-[#7DD3FC]/55 backdrop-blur-xs hover:shadow-[0_6px_18px_-4px_rgba(125,211,252,0.28)]',
};

const BUTTON_SIZES: Record<ChamberButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs gap-1.5 min-h-[34px]',
  md: 'px-4 py-2 text-xs sm:text-[13px] gap-2 min-h-[38px]',
};

export const ChamberButton: React.FC<ChamberButtonProps> = ({
  variant = 'secondary',
  size = 'md',
  pill = false,
  icon,
  className = '',
  type = 'button',
  children,
  ...rest
}) => {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-medium ${
        pill ? 'rounded-full' : 'rounded-xl'
      } transition-[transform,box-shadow,background-color,border-color,color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] active:translate-y-0 whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...rest}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      {children}
    </button>
  );
};

export type ChamberBadgeTone =
  | 'neutral'
  | 'info'
  | 'blue'
  | 'success'
  | 'green'
  | 'warning'
  | 'amber'
  | 'purple'
  | 'gold'
  | 'danger';

interface ChamberBadgeProps {
  tone?: ChamberBadgeTone;
  size?: 'xs' | 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
}

const BADGE_TONES: Record<ChamberBadgeTone, string> = {
  neutral:
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-[#101010] dark:text-[#A1A1AA] dark:border-[#20232B]',
  info:
    'bg-blue-50 text-[#1D4ED8] border-blue-200 dark:bg-[#1677FF]/15 dark:text-[#60A5FA] dark:border-[#1677FF]/35',
  blue:
    'bg-blue-50 text-[#1D4ED8] border-blue-200 dark:bg-[#1677FF]/15 dark:text-[#60A5FA] dark:border-[#1677FF]/35',
  success:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#16A34A]/15 dark:text-emerald-300 dark:border-[#16A34A]/35',
  green:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-[#16A34A]/15 dark:text-emerald-300 dark:border-[#16A34A]/35',
  warning:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-[#F59E0B]/15 dark:text-amber-300 dark:border-[#F59E0B]/35',
  amber:
    'bg-amber-50 text-amber-800 border-amber-200 dark:bg-[#F59E0B]/15 dark:text-amber-300 dark:border-[#F59E0B]/35',
  purple:
    'bg-purple-50 text-purple-700 border-purple-200 dark:bg-[#9333EA]/15 dark:text-purple-300 dark:border-[#9333EA]/35',
  gold:
    'bg-[#C59B43]/15 text-[#7A5B14] border-[#C59B43]/40 dark:bg-[#1677FF]/15 dark:text-[#60A5FA] dark:border-[#1677FF]/35',
  danger:
    'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35',
};

export const ChamberBadge: React.FC<ChamberBadgeProps> = ({
  tone = 'neutral',
  size = 'sm',
  children,
  className = '',
}) => {
  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[10px]'
      : size === 'sm'
      ? 'px-2 py-0.5 text-[11px]'
      : 'px-2.5 py-0.5 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-sans font-medium leading-tight whitespace-nowrap ${sizeClass} ${BADGE_TONES[tone]} ${className}`}
    >
      {children}
    </span>
  );
};

interface ChamberInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  inputSize?: 'sm' | 'md';
  hasError?: boolean;
  leftIcon?: React.ReactNode;
  containerClassName?: string;
  floatingLabel?: string;
}

export const ChamberInput = React.forwardRef<HTMLInputElement, ChamberInputProps>(
  (
    {
      inputSize = 'md',
      hasError = false,
      leftIcon,
      floatingLabel,
      className = '',
      containerClassName = '',
      value,
      defaultValue,
      onFocus,
      onBlur,
      ...rest
    },
    ref
  ) => {
    const [focused, setFocused] = useState(false);
    const hasValue =
      (value !== undefined && String(value).length > 0) ||
      (defaultValue !== undefined && String(defaultValue).length > 0);
    const isFloated = focused || hasValue;

    const baseControl = `w-full rounded-xl border bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] transition-[border-color,box-shadow,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none ${
      hasError
        ? 'border-red-500 dark:border-red-500 focus:border-red-600 dark:focus:border-red-400 focus:shadow-[0_0_0_3px_rgba(239,68,68,0.16)]'
        : 'border-slate-300 dark:border-[#20232B] focus:border-[#7DD3FC] dark:focus:border-[#7DD3FC] focus:shadow-[0_0_0_3px_rgba(125,211,252,0.22)] dark:focus:shadow-[0_0_0_3px_rgba(125,211,252,0.16)]'
    } ${
      floatingLabel
        ? 'min-h-[44px] pt-4 pb-1.5 text-[13px]'
        : inputSize === 'sm'
          ? 'min-h-[34px] py-1.5 text-xs'
          : 'min-h-[38px] py-2 text-[13px]'
    }`;

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(true);
      onFocus?.(e);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
      setFocused(false);
      onBlur?.(e);
    };

    if (floatingLabel) {
      return (
        <div className={`relative ${containerClassName}`}>
          {leftIcon && (
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#71717A] flex items-center">
              {leftIcon}
            </span>
          )}
          <input
            ref={ref}
            value={value}
            defaultValue={defaultValue}
            onFocus={handleFocus}
            onBlur={handleBlur}
            className={`${baseControl} ${leftIcon ? 'pl-9 pr-3' : 'px-3'} ${className}`}
            {...rest}
          />
          <span
            className={`pointer-events-none absolute transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              leftIcon ? 'left-9' : 'left-3'
            } ${
              isFloated
                ? 'top-1 text-[10px] font-semibold text-[#0284C7] dark:text-[#7DD3FC]'
                : 'top-1/2 -translate-y-1/2 text-xs text-slate-400 dark:text-[#71717A]'
            }`}
          >
            {floatingLabel}
          </span>
        </div>
      );
    }

    if (leftIcon) {
      return (
        <div className={`relative ${containerClassName}`}>
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-[#71717A] flex items-center">
            {leftIcon}
          </span>
          <input
            ref={ref}
            value={value}
            defaultValue={defaultValue}
            onFocus={handleFocus}
            onBlur={handleBlur}
            className={`${baseControl} pl-9 pr-3 ${className}`}
            {...rest}
          />
        </div>
      );
    }

    return (
      <input
        ref={ref}
        value={value}
        defaultValue={defaultValue}
        onFocus={handleFocus}
        onBlur={handleBlur}
        className={`${baseControl} px-3 ${className}`}
        {...rest}
      />
    );
  }
);
ChamberInput.displayName = 'ChamberInput';

interface ChamberSelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  selectSize?: 'sm' | 'md';
  hasError?: boolean;
}

export const ChamberSelect = React.forwardRef<HTMLSelectElement, ChamberSelectProps>(
  ({ selectSize = 'md', hasError = false, className = '', children, ...rest }, ref) => {
    return (
      <select
        ref={ref}
        className={`w-full rounded-xl border bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white transition-[border-color,box-shadow,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none px-3 ${
          hasError
            ? 'border-red-500 dark:border-red-500 focus:border-red-600 dark:focus:border-red-400 focus:shadow-[0_0_0_3px_rgba(239,68,68,0.16)]'
            : 'border-slate-300 dark:border-[#20232B] focus:border-[#7DD3FC] dark:focus:border-[#7DD3FC] focus:shadow-[0_0_0_3px_rgba(125,211,252,0.22)] dark:focus:shadow-[0_0_0_3px_rgba(125,211,252,0.16)]'
        } ${
          selectSize === 'sm' ? 'min-h-[34px] py-1.5 text-xs' : 'min-h-[38px] py-2 text-[13px]'
        } ${className}`}
        {...rest}
      >
        {children}
      </select>
    );
  }
);
ChamberSelect.displayName = 'ChamberSelect';

interface ChamberTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  hasError?: boolean;
  floatingLabel?: string;
  containerClassName?: string;
}

export const ChamberTextarea = React.forwardRef<HTMLTextAreaElement, ChamberTextareaProps>(
  (
    {
      hasError = false,
      floatingLabel,
      containerClassName = '',
      className = '',
      value,
      defaultValue,
      onFocus,
      onBlur,
      ...rest
    },
    ref
  ) => {
    const [focused, setFocused] = useState(false);
    const hasValue =
      (value !== undefined && String(value).length > 0) ||
      (defaultValue !== undefined && String(defaultValue).length > 0);
    const isFloated = focused || hasValue;

    const baseClasses = `w-full rounded-xl border bg-white dark:bg-[#0B0B0B] text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#71717A] transition-[border-color,box-shadow,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] focus:outline-none px-3 ${
      floatingLabel ? 'pt-5 pb-2' : 'py-2'
    } text-[13px] ${
      hasError
        ? 'border-red-500 dark:border-red-500 focus:border-red-600 dark:focus:border-red-400 focus:shadow-[0_0_0_3px_rgba(239,68,68,0.16)]'
        : 'border-slate-300 dark:border-[#20232B] focus:border-[#7DD3FC] dark:focus:border-[#7DD3FC] focus:shadow-[0_0_0_3px_rgba(125,211,252,0.22)] dark:focus:shadow-[0_0_0_3px_rgba(125,211,252,0.16)]'
    } ${className}`;

    if (floatingLabel) {
      return (
        <div className={`relative ${containerClassName}`}>
          <textarea
            ref={ref}
            value={value}
            defaultValue={defaultValue}
            onFocus={(e) => {
              setFocused(true);
              onFocus?.(e);
            }}
            onBlur={(e) => {
              setFocused(false);
              onBlur?.(e);
            }}
            className={baseClasses}
            {...rest}
          />
          <span
            className={`pointer-events-none absolute left-3 transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              isFloated
                ? 'top-1.5 text-[10px] font-semibold text-[#0284C7] dark:text-[#7DD3FC]'
                : 'top-3 text-xs text-slate-400 dark:text-[#71717A]'
            }`}
          >
            {floatingLabel}
          </span>
        </div>
      );
    }

    return (
      <textarea
        ref={ref}
        value={value}
        defaultValue={defaultValue}
        onFocus={onFocus}
        onBlur={onBlur}
        className={baseClasses}
        {...rest}
      />
    );
  }
);
ChamberTextarea.displayName = 'ChamberTextarea';

interface ChamberTableProps {
  children: React.ReactNode;
  className?: string;
}

export const ChamberTable: React.FC<ChamberTableProps> = ({ children, className = '' }) => {
  return (
    <div
      className={`overflow-x-auto rounded-xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] ${className}`}
    >
      {children}
    </div>
  );
};

interface ChamberSkeletonProps {
  className?: string;
}

export const ChamberSkeleton: React.FC<ChamberSkeletonProps> = ({ className = 'h-4 w-full' }) => {
  return (
    <div
      aria-hidden="true"
      className={`chamber-skeleton-shimmer rounded-xl bg-slate-200/75 dark:bg-[#11151E] border border-slate-200/50 dark:border-[#1E293B]/60 ${className}`}
    />
  );
};

interface SurfaceCardProps {
  children: React.ReactNode;
  className?: string;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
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
  interactive = false,
}) => {
  return (
    <section
      className={`bg-white dark:bg-[#080808] border border-slate-200/90 dark:border-[#20232B] rounded-2xl shadow-[0_1px_2px_rgba(10,22,40,0.03)] dark:shadow-none ${
        interactive ? 'chamber-card-interactive' : ''
      } ${PADDING_MAP[padding]} ${className}`}
    >
      {children}
    </section>
  );
};

interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  rightSlot?: React.ReactNode;
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  action,
  rightSlot,
  className = '',
}) => {
  const resolvedAction = action ?? rightSlot;
  return (
    <div className={`flex flex-wrap items-start justify-between gap-3 ${className}`}>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white tracking-[-0.01em]">
          {title}
        </h3>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">{subtitle}</p>
        )}
      </div>
      {resolvedAction && <div className="shrink-0 flex items-center gap-2">{resolvedAction}</div>}
    </div>
  );
};

interface EmptyStateProps {
  icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  compact = false,
}) => {
  let renderedIcon: React.ReactNode = null;
  if (icon) {
    if (React.isValidElement(icon)) {
      renderedIcon = icon;
    } else {
      const IconComp = icon as React.ComponentType<{ className?: string }>;
      renderedIcon = <IconComp className="w-5 h-5" />;
    }
  }

  return (
    <div
      className={`text-center flex flex-col items-center justify-center ${
        compact ? 'py-7 px-4' : 'py-10 px-6'
      }`}
    >
      {renderedIcon && (
        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] flex items-center justify-center text-slate-500 dark:text-[#A1A1AA] mb-3">
          {renderedIcon}
        </div>
      )}
      <h4 className="text-sm font-semibold text-slate-800 dark:text-white">{title}</h4>
      <p className="text-xs text-slate-500 dark:text-[#A1A1AA] max-w-sm mt-1 leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

interface StatusNoticeProps {
  tone: 'info' | 'success' | 'warning' | 'error';
  message?: React.ReactNode;
  children?: React.ReactNode;
  icon?: React.ReactNode;
  onDismiss?: () => void;
  action?: React.ReactNode;
  className?: string;
}

const NOTICE_STYLES: Record<StatusNoticeProps['tone'], string> = {
  info: 'bg-slate-50 dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B] text-slate-800 dark:text-white',
  success:
    'bg-emerald-50 dark:bg-[#16A34A]/10 border-emerald-200 dark:border-[#16A34A]/35 text-emerald-900 dark:text-emerald-200',
  warning:
    'bg-amber-50 dark:bg-[#F59E0B]/10 border-amber-200 dark:border-[#F59E0B]/35 text-amber-950 dark:text-amber-200',
  error:
    'bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/35 text-red-900 dark:text-red-200',
};

export const StatusNotice: React.FC<StatusNoticeProps> = ({
  tone,
  message,
  children,
  icon,
  onDismiss,
  action,
  className = '',
}) => {
  const DefaultIcon =
    tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;
  const body = children ?? message;
  return (
    <motion.div
      initial={{ opacity: 0, y: -4, scale: 0.99 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4, scale: 0.99 }}
      transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
      role={tone === 'error' ? 'alert' : 'status'}
      className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 transition-colors ${NOTICE_STYLES[tone]} ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {icon ? (
          <span className="shrink-0 flex items-center opacity-90">{icon}</span>
        ) : (
          <DefaultIcon className="w-4 h-4 shrink-0 opacity-85" />
        )}
        <div className="leading-relaxed min-w-0">{body}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notice"
            className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 opacity-75 hover:opacity-100 active:scale-95 transition-all"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </motion.div>
  );
};

interface ModalShellProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  maxWidthClass?: string;
  maxWidthClassName?: string;
  maxWidth?: string;
  zIndexClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const ModalShell: React.FC<ModalShellProps> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-lg',
  maxWidthClassName,
  maxWidth,
  zIndexClass = 'z-50',
  children,
  footer,
}) => {
  const resolvedWidth = maxWidth || maxWidthClassName || maxWidthClass;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="chamber-modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
          className={`fixed inset-0 ${zIndexClass} bg-slate-950/60 dark:bg-black/80 backdrop-blur-sm flex items-center justify-center p-4`}
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="chamber-modal-panel"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
            className={`w-full ${resolvedWidth} bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#20232B] dark:shadow-[0_24px_60px_-16px_rgba(125,211,252,0.16)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]`}
          >
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-start justify-between gap-4">
              <div className="flex items-start gap-2.5 min-w-0">
                {icon && (
                  <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-[#101010] border border-slate-200 dark:border-[#20232B] flex items-center justify-center shrink-0 mt-0.5">
                    {icon}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-[#0A1628] dark:text-white truncate">
                    {title}
                  </h3>
                  {subtitle && (
                    <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">{subtitle}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-xl text-slate-500 dark:text-[#A1A1AA] hover:bg-slate-100 dark:hover:bg-[#101010] hover:text-[#0A1628] dark:hover:text-[#7DD3FC] shrink-0 transition-all active:scale-95"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">{children}</div>

            {footer && (
              <div className="px-5 py-3.5 bg-slate-50 dark:bg-[#0B0B0B] border-t border-slate-200 dark:border-[#20232B] flex flex-wrap items-center justify-end gap-2">
                {footer}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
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
      <p className="text-xs sm:text-[13px] text-slate-600 dark:text-[#A1A1AA] leading-relaxed">
        {description}
      </p>
    </ModalShell>
  );
};

export type ChamberAccentTone = 'blue' | 'purple' | 'amber' | 'green';

const ACCENT_STAT_STYLES: Record<
  ChamberAccentTone,
  {
    card: string;
    activeRing: string;
    wave: string;
    iconBadge: string;
    badgeTone: ChamberBadgeTone;
  }
> = {
  blue: {
    card: 'border-blue-200/80 dark:border-[#1677FF]/35 bg-gradient-to-br from-white to-blue-50/70 dark:from-[#080808] dark:to-[#040B1A]',
    activeRing: 'ring-2 ring-[#1677FF]/60 dark:ring-[#1677FF]/70',
    wave: 'text-[#1677FF]/18 dark:text-[#1677FF]/28',
    iconBadge:
      'bg-blue-100 dark:bg-[#1677FF]/20 border border-blue-200 dark:border-[#1677FF]/40 text-[#1677FF] dark:text-[#60A5FA]',
    badgeTone: 'blue',
  },
  purple: {
    card: 'border-purple-200/80 dark:border-[#9333EA]/35 bg-gradient-to-br from-white to-purple-50/70 dark:from-[#080808] dark:to-[#11051C]',
    activeRing: 'ring-2 ring-[#9333EA]/60 dark:ring-[#9333EA]/70',
    wave: 'text-[#9333EA]/18 dark:text-[#9333EA]/28',
    iconBadge:
      'bg-purple-100 dark:bg-[#9333EA]/20 border border-purple-200 dark:border-[#9333EA]/40 text-[#9333EA] dark:text-purple-400',
    badgeTone: 'purple',
  },
  amber: {
    card: 'border-amber-200/80 dark:border-[#F59E0B]/35 bg-gradient-to-br from-white to-amber-50/70 dark:from-[#080808] dark:to-[#190F02]',
    activeRing: 'ring-2 ring-[#F59E0B]/60 dark:ring-[#F59E0B]/70',
    wave: 'text-[#F59E0B]/18 dark:text-[#F59E0B]/28',
    iconBadge:
      'bg-amber-100 dark:bg-[#F59E0B]/20 border border-amber-200 dark:border-[#F59E0B]/40 text-amber-700 dark:text-[#F59E0B]',
    badgeTone: 'amber',
  },
  green: {
    card: 'border-emerald-200/80 dark:border-[#16A34A]/35 bg-gradient-to-br from-white to-emerald-50/70 dark:from-[#080808] dark:to-[#031509]',
    activeRing: 'ring-2 ring-[#16A34A]/60 dark:ring-[#16A34A]/70',
    wave: 'text-[#16A34A]/18 dark:text-[#16A34A]/28',
    iconBadge:
      'bg-emerald-100 dark:bg-[#16A34A]/20 border border-emerald-200 dark:border-[#16A34A]/40 text-[#16A34A] dark:text-emerald-400',
    badgeTone: 'green',
  },
};

const QUICK_ACTION_STYLES: Record<
  ChamberAccentTone,
  {
    card: string;
    activeRing: string;
    circle: string;
    arrow: string;
  }
> = {
  blue: {
    card: 'border-blue-200/80 dark:border-[#1677FF]/35 bg-gradient-to-br from-blue-50/90 to-blue-100/50 dark:from-[#071633] dark:to-[#040B1A]',
    activeRing: 'ring-2 ring-[#1677FF]/70',
    circle: 'bg-[#1677FF] text-white shadow-[0_4px_12px_-2px_rgba(22,119,255,0.5)]',
    arrow: 'text-[#1677FF] dark:text-[#60A5FA]',
  },
  purple: {
    card: 'border-purple-200/80 dark:border-[#9333EA]/35 bg-gradient-to-br from-purple-50/90 to-purple-100/50 dark:from-[#170928] dark:to-[#0C0416]',
    activeRing: 'ring-2 ring-[#9333EA]/70',
    circle: 'bg-[#9333EA] text-white shadow-[0_4px_12px_-2px_rgba(147,51,234,0.45)]',
    arrow: 'text-[#9333EA] dark:text-purple-400',
  },
  green: {
    card: 'border-emerald-200/80 dark:border-[#16A34A]/35 bg-gradient-to-br from-emerald-50/90 to-emerald-100/50 dark:from-[#062011] dark:to-[#031008]',
    activeRing: 'ring-2 ring-[#16A34A]/70',
    circle: 'bg-[#16A34A] text-white shadow-[0_4px_12px_-2px_rgba(22,163,74,0.45)]',
    arrow: 'text-[#16A34A] dark:text-emerald-400',
  },
  amber: {
    card: 'border-amber-200/80 dark:border-[#F59E0B]/35 bg-gradient-to-br from-amber-50/90 to-amber-100/50 dark:from-[#211303] dark:to-[#120A01]',
    activeRing: 'ring-2 ring-[#F59E0B]/70',
    circle: 'bg-[#F59E0B] text-white shadow-[0_4px_12px_-2px_rgba(245,158,11,0.45)]',
    arrow: 'text-amber-600 dark:text-[#F59E0B]',
  },
};

interface ChamberHeroBannerProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
  contextChips?: React.ReactNode;
  actions?: React.ReactNode;
  compact?: boolean;
  backgroundImage?: string;
  backgroundImageAlt?: string;
  onBackgroundImageError?: () => void;
  heroFallbackSvg?: React.ReactNode;
  className?: string;
}

export const ChamberHeroBanner: React.FC<ChamberHeroBannerProps> = ({
  title,
  subtitle,
  eyebrow,
  icon,
  contextChips,
  actions,
  compact = false,
  backgroundImage,
  backgroundImageAlt = '',
  onBackgroundImageError,
  heroFallbackSvg,
  className = '',
}) => {
  let renderedIcon: React.ReactNode = null;
  if (icon) {
    if (React.isValidElement(icon)) {
      renderedIcon = icon;
    } else {
      const IconComp = icon as React.ComponentType<{ className?: string }>;
      renderedIcon = <IconComp className="w-5 h-5" />;
    }
  }

  return (
    <section
      className={`relative overflow-hidden rounded-2xl border border-blue-900/20 dark:border-[#20232B] bg-gradient-to-r from-[#21469C] via-[#2C58BA] to-[#17306F] dark:from-[#061332] dark:via-[#07132D] dark:to-[#000000] ${
        compact ? 'px-5 py-4' : 'p-5 sm:p-6'
      } shadow-sm ${className}`}
    >
      {backgroundImage ? (
        <img
          src={backgroundImage}
          alt={backgroundImageAlt}
          onError={onBackgroundImageError}
          className="pointer-events-none select-none absolute inset-y-0 right-0 h-full w-full md:w-[58%] object-cover object-center opacity-20 md:opacity-80 dark:md:opacity-75 [mask-image:linear-gradient(to_right,transparent,black_35%)] [-webkit-mask-image:linear-gradient(to_right,transparent,black_35%)]"
        />
      ) : heroFallbackSvg ? (
        heroFallbackSvg
      ) : (
        <svg
          aria-hidden="true"
          viewBox="0 0 320 140"
          className="pointer-events-none select-none absolute right-0 bottom-0 h-full w-64 sm:w-80 text-white/10 dark:text-[#1677FF]/15"
          fill="currentColor"
        >
          <path d="M180 18c-22 0-40 14-44 34h88c-4-20-22-34-44-34zm-54 40h108v9H126v-9zm10 14h14v48h-14V72zm24 0h14v48h-14V72zm24 0h14v48h-14V72zm24 0h14v48h-14V72zM110 124h140v12H110v-12z" />
          <path d="M20 128 Q 95 92, 175 112 T 320 84 L 320 140 L 20 140 Z" opacity="0.45" />
        </svg>
      )}

      {/* Left-to-right readability scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#1E4298]/95 via-[#234BA7]/82 to-transparent dark:from-[#051029]/95 dark:via-[#06122C]/85 dark:to-transparent"
      />

      <div
        className={`relative z-10 flex ${
          backgroundImage
            ? 'flex-col justify-between gap-5'
            : 'flex-col lg:flex-row lg:items-center justify-between gap-4'
        }`}
      >
        <div className={`min-w-0 ${backgroundImage ? 'md:max-w-[56%]' : 'flex-1'}`}>
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            {renderedIcon && (
              <div className="w-10 h-10 rounded-xl bg-white/15 dark:bg-[#1677FF]/20 border border-white/25 dark:border-[#1677FF]/40 flex items-center justify-center text-white dark:text-[#60A5FA] shrink-0 shadow-xs">
                {renderedIcon}
              </div>
            )}
            <div className="min-w-0">
              {eyebrow && (
                <div className="text-[11px] font-medium uppercase tracking-wider text-blue-200/90 dark:text-[#60A5FA] mb-0.5">
                  {eyebrow}
                </div>
              )}
              <h2 className="text-lg sm:text-2xl font-semibold text-white tracking-[-0.015em] leading-snug line-clamp-2">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs sm:text-[13px] text-blue-100/90 dark:text-[#A1A1AA] mt-1 leading-relaxed line-clamp-2">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {contextChips && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-blue-100/95 dark:text-slate-300">
              {contextChips}
            </div>
          )}
        </div>

        {actions && (
          <div className="shrink-0 flex flex-wrap items-center gap-2.5">{actions}</div>
        )}
      </div>
    </section>
  );
};

interface AccentStatCardBadgeConfig {
  label: React.ReactNode;
  tone?: ChamberBadgeTone;
}

interface AccentStatCardProps {
  tone?: ChamberAccentTone;
  accent?: ChamberAccentTone;
  icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
  label: string;
  value: React.ReactNode;
  delta?: React.ReactNode;
  deltaTone?: ChamberBadgeTone;
  badge?: AccentStatCardBadgeConfig | React.ReactNode;
  onClick?: () => void;
  active?: boolean;
  className?: string;
}

export const AccentStatCard: React.FC<AccentStatCardProps> = ({
  tone,
  accent,
  icon,
  label,
  value,
  delta,
  deltaTone,
  badge,
  onClick,
  active = false,
  className = '',
}) => {
  const styles = ACCENT_STAT_STYLES[tone || accent || 'blue'];
  const baseClass = `relative overflow-hidden rounded-2xl border ${styles.card} ${
    active ? styles.activeRing : ''
  } ${onClick ? 'chamber-card-interactive text-left cursor-pointer' : ''} p-4 min-h-[124px] h-full flex flex-col justify-between transition-all ${className}`;

  let renderedIcon: React.ReactNode = null;
  if (icon) {
    if (React.isValidElement(icon)) {
      renderedIcon = icon;
    } else {
      const IconComp = icon as React.ComponentType<{ className?: string }>;
      renderedIcon = <IconComp className="w-3.5 h-3.5" />;
    }
  }

  let badgeLabel: React.ReactNode = delta;
  let resolvedBadgeTone: ChamberBadgeTone = deltaTone || styles.badgeTone;
  if (badge !== undefined && badge !== null) {
    if (typeof badge === 'object' && !React.isValidElement(badge) && 'label' in badge) {
      badgeLabel = badge.label;
      resolvedBadgeTone = badge.tone || resolvedBadgeTone;
    } else {
      badgeLabel = badge;
    }
  }

  const content = (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[36%] overflow-hidden [mask-image:linear-gradient(to_top,black_35%,transparent)] [-webkit-mask-image:linear-gradient(to_top,black_35%,transparent)]"
      >
        <svg
          viewBox="0 0 320 64"
          preserveAspectRatio="none"
          className={`chamber-stat-wave w-[108%] h-full ${styles.wave}`}
          fill="currentColor"
        >
          <path d="M0 36 Q 80 10, 160 32 T 320 20 L 320 64 L 0 64 Z" opacity="0.55" />
          <path d="M0 46 Q 95 26, 195 44 T 320 30 L 320 64 L 0 64 Z" />
        </svg>
      </div>

      {(renderedIcon || (badgeLabel !== undefined && badgeLabel !== null)) && (
        <div className="relative z-10 flex items-center justify-between gap-2">
          {renderedIcon ? (
            <div
              className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${styles.iconBadge}`}
            >
              {renderedIcon}
            </div>
          ) : (
            <span />
          )}
          {badgeLabel !== undefined && badgeLabel !== null && (
            <ChamberBadge tone={resolvedBadgeTone} size="sm">
              {badgeLabel}
            </ChamberBadge>
          )}
        </div>
      )}

      <div className="relative z-10 mt-3 min-w-0">
        <div className="text-2xl sm:text-3xl font-bold text-[#0A1628] dark:text-white font-sans tabular-nums leading-none">
          {value}
        </div>
        <div className="text-xs text-slate-600 dark:text-[#A1A1AA] mt-1.5 font-medium truncate">
          {label}
        </div>
      </div>
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`${baseClass} active:scale-[0.985]`}>
        {content}
      </button>
    );
  }

  return <div className={baseClass}>{content}</div>;
};

interface QuickActionTileProps {
  tone: ChamberAccentTone;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  onClick: () => void;
  active?: boolean;
  trailing?: React.ReactNode;
  className?: string;
}

export const QuickActionTile: React.FC<QuickActionTileProps> = ({
  tone,
  icon: Icon,
  title,
  subtitle,
  onClick,
  active = false,
  trailing,
  className = '',
}) => {
  const styles = QUICK_ACTION_STYLES[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className={`chamber-card-interactive group rounded-2xl border ${styles.card} ${
        active ? styles.activeRing : ''
      } p-4 text-left flex flex-col justify-between min-h-[104px] h-full active:scale-[0.985] ${className}`}
    >
      <div className="flex items-center justify-between gap-2 w-full">
        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${styles.circle}`}>
          <Icon className="w-4 h-4" />
        </div>
        {trailing}
      </div>
      <div className="flex items-end justify-between gap-2 mt-3 w-full">
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-[#0A1628] dark:text-white leading-snug">
            {title}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-[#A1A1AA] truncate mt-0.5">
            {subtitle}
          </div>
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={`w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${styles.arrow}`}
        >
          <path d="M5 12h14" />
          <path d="m12 5 7 7-7 7" />
        </svg>
      </div>
    </button>
  );
};

export interface SegmentedTabItem<T extends string> {
  id?: T;
  value?: T;
  label: string;
  count?: number | string;
  badge?: number | string;
  disabled?: boolean;
  icon?: React.ComponentType<{ className?: string }> | React.ReactNode;
}

interface SegmentedTabsProps<T extends string> {
  items?: Array<SegmentedTabItem<NoInfer<T>>>;
  options?: Array<SegmentedTabItem<NoInfer<T>>>;
  value: T;
  onChange: (next: NoInfer<T>) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentedTabs<T extends string>({
  items,
  options,
  value,
  onChange,
  size = 'md',
  className = '',
}: SegmentedTabsProps<T>) {
  const tabGroupId = useId();
  const tabList = items ?? options ?? [];
  const btnPadding = size === 'sm' ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs';
  return (
    <div
      className={`inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#080808] ${className}`}
    >
      {tabList.map((tab, idx) => {
        const tabKey = (tab.id ?? tab.value ?? String(idx)) as NoInfer<T>;
        const active = value === tabKey;
        const badgeVal = tab.count ?? tab.badge;
        let renderedIcon: React.ReactNode = null;
        if (tab.icon) {
          if (React.isValidElement(tab.icon)) {
            renderedIcon = <span className="shrink-0 flex items-center">{tab.icon}</span>;
          } else {
            const IconComp = tab.icon as React.ComponentType<{ className?: string }>;
            renderedIcon = <IconComp className="w-3.5 h-3.5 shrink-0" />;
          }
        }
        return (
          <button
            key={String(tabKey)}
            type="button"
            disabled={tab.disabled}
            onClick={() => onChange(tabKey)}
            className={`relative ${btnPadding} rounded-xl font-medium transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] inline-flex items-center justify-center gap-1.5 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none ${
              active
                ? 'text-white'
                : 'text-slate-600 dark:text-[#A1A1AA] hover:text-[#0A1628] dark:hover:text-white'
            }`}
          >
            {active && (
              <motion.span
                layoutId={`chamber-tab-pill-${tabGroupId}`}
                transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
                className="absolute inset-0 rounded-xl bg-[#0A1628] dark:bg-[#1677FF] shadow-[0_2px_10px_-2px_rgba(125,211,252,0.35)] border border-[#7DD3FC]/25"
              />
            )}
            <span className="relative z-10 inline-flex items-center gap-1.5">
              {renderedIcon}
              <span>{tab.label}</span>
              {badgeVal !== undefined && (
                <span
                  className={`font-sans tabular-nums text-[10px] px-1.5 py-0.5 rounded-full transition-colors ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 dark:bg-[#14161D] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {badgeVal}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
