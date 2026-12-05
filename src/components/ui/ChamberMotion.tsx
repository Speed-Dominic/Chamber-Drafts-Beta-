import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, ArrowUp, CheckCircle2, Info, X } from 'lucide-react';

/**
 * Calm, cold, precise easing curve for legal chamber motion.
 * Never bouncy or playful.
 */
export const CHAMBER_EASE = [0.22, 1, 0.36, 1] as const;

export const CHAMBER_DURATION = {
  fast: 0.16,
  base: 0.24,
  slow: 0.34,
} as const;

interface ChamberPageTransitionProps {
  transitionKey: string;
  children: React.ReactNode;
  className?: string;
}

export const ChamberPageTransition: React.FC<ChamberPageTransitionProps> = ({
  transitionKey,
  children,
  className = '',
}) => {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={transitionKey}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6 }}
        transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
};

interface ChamberRevealSectionProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

export const ChamberRevealSection: React.FC<ChamberRevealSectionProps> = ({
  children,
  className = '',
  delay = 0,
}) => {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.05 }}
      transition={{ duration: CHAMBER_DURATION.slow, delay, ease: CHAMBER_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface ChamberAccordionProps {
  open: boolean;
  children: React.ReactNode;
  id?: string;
  className?: string;
}

export const ChamberAccordion: React.FC<ChamberAccordionProps> = ({
  open,
  children,
  id,
  className = '',
}) => {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          id={id}
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
          style={{ overflow: 'hidden' }}
          className={className}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface ChamberStaggerListProps {
  children: React.ReactNode;
  className?: string;
  staggerDelay?: number;
}

export const ChamberStaggerList: React.FC<ChamberStaggerListProps> = ({
  children,
  className = '',
  staggerDelay = 0.04,
}) => {
  return (
    <motion.div
      initial="hidden"
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: {
            staggerChildren: staggerDelay,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface ChamberStaggerItemProps {
  children: React.ReactNode;
  className?: string;
}

export const ChamberStaggerItem: React.FC<ChamberStaggerItemProps> = ({
  children,
  className = '',
}) => {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 8 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

interface ChamberProgressBarProps {
  active?: boolean;
  progress?: number;
  label?: string;
  className?: string;
}

export const ChamberProgressBar: React.FC<ChamberProgressBarProps> = ({
  active = true,
  progress,
  label,
  className = '',
}) => {
  if (!active) return null;
  const clamped =
    typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : undefined;

  return (
    <div className={`w-full ${className}`} role="progressbar" aria-label={label || 'Processing'}>
      {label && (
        <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mb-1">
          <span>{label}</span>
          {clamped !== undefined && (
            <span className="font-mono-tabular">{Math.round(clamped)}%</span>
          )}
        </div>
      )}
      <div className="relative h-[2.5px] w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-[#141923]">
        {clamped !== undefined ? (
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: clamped / 100 }}
            transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
            style={{ transformOrigin: 'left center' }}
            className="h-full w-full bg-gradient-to-r from-[#38BDF8] via-[#7DD3FC] to-[#0EA5E9] shadow-[0_0_8px_rgba(125,211,252,0.65)]"
          />
        ) : (
          <div className="chamber-progress-indeterminate h-full w-2/5 rounded-full bg-gradient-to-r from-transparent via-[#7DD3FC] to-[#38BDF8] shadow-[0_0_10px_rgba(125,211,252,0.7)]" />
        )}
      </div>
    </div>
  );
};

export interface ChamberToastItem {
  id: string;
  tone: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  durationMs?: number;
}

interface ChamberToastViewportProps {
  toasts: ChamberToastItem[];
  onDismiss: (id: string) => void;
}

const TOAST_TONES: Record<
  ChamberToastItem['tone'],
  { border: string; iconColor: string; bar: string }
> = {
  info: {
    border: 'border-slate-300/90 dark:border-[#7DD3FC]/35',
    iconColor: 'text-[#0284C7] dark:text-[#7DD3FC]',
    bar: 'bg-[#7DD3FC]',
  },
  success: {
    border: 'border-emerald-300/90 dark:border-emerald-500/40',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    bar: 'bg-[#7DD3FC]',
  },
  warning: {
    border: 'border-amber-300/90 dark:border-amber-500/40',
    iconColor: 'text-amber-600 dark:text-amber-400',
    bar: 'bg-[#7DD3FC]',
  },
  error: {
    border: 'border-red-300/90 dark:border-red-500/45',
    iconColor: 'text-red-600 dark:text-red-400',
    bar: 'bg-red-400',
  },
};

export const ChamberToastViewport: React.FC<ChamberToastViewportProps> = ({
  toasts,
  onDismiss,
}) => {
  return (
    <div
      aria-live="polite"
      aria-label="Chamber Notifications"
      className="fixed top-4 right-4 z-[60] flex flex-col gap-2.5 w-[340px] max-w-[calc(100vw-2rem)] pointer-events-none"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const toneStyle = TOAST_TONES[toast.tone];
          const durationSec = (toast.durationMs ?? 4500) / 1000;
          const Icon =
            toast.tone === 'success'
              ? CheckCircle2
              : toast.tone === 'info'
                ? Info
                : AlertCircle;

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, x: 24, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
              className={`pointer-events-auto relative overflow-hidden rounded-xl border ${toneStyle.border} bg-white/95 dark:bg-[#0B0E14]/95 backdrop-blur-md shadow-[0_12px_32px_-12px_rgba(10,22,40,0.28)] dark:shadow-[0_14px_34px_-12px_rgba(125,211,252,0.18)]`}
            >
              <div className="px-3.5 py-3 flex items-start gap-2.5">
                <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${toneStyle.iconColor}`} />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#0A1628] dark:text-white leading-snug">
                    {toast.title}
                  </div>
                  {toast.description && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                      {toast.description}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <motion.div
                initial={{ scaleX: 1 }}
                animate={{ scaleX: 0 }}
                transition={{ duration: durationSec, ease: 'linear' }}
                style={{ transformOrigin: 'left center' }}
                className={`h-[2px] w-full ${toneStyle.bar} opacity-85`}
              />
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};

export const ChamberScrollTopButton: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 360);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <AnimatePresence>
      {visible && (
        <motion.button
          type="button"
          initial={{ opacity: 0, y: 10, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.94 }}
          transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          title="Scroll to top"
          aria-label="Scroll to top"
          className="fixed bottom-5 left-5 lg:left-[274px] z-30 h-9 px-3 rounded-xl border border-slate-300/90 dark:border-[#7DD3FC]/35 bg-white/90 dark:bg-[#0B0E14]/90 backdrop-blur-md text-xs font-medium text-slate-700 dark:text-[#7DD3FC] shadow-[0_8px_24px_-8px_rgba(10,22,40,0.22)] dark:shadow-[0_8px_24px_-8px_rgba(125,211,252,0.28)] hover:border-[#7DD3FC] inline-flex items-center gap-1.5 transition-colors print:hidden"
        >
          <ArrowUp className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Top</span>
        </motion.button>
      )}
    </AnimatePresence>
  );
};
