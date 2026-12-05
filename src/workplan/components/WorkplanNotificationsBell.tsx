import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import {
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberBadge,
  ChamberButton,
} from '../../components/ui/ChamberPrimitives';
import type { WorkItem } from '../types';
import {
  formatShortDate,
  getDaysUntil,
  getTodayKey,
  hasLimitationWarning,
  isItemOverdue,
} from '../utils';
import { getNotifiedStampToday, setNotifiedStampToday } from '../workplanStorage';

export interface WorkplanAlertEntry {
  id: string;
  item: WorkItem;
  severity: 'overdue' | 'today' | 'tomorrow' | 'limitation';
  label: string;
  dateLabel: string;
}

interface WorkplanNotificationsBellProps {
  items: WorkItem[];
  onSelectItem: (item: WorkItem) => void;
}

export const WorkplanNotificationsBell: React.FC<WorkplanNotificationsBellProps> = ({
  items,
  onSelectItem,
}) => {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState({ top: 72, right: 24 });
  const [browserPermission, setBrowserPermission] = useState<string>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  const alerts = useMemo<WorkplanAlertEntry[]>(() => {
    const today = getTodayKey();
    const list: WorkplanAlertEntry[] = [];

    for (const item of items) {
      if (item.status === 'Completed' || item.status === 'Archived') continue;

      const lim = hasLimitationWarning(item, today);
      if (lim.warn && lim.label) {
        list.push({
          id: `lim-${item.id}`,
          item,
          severity: (lim.daysLeft ?? 99) < 0 ? 'overdue' : 'limitation',
          label: lim.label,
          dateLabel: formatShortDate(
            item.freshPlanner?.lastDateToFile || item.freshPlanner?.proposedFilingDate
          ),
        });
        continue;
      }

      if (isItemOverdue(item, today)) {
        list.push({
          id: `over-${item.id}`,
          item,
          severity: 'overdue',
          label: 'Overdue due date',
          dateLabel: formatShortDate(item.dueDate || item.freshPlanner?.lastDateToFile),
        });
        continue;
      }

      const dueDiff = getDaysUntil(item.dueDate, today);
      const remDiff = getDaysUntil(item.reminderDate, today);
      const effectiveDiff =
        dueDiff !== null && remDiff !== null
          ? Math.min(dueDiff, remDiff)
          : dueDiff ?? remDiff;

      if (effectiveDiff === 0) {
        list.push({
          id: `today-${item.id}`,
          item,
          severity: 'today',
          label: dueDiff === 0 ? 'Due Today' : 'Reminder Today',
          dateLabel: formatShortDate(dueDiff === 0 ? item.dueDate : item.reminderDate),
        });
      } else if (effectiveDiff === 1) {
        list.push({
          id: `tmrw-${item.id}`,
          item,
          severity: 'tomorrow',
          label: dueDiff === 1 ? 'Due Tomorrow' : 'Reminder Tomorrow',
          dateLabel: formatShortDate(dueDiff === 1 ? item.dueDate : item.reminderDate),
        });
      }
    }

    const weight: Record<WorkplanAlertEntry['severity'], number> = {
      overdue: 0,
      today: 1,
      limitation: 2,
      tomorrow: 3,
    };
    return list.sort((a, b) => weight[a.severity] - weight[b.severity]);
  }, [items]);

  // Fire native browser alert once per day for due today / overdue items when granted
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('Notification' in window) ||
      Notification.permission !== 'granted'
    ) {
      return;
    }

    const urgentAlerts = alerts.filter(
      (a) => a.severity === 'overdue' || a.severity === 'today' || a.severity === 'limitation'
    );
    if (urgentAlerts.length === 0) return;

    const today = getTodayKey();
    const stamp = `${urgentAlerts.length}:${urgentAlerts.map((a) => a.item.id).slice(0, 3).join(',')}`;
    if (getNotifiedStampToday(today) === stamp) return;

    try {
      const top = urgentAlerts[0];
      new Notification('Chamber Workplan Alert', {
        body: `${urgentAlerts.length} urgent chamber item${urgentAlerts.length > 1 ? 's' : ''}: ${top.item.title} (${top.label})`,
      });
      setNotifiedStampToday(today, stamp);
    } catch {
      // Ignore restricted notification context in iframe
    }
  }, [alerts]);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        panelRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const perm = await Notification.requestPermission();
      setBrowserPermission(perm);
      if (perm === 'granted') {
        const urgentCount = alerts.length;
        new Notification('Chamber Workplan Alerts Enabled', {
          body:
            urgentCount > 0
              ? `You have ${urgentCount} upcoming or overdue chamber workplan reminder${urgentCount === 1 ? '' : 's'}.`
              : 'Desktop reminders active for deadlines, hearings, and limitation dates.',
        });
      }
    } catch {
      // Ignore permission failure inside sandboxed iframe
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const rect = triggerRef.current?.getBoundingClientRect();
          if (rect) {
            setCoords({
              top: Math.round(rect.bottom + 8),
              right: Math.max(12, Math.round(window.innerWidth - rect.right)),
            });
          }
          setOpen((v) => !v);
        }}
        title="Workplan Deadlines & Browser Alerts"
        aria-label="Workplan notifications"
        aria-expanded={open}
        className="relative h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 dark:bg-[#0B0B0B]/85 dark:hover:bg-[#16181E] text-white border border-white/25 dark:border-[#2A303D] inline-flex items-center gap-2 text-xs font-medium transition-colors"
      >
        {alerts.length > 0 ? (
          <BellRing className="w-4 h-4 text-amber-300 dark:text-[#60A5FA]" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        <span className="hidden sm:inline">Alerts</span>
        {alerts.length > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-sans tabular-nums font-semibold flex items-center justify-center">
            {alerts.length}
          </span>
        )}
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={panelRef}
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -4 }}
                transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
                style={{ top: coords.top, right: coords.right, transformOrigin: 'top right' }}
                className="fixed w-88 max-w-[92vw] bg-white dark:bg-[#080808] border border-slate-200 dark:border-[#7DD3FC]/25 rounded-2xl shadow-2xl overflow-hidden z-50"
              >
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-semibold text-[#0A1628] dark:text-white">
                  Workplan Alerts &amp; Deadlines
                </div>
                <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                  Today, tomorrow, overdue &amp; 7-day limitation checks
                </div>
              </div>
              <ChamberBadge tone={alerts.length > 0 ? 'warning' : 'neutral'}>
                <span className="font-sans tabular-nums">{alerts.length}</span>
              </ChamberBadge>
            </div>

            {alerts.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div className="text-xs font-medium text-slate-700 dark:text-white">
                  No urgent deadlines right now
                </div>
                <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                  Items due today, tomorrow, overdue, or within 7 days of limitation appear here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#20232B]/70 max-h-72 overflow-y-auto">
                {alerts.map((al) => (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => {
                      onSelectItem(al.item);
                      setOpen(false);
                    }}
                    className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#101010] transition-colors flex items-start gap-2.5"
                  >
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                        al.severity === 'overdue'
                          ? 'bg-red-100 dark:bg-red-500/20 text-red-700 dark:text-red-300'
                          : al.severity === 'limitation'
                            ? 'bg-amber-100 dark:bg-[#F59E0B]/20 text-amber-800 dark:text-amber-300'
                            : 'bg-blue-100 dark:bg-[#1677FF]/20 text-[#1D4ED8] dark:text-[#60A5FA]'
                      }`}
                    >
                      {al.severity === 'overdue' || al.severity === 'limitation' ? (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      ) : al.severity === 'today' ? (
                        <Clock className="w-3.5 h-3.5" />
                      ) : (
                        <CalendarClock className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[#0A1628] dark:text-white truncate">
                        {al.item.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-[#A1A1AA] truncate mt-0.5 font-sans tabular-nums">
                        {al.label} · {al.dateLabel}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}

            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0B0B0B] border-t border-slate-200 dark:border-[#20232B] flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-[#A1A1AA]">
                {browserPermission === 'granted'
                  ? 'Browser alerts: Enabled'
                  : browserPermission === 'denied'
                    ? 'Browser alerts: Blocked'
                    : browserPermission === 'unsupported'
                      ? 'Browser alerts unavailable'
                      : 'Browser alerts: Off'}
              </span>
              {browserPermission !== 'granted' && browserPermission !== 'unsupported' && (
                <ChamberButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleEnableBrowserAlerts()}
                >
                  Enable Alerts
                </ChamberButton>
              )}
            </div>
          </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
};
