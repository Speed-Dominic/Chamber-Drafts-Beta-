import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  CalendarDays,
  ClipboardList,
  Cpu,
  FileCheck2,
  FileCode2,
  FileText,
  FolderOpen,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Scale,
  Search,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { AuthSessionState, NavSection, SecuritySettings } from '../types/legal';
import { AdvocateBandIcon } from './AdvocateBandIcon';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  onOpenSearch: () => void;
  isOnline: boolean;
  aiConfigured: boolean;
  settings: SecuritySettings;
  sessionState?: AuthSessionState | null;
  onLogout?: () => Promise<void>;
  onLockChamber: () => void;
  onToggleTheme: () => void;
  onOpenCustomize: (tab: 'theme' | 'ai') => void;
  counts: {
    cases: number;
    drafts: number;
    templates: number;
    documents: number;
    mentionMemos?: number;
    scheduledHearings?: number;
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
    items: [{ id: 'dashboard', label: 'Chamber Dashboard', icon: LayoutDashboard }],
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
  aiConfigured,
  settings,
  sessionState,
  onLogout,
  onLockChamber,
  onToggleTheme,
  onOpenCustomize,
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

  const currentUser = sessionState?.currentUser;
  const isAdmin = !currentUser || currentUser.role === 'admin';

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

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
        className={`border-b border-[#182B49] dark:border-[#1A202C] flex items-center ${
          collapsed ? 'justify-center px-3 py-5' : 'justify-between px-4 py-5'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <AdvocateBandIcon className="w-8 h-8 shrink-0" />
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-serif-legal text-[17px] font-bold tracking-wide text-white whitespace-nowrap leading-tight">
                CHAMBER DRAFT
              </div>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                M.P. High Court &amp; District Courts
              </p>
            </div>
          )}
        </div>

        {isMobileDrawer ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="p-2 rounded-lg bg-[#132644] dark:bg-[#0D1119] text-slate-200 border border-[#243E67] dark:border-[#232B3A]"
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
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#132644] dark:hover:bg-[#111622] transition-colors shrink-0"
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
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#132644] dark:hover:bg-[#111622] transition-colors"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Primary Grouped Navigation */}
      <nav
        className={`flex-1 overflow-y-auto py-4 space-y-5 ${collapsed ? 'px-2' : 'px-3'}`}
        aria-label="Chamber Navigation"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.groupLabel}>
            {!collapsed && (
              <div className="px-3 mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400/80">
                {group.groupLabel}
              </div>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                const countNum = getCountForSection(item.id);

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    title={collapsed ? item.label : undefined}
                    aria-current={isActive ? 'page' : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center px-2 py-2.5' : 'justify-between gap-2 px-3 py-2'
                    } rounded-lg text-[13px] font-medium transition-all duration-150 text-left min-h-[40px] ${
                      isActive
                        ? 'bg-[#132644] dark:bg-[#0D1119] text-[#E6C885] border border-[#C59B43]/40 dark:border-[#C59B43]/50 shadow-xs'
                        : 'text-slate-300 hover:text-white hover:bg-[#102038] dark:hover:bg-[#0B0E14] hover:translate-x-0.5 border border-transparent'
                    }`}
                  >
                    <span className={`flex items-center ${collapsed ? '' : 'gap-2.5 min-w-0'}`}>
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#D4AE5D]' : 'text-slate-400'
                        }`}
                      />
                      {!collapsed && <span className="block truncate">{item.label}</span>}
                    </span>
                    {!collapsed && countNum !== undefined && (
                      <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                        {countNum}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Customization & AI Controls */}
      <div className={`${collapsed ? 'px-2' : 'px-3'} pb-3 space-y-1.5`}>
        {collapsed ? (
          <div className="flex flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              title={isAmoled ? 'Switch to Parchment Light' : 'Switch to AMOLED Black'}
              aria-label="Toggle theme"
              className="p-2.5 rounded-lg bg-[#102038] dark:bg-[#0B0E14] hover:bg-[#162C4D] border border-[#1E3458] dark:border-[#1E2533] text-slate-200"
            >
              {isAmoled ? (
                <Sun className="w-4 h-4 text-[#D4AE5D]" />
              ) : (
                <Moon className="w-4 h-4 text-[#D4AE5D]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onOpenCustomize('theme')}
              title="Customize Chamber"
              aria-label="Customize Chamber"
              className="p-2.5 rounded-lg bg-[#102038] dark:bg-[#0B0E14] hover:bg-[#162C4D] border border-[#1E3458] dark:border-[#1E2533] text-slate-200"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#D4AE5D]" />
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onToggleTheme}
                title={isAmoled ? 'Switch to Parchment Light' : 'Switch to AMOLED Black'}
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-[#102038] dark:bg-[#0B0E14] hover:bg-[#162C4D] dark:hover:bg-[#121824] border border-[#1E3458] dark:border-[#1E2533] text-slate-200 transition-colors whitespace-nowrap"
              >
                {isAmoled ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-[#D4AE5D]" />
                    <span>Light</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#D4AE5D]" />
                    <span>AMOLED</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenCustomize('theme')}
                title="Workspace Display & Preferences"
                className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-[#102038] dark:bg-[#0B0E14] hover:bg-[#162C4D] dark:hover:bg-[#121824] border border-[#1E3458] dark:border-[#1E2533] text-slate-200 transition-colors whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#D4AE5D]" />
                <span>Customize</span>
              </button>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onOpenCustomize('ai')}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-[#102038] dark:bg-[#0B0E14] hover:bg-[#162C4D] dark:hover:bg-[#121824] border border-[#1E3458] dark:border-[#1E2533] text-slate-200 transition-colors"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <Cpu className="w-3.5 h-3.5 text-[#D4AE5D] shrink-0" />
                  <span className="truncate">AI API Setup</span>
                </span>
                <span
                  className={`text-[11px] font-medium shrink-0 ${
                    aiConfigured ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {aiConfigured ? 'Active' : 'Setup'}
                </span>
              </button>
            )}
          </>
        )}
      </div>

      {/* Local-First Storage & Advocate Account Footer */}
      <div
        className={`border-t border-[#182B49] dark:border-[#1A202C] text-xs ${
          collapsed ? 'p-2.5 flex flex-col items-center gap-2' : 'px-4 py-3.5 space-y-2.5'
        }`}
      >
        {!collapsed && (
          <>
            <div className="flex items-center justify-between text-slate-300">
              <span className="flex items-center gap-2 min-w-0">
                {sessionState?.networkHostingEnabled ? (
                  <Server className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : isOnline ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                )}
                <span className="truncate text-[11px]">
                  {sessionState?.networkHostingEnabled
                    ? 'Central Server Hosting'
                    : isOnline
                      ? 'Chamber Server Ready'
                      : 'Offline Chamber Mode'}
                </span>
              </span>
              <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                {counts.cases}M · {counts.drafts}D
              </span>
            </div>
          </>
        )}

        <div
          className={`${
            collapsed ? '' : 'pt-2 border-t border-[#182B49] dark:border-[#1A202C] w-full'
          } flex items-center justify-between gap-2`}
        >
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-xs font-medium text-white truncate">
                {currentUser && !sessionState?.standaloneLocalMode
                  ? `${currentUser.displayName} (${currentUser.role})`
                  : settings.advocateName}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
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
              className="p-2 rounded-lg bg-[#132644] dark:bg-[#0D1119] hover:bg-[#1B3359] dark:hover:bg-[#151B28] text-slate-200 border border-[#243E67] dark:border-[#232B3A] transition-colors shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          ) : settings.lockEnabled ? (
            <button
              type="button"
              onClick={onLockChamber}
              title="Lock Chamber Vault"
              aria-label="Lock Chamber Vault"
              className="p-2 rounded-lg bg-[#132644] dark:bg-[#0D1119] hover:bg-[#1B3359] dark:hover:bg-[#151B28] text-[#D4AE5D] border border-[#243E67] dark:border-[#232B3A] transition-colors shrink-0"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleNavClick('vault')}
              title="Vault & Security Settings"
              aria-label="Vault & Security Settings"
              className="p-2 rounded-lg bg-[#132644] dark:bg-[#0D1119] hover:bg-[#1B3359] dark:hover:bg-[#151B28] text-slate-300 border border-[#243E67] dark:border-[#232B3A] transition-colors shrink-0"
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
      <div className="lg:hidden sticky top-0 z-30 bg-[#0A1628] dark:bg-black text-slate-100 px-4 py-3 border-b border-[#182B49] dark:border-[#1A202C] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            aria-label="Open navigation menu"
            className="p-2 rounded-lg bg-[#132644] dark:bg-[#0D1119] border border-[#243E67] dark:border-[#232B3A] text-slate-200 shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <Menu className="w-5 h-5" />
          </button>
          <AdvocateBandIcon className="w-7 h-7 shrink-0" />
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
          className="px-2.5 py-2 rounded-lg bg-[#132644] dark:bg-[#0D1119] border border-[#243E67] dark:border-[#232B3A] text-slate-200 flex items-center gap-1.5 text-xs shrink-0 min-h-[40px]"
        >
          <Search className="w-4 h-4 text-[#D4AE5D]" />
          <span>Search</span>
        </button>
      </div>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/65 backdrop-blur-[2px] flex"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="w-[280px] max-w-[85vw] h-full bg-[#0A1628] dark:bg-black text-slate-100 border-r border-[#182B49] dark:border-[#1A202C] select-none shadow-2xl">
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Rail (>= lg) */}
      <aside
        className={`hidden lg:flex shrink-0 bg-[#0A1628] dark:bg-black text-slate-100 flex-col border-r border-[#182B49] dark:border-[#1A202C] min-h-screen sticky top-0 h-screen select-none transition-[width] duration-200 ${
          desktopCollapsed ? 'w-[70px]' : 'w-[258px]'
        }`}
      >
        {renderSidebarBody(desktopCollapsed, false)}
      </aside>
    </>
  );
};
