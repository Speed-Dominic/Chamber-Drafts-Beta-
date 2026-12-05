import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  ChevronDown,
  ClipboardList,
  FileCheck2,
  FileCode2,
  FileText,
  FolderKanban,
  FolderOpen,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Search,
  Server,
  ShieldCheck,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AuthSessionState, NavSection, SecuritySettings } from '../types/legal';
import { AdvocateBandIcon } from './AdvocateBandIcon';
import { CHAMBER_DURATION, CHAMBER_EASE, ChamberAccordion } from './ui/ChamberMotion';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenSearch: () => void;
  isOnline: boolean;
  settings: SecuritySettings;
  sessionState?: AuthSessionState | null;
  onLogout?: () => Promise<void>;
  onLockChamber: () => void;
  counts: {
    cases: number;
    drafts: number;
    templates: number;
    documents: number;
    mentionMemos?: number;
    scheduledHearings?: number;
    workplan?: number;
  };
}

interface NavGroup {
  groupLabel: string;
  items: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    groupLabel: 'Workspace',
    items: [
      { id: 'dashboard', label: 'Chamber Dashboard', icon: LayoutDashboard },
      { id: 'workplan', label: 'Chamber Workplan', icon: FolderKanban },
    ],
  },
  {
    groupLabel: 'Legal Work',
    items: [
      { id: 'calendar', label: 'Case Calendar', icon: CalendarDays },
      { id: 'studio', label: 'High Court Drafting', icon: FileText },
      { id: 'district_courts', label: 'District Courts', icon: Landmark },
      { id: 'petty', label: 'Petty Matters', icon: Briefcase },
      { id: 'mention_memo', label: 'Mention Memo', icon: ClipboardList },
      { id: 'proceedings', label: 'Proceeding Library', icon: Scale },
    ],
  },
  {
    groupLabel: 'Documents & Knowledge',
    items: [
      { id: 'templates', label: 'Master Templates', icon: FileCode2 },
      { id: 'documents', label: 'Document Centre', icon: FolderOpen },
      { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
    ],
  },
  {
    groupLabel: 'Chamber Management',
    items: [
      { id: 'billing', label: 'Billing & Accounts', icon: IndianRupee },
      { id: 'vault', label: 'Vault & Security', icon: ShieldCheck },
    ],
  },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  onOpenSearch,
  isOnline,
  settings,
  sessionState,
  onLogout,
  onLockChamber,
  counts,
}) => {
  const isAmoled = settings.theme === 'amoled';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('chamber-sidebar-collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    NAV_GROUPS.forEach((g) => {
      defaults[g.groupLabel] = true;
    });
    try {
      const raw = localStorage.getItem('chamber-sidebar-expanded-groups');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        return { ...defaults, ...parsed };
      }
    } catch {
      // Ignore storage errors
    }
    return defaults;
  });

  const currentUser = sessionState?.currentUser;

  useEffect(() => {
    const activeGroup = NAV_GROUPS.find((g) =>
      g.items.some((item) => item.id === activeSection)
    );
    if (!activeGroup) return;
    setExpandedGroups((prev) => {
      if (prev[activeGroup.groupLabel] !== false) return prev;
      const next = { ...prev, [activeGroup.groupLabel]: true };
      try {
        localStorage.setItem('chamber-sidebar-expanded-groups', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, [activeSection]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const toggleGroup = (groupLabel: string) => {
    setExpandedGroups((prev) => {
      const next = { ...prev, [groupLabel]: prev[groupLabel] === false };
      try {
        localStorage.setItem('chamber-sidebar-expanded-groups', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleDesktopCollapse = () => {
    setDesktopCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('chamber-sidebar-collapsed', next ? 'true' : 'false');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleNavClick = (section: NavSection) => {
    onSelectSection(section);
    setMobileMenuOpen(false);
  };

  const getCountForSection = (id: NavSection): number | undefined => {
    if (id === 'workplan' && (counts.workplan ?? 0) > 0) return counts.workplan;
    if (id === 'calendar' && (counts.scheduledHearings ?? 0) > 0) return counts.scheduledHearings;
    if (id === 'templates') return counts.templates;
    if (id === 'documents') return counts.documents;
    if (id === 'mention_memo' && (counts.mentionMemos ?? 0) > 0) return counts.mentionMemos;
    return undefined;
  };

  const renderSidebarBody = (collapsed: boolean, isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full">
      {/* Brand Header */}
      <div
        className={`border-b border-[#182B49] dark:border-[#20232B] flex items-center ${
          collapsed ? 'justify-center px-3 py-5' : 'justify-between px-4 py-5'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          {isAmoled ? (
            <div className="w-9 h-9 rounded-xl bg-[#1677FF]/15 border border-[#1677FF]/35 flex items-center justify-center shadow-[0_0_18px_-4px_rgba(22,119,255,0.65)] shrink-0">
              <Scale className="w-5 h-5 text-[#60A5FA]" />
            </div>
          ) : (
            <AdvocateBandIcon className="w-8 h-8 shrink-0" />
          )}
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-serif-legal text-[17px] font-bold tracking-wide text-white whitespace-nowrap leading-tight">
                CHAMBER DRAFT
              </div>
              <p className="text-[11px] text-slate-400 dark:text-[#A1A1AA] truncate mt-0.5">
                Draft · Manage · Practice
              </p>
            </div>
          )}
        </div>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="p-2 rounded-lg bg-[#132644] dark:bg-[#101010] text-slate-200 border border-[#243E67] dark:border-[#20232B]"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          !collapsed && (
            <button
              type="button"
              onClick={toggleDesktopCollapse}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 dark:text-[#71717A] hover:text-white hover:bg-[#132644] dark:hover:bg-[#101010] transition-colors shrink-0"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )
        )}
      </div>

      {/* Expand toggle when collapsed on desktop */}
      {collapsed && !isMobileDrawer && (
        <div className="hidden lg:flex justify-center pt-3">
          <button
            type="button"
            onClick={toggleDesktopCollapse}
            title="Expand sidebar"
            aria-label="Expand sidebar"
            className="p-2 rounded-lg text-slate-400 dark:text-[#71717A] hover:text-white hover:bg-[#132644] dark:hover:bg-[#101010] transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary Grouped Dropdown Navigation */}
      <nav
        className={`flex-1 overflow-y-auto py-4 space-y-3 ${collapsed ? 'px-2' : 'px-3'}`}
        aria-label="Chamber Navigation"
      >
        {NAV_GROUPS.map((group, groupIndex) => {
          const isGroupOpen = collapsed || expandedGroups[group.groupLabel] !== false;
          const hasActiveItem = group.items.some((item) => item.id === activeSection);
          const groupPanelId = `nav-group-${group.groupLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;

          return (
            <div
              key={group.groupLabel}
              className={
                collapsed && groupIndex > 0
                  ? 'pt-2.5 border-t border-[#182B49]/70 dark:border-[#20232B]/70'
                  : ''
              }
            >
              {!collapsed && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.groupLabel)}
                  aria-expanded={isGroupOpen}
                  aria-controls={groupPanelId}
                  className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400/90 dark:text-[#71717A] hover:text-white dark:hover:text-white hover:bg-[#102038]/70 dark:hover:bg-[#101010] transition-colors"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="truncate">{group.groupLabel}</span>
                    {!isGroupOpen && hasActiveItem && (
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full bg-[#C59B43] dark:bg-[#1677FF] shrink-0"
                      />
                    )}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isGroupOpen ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </button>
              )}

              {collapsed ? (
                <div id={groupPanelId} className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const isActive = activeSection === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleNavClick(item.id)}
                        title={item.label}
                        aria-current={isActive ? 'page' : undefined}
                        className={`w-full flex items-center justify-center px-2 py-2.5 rounded-xl text-[13px] font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] text-left min-h-[40px] ${
                          isActive
                            ? 'bg-[#132644] text-amber-200 border border-[#C59B43]/40 dark:bg-gradient-to-r dark:from-[#1677FF] dark:to-[#0F52BA] dark:text-white dark:border-[#7DD3FC]/45 dark:shadow-[0_6px_22px_-6px_rgba(125,211,252,0.42)]'
                            : 'text-slate-300 dark:text-white/90 hover:text-white hover:bg-[#102038] dark:hover:bg-[#101010] hover:border-[#7DD3FC]/25 border border-transparent'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive
                              ? 'text-[#C59B43] dark:text-white'
                              : 'text-slate-400 dark:text-[#60A5FA]/80'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <ChamberAccordion open={isGroupOpen} id={groupPanelId}>
                  <div className="space-y-1 mt-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeSection === item.id;
                      const countNum = getCountForSection(item.id);

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleNavClick(item.id)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-medium transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] text-left min-h-[40px] ${
                            isActive
                              ? 'bg-[#132644] text-amber-200 border border-[#C59B43]/40 dark:bg-gradient-to-r dark:from-[#1677FF] dark:to-[#0F52BA] dark:text-white dark:border-[#7DD3FC]/45 dark:shadow-[0_6px_22px_-6px_rgba(125,211,252,0.42)]'
                              : 'text-slate-300 dark:text-white/90 hover:text-white hover:bg-[#102038] dark:hover:bg-[#101010] hover:translate-x-0.5 hover:border-[#7DD3FC]/25 border border-transparent'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                isActive
                                  ? 'text-[#C59B43] dark:text-white'
                                  : 'text-slate-400 dark:text-[#60A5FA]/80'
                              }`}
                            />
                            <span className="block truncate">{item.label}</span>
                          </span>
                          {countNum !== undefined && (
                            <span
                              className={`text-[11px] font-sans tabular-nums shrink-0 ${
                                isActive
                                  ? 'text-amber-200 dark:text-white/90'
                                  : 'text-slate-400 dark:text-[#71717A]'
                              }`}
                            >
                              {countNum}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </ChamberAccordion>
              )}
            </div>
          );
        })}
      </nav>

      {/* Local-First Storage & Advocate Account Footer */}
      <div
        className={`border-t border-[#182B49] dark:border-[#20232B] text-xs ${
          collapsed ? 'p-2.5 flex flex-col items-center gap-2' : 'px-4 py-3.5 space-y-2.5'
        }`}
      >
        {!collapsed && (
          <div className="flex items-center justify-between text-slate-300 dark:text-[#A1A1AA]">
            <span className="flex items-center gap-2 min-w-0">
              {sessionState?.networkHostingEnabled ? (
                <Server className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
              ) : isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
              )}
              <span className="truncate text-[11px]">
                {sessionState?.networkHostingEnabled
                  ? 'Central Server Hosting'
                  : isOnline
                    ? 'Chamber Server Ready'
                    : 'Offline Chamber Mode'}
              </span>
            </span>
            <span
              title={`${counts.cases} Matters · ${counts.drafts} Drafts`}
              aria-label={`${counts.cases} Matters, ${counts.drafts} Drafts`}
              className="font-sans tabular-nums text-[11px] text-slate-400 dark:text-[#A1A1AA] shrink-0 cursor-default"
            >
              {counts.cases}M · {counts.drafts}D
            </span>
          </div>
        )}

        <div
          className={`${
            collapsed
              ? 'flex items-center justify-center w-full'
              : 'pt-2 border-t border-[#182B49] dark:border-[#20232B] w-full flex items-center justify-between gap-2'
          }`}
        >
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                {currentUser && !sessionState?.standaloneLocalMode
                  ? `${currentUser.displayName} (${currentUser.role})`
                  : settings.advocateName}
              </div>
              <div className="text-[11px] text-slate-400 dark:text-[#71717A] truncate">
                {sessionState?.currentDevice && !sessionState?.standaloneLocalMode
                  ? `${sessionState.currentDevice.deviceName}`
                  : settings.chamberLocation}
              </div>
            </div>
          )}

          {sessionState && !sessionState.standaloneLocalMode && onLogout ? (
            <button
              type="button"
              onClick={() => void onLogout()}
              title="Sign Out of Chamber Draft"
              aria-label="Sign Out"
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[#132644] dark:bg-[#101010] hover:bg-[#1B3359] dark:hover:bg-[#16181E] text-slate-200 dark:text-white border border-[#243E67] dark:border-[#20232B] transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : settings.lockEnabled ? (
            <button
              type="button"
              onClick={onLockChamber}
              title="Lock Chamber Vault"
              aria-label="Lock Chamber Vault"
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[#132644] dark:bg-[#101010] hover:bg-[#1B3359] dark:hover:bg-[#16181E] text-[#C59B43] dark:text-[#60A5FA] border border-[#243E67] dark:border-[#20232B] transition-colors shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavClick('vault')}
              title="Vault & Security Settings"
              aria-label="Vault & Security Settings"
              className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[#132644] dark:bg-[#101010] hover:bg-[#1B3359] dark:hover:bg-[#16181E] text-slate-300 dark:text-[#A1A1AA] border border-[#243E67] dark:border-[#20232B] transition-colors shrink-0"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile Compact Top Bar (< lg) */}
      <div className="lg:hidden sticky top-0 z-30 bg-[#0A1628] dark:bg-[#050505] text-slate-100 px-4 py-3 border-b border-[#182B49] dark:border-[#20232B] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            aria-label="Open navigation menu"
            className="p-2 rounded-xl bg-[#132644] dark:bg-[#101010] border border-[#243E67] dark:border-[#20232B] text-slate-200 shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <Menu className="w-5 h-5" />
          </button>
          {isAmoled ? (
            <div className="w-7 h-7 rounded-lg bg-[#1677FF]/15 border border-[#1677FF]/35 flex items-center justify-center shrink-0">
              <Scale className="w-4 h-4 text-[#60A5FA]" />
            </div>
          ) : (
            <AdvocateBandIcon className="w-7 h-7 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="font-serif-legal text-base font-bold tracking-wide text-white whitespace-nowrap">
              CHAMBER DRAFT
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search workspace"
          className="px-3 h-10 rounded-xl bg-[#132644] dark:bg-[#0B0B0B] border border-[#243E67] dark:border-[#20232B] text-slate-200 flex items-center gap-1.5 text-xs shrink-0"
        >
          <Search className="w-4 h-4 text-[#C59B43] dark:text-[#60A5FA]" />
          <span>Search</span>
        </button>
      </div>

      {/* Mobile Slide-Over Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            key="mobile-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: CHAMBER_DURATION.fast, ease: CHAMBER_EASE }}
            className="lg:hidden fixed inset-0 z-40 bg-black/75 backdrop-blur-[2px] flex"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileMenuOpen(false);
            }}
          >
            <motion.aside
              key="mobile-drawer-panel"
              initial={{ x: '-100%', opacity: 0.7 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: '-100%', opacity: 0.4 }}
              transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
              className="w-[280px] max-w-[85vw] h-full bg-[#0A1628] dark:bg-[#050505] text-slate-100 border-r border-[#182B49] dark:border-[#20232B] select-none shadow-2xl"
            >
              {renderSidebarBody(false, true)}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Fixed Rail (>= lg) */}
      <aside
        className={`hidden lg:flex shrink-0 bg-[#0A1628] dark:bg-[#050505] text-slate-100 flex-col border-r border-[#182B49] dark:border-[#20232B] min-h-screen sticky top-0 h-screen select-none transition-[width] duration-250 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          desktopCollapsed ? 'w-[70px]' : 'w-[258px]'
        }`}
      >
        {renderSidebarBody(desktopCollapsed, false)}
      </aside>
    </>
  );
};
