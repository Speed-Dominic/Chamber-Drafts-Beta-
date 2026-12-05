import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  History,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Upload,
  AlertCircle,
  LogOut,
  Smartphone,
} from 'lucide-react';
import { AuditLogEntry, AuthSessionState, SecuritySettings } from '../types/legal';
import {
  decryptVaultBackup,
  encryptVaultBackup,
  sha256Hex,
  VaultState,
} from '../services/localVault';
import { AiServerStatus } from './CustomizeChamberModal';
import { maskApiKeyPreview } from '../services/aiClient';
import { NetworkDeviceAccessPanel } from './NetworkDeviceAccessPanel';
import {
  changeOwnPassword,
  disableOwnTotp,
  setupOwnTotp,
  verifyOwnTotp,
} from '../services/centralVaultClient';
import {
  ChamberBadge,
  ChamberButton,
  ChamberInput,
  ChamberProgressBar,
  ChamberRevealSection,
  StatusNotice,
  SurfaceCard,
} from './ui/ChamberPrimitives';

interface VaultSecurityViewProps {
  vaultState: VaultState;
  settings: SecuritySettings;
  auditLog: AuditLogEntry[];
  aiServerStatus: AiServerStatus;
  sessionState?: AuthSessionState | null;
  onSessionRefresh?: () => Promise<void>;
  onVaultRefresh?: () => Promise<void>;
  onLogout?: () => Promise<void>;
  onRefreshAiStatus: (overrideApiKey?: string) => Promise<AiServerStatus>;
  onOpenCustomize: (tab: 'theme' | 'ai') => void;
  onUpdateSettings: (next: SecuritySettings) => Promise<void>;
  onRestoreVault: (restored: VaultState) => Promise<void>;
  onLockNow: () => void;
  onLogAudit: (
    action: string,
    category: 'Case' | 'Draft' | 'Document' | 'Template' | 'Cloud AI' | 'Security',
    details: string
  ) => Promise<void>;
}

export const VaultSecurityView: React.FC<VaultSecurityViewProps> = ({
  vaultState,
  settings,
  auditLog,
  aiServerStatus,
  sessionState,
  onSessionRefresh,
  onVaultRefresh,
  onLogout,
  onRefreshAiStatus,
  onOpenCustomize,
  onUpdateSettings,
  onRestoreVault,
  onLockNow,
  onLogAudit,
}) => {
  const backupFileRef = useRef<HTMLInputElement | null>(null);
  const currentUser = sessionState?.currentUser || null;
  const isAdmin = !currentUser || currentUser.role === 'admin';
  const isAuthenticatedUser = Boolean(sessionState && !sessionState.standaloneLocalMode && currentUser);

  const [advocateName, setAdvocateName] = useState(settings.advocateName);
  const [chamberLocation, setChamberLocation] = useState(settings.chamberLocation);
  const [enrollmentNo, setEnrollmentNo] = useState(settings.enrollmentNo);

  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');

  const [backupPassphrase, setBackupPassphrase] = useState('');
  const [restorePassphrase, setRestorePassphrase] = useState('');
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Self-service password & TOTP 2FA state
  const [curPwd, setCurPwd] = useState('');
  const [nextAccountPwd, setNextAccountPwd] = useState('');
  const [totpSecretData, setTotpSecretData] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpDisablePwd, setTotpDisablePwd] = useState('');

  const isAmoled = settings.theme === 'amoled';

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await changeOwnPassword(curPwd, nextAccountPwd);
      setCurPwd('');
      setNextAccountPwd('');
      setNotice({ type: 'success', msg: 'Your Chamber account password has been updated.' });
    } catch (err) {
      setNotice({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Unable to update password.',
      });
    }
  };

  const handleStartTotpSetup = async () => {
    try {
      const data = await setupOwnTotp();
      setTotpSecretData(data);
    } catch (err) {
      setNotice({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Unable to start 2FA setup.',
      });
    }
  };

  const handleConfirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await verifyOwnTotp(totpVerifyCode);
      setTotpSecretData(null);
      setTotpVerifyCode('');
      if (onSessionRefresh) await onSessionRefresh();
      setNotice({ type: 'success', msg: 'Two-Factor Authentication (TOTP) enabled for your account.' });
    } catch (err) {
      setNotice({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Invalid 2FA verification code.',
      });
    }
  };

  const handleDisableTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await disableOwnTotp(totpDisablePwd);
      setTotpDisablePwd('');
      if (onSessionRefresh) await onSessionRefresh();
      setNotice({ type: 'success', msg: 'Two-Factor Authentication disabled.' });
    } catch (err) {
      setNotice({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Unable to disable 2FA.',
      });
    }
  };

  const handleSaveProfileAndPrivacy = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: SecuritySettings = {
      ...settings,
      advocateName: advocateName.trim() || settings.advocateName,
      chamberLocation: chamberLocation.trim() || settings.chamberLocation,
      enrollmentNo: enrollmentNo.trim() || settings.enrollmentNo,
    };
    await onUpdateSettings(next);
    await onLogAudit('Updated Advocate Profile', 'Security', next.advocateName);
    setNotice({ type: 'success', msg: 'Advocate chamber profile saved locally.' });
  };

  const handleSetPasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasscode.length < 4) {
      setNotice({ type: 'error', msg: 'Passcode must be at least 4 characters.' });
      return;
    }
    if (newPasscode !== confirmPasscode) {
      setNotice({ type: 'error', msg: 'Passcodes do not match.' });
      return;
    }
    const hash = await sha256Hex(newPasscode);
    const next: SecuritySettings = {
      ...settings,
      lockEnabled: true,
      passcodeHash: hash,
    };
    await onUpdateSettings(next);
    await onLogAudit('Enabled Chamber Vault Passcode Lock', 'Security', 'SHA-256 passcode configured.');
    setNewPasscode('');
    setConfirmPasscode('');
    setNotice({ type: 'success', msg: 'Private Chamber Lock enabled and stored locally.' });
  };

  const handleDisablePasscode = async () => {
    const next: SecuritySettings = {
      ...settings,
      lockEnabled: false,
      passcodeHash: undefined,
    };
    await onUpdateSettings(next);
    await onLogAudit('Disabled Chamber Vault Passcode Lock', 'Security', 'Lock removed by advocate.');
    setNotice({ type: 'success', msg: 'Chamber Lock disabled.' });
  };

  const handleTogglePrivacyFlag = async (
    key: 'redactBeforeCloudAI' | 'requireManualCloudConfirmation'
  ) => {
    const next: SecuritySettings = {
      ...settings,
      [key]: !settings[key],
    };
    await onUpdateSettings(next);
    await onLogAudit('Updated Cloud AI Privacy Setting', 'Security', `${key}: ${next[key]}`);
  };

  const handleCheckApi = async () => {
    setIsTestingApi(true);
    try {
      const res = await onRefreshAiStatus(settings.customGeminiApiKey || '');
      setNotice({
        type: res.aiConfigured ? 'success' : 'error',
        msg: res.aiConfigured
          ? res.keySource === 'chamber_app'
            ? `In-App Chamber Gemini API key (${maskApiKeyPreview(settings.customGeminiApiKey) || 'active'}) is ready for Cloud AI drafting.`
            : 'Server environment GEMINI_API_KEY is active and ready for Cloud AI drafting.'
          : res.reachable
            ? 'Server reachable, but no Gemini API key is configured. Click "Configure API Key" to add one inside the app.'
            : 'Unable to reach /api/health.',
      });
    } finally {
      setIsTestingApi(false);
    }
  };

  const handleExportEncryptedBackup = async () => {
    if (backupPassphrase.length < 6) {
      setNotice({
        type: 'error',
        msg: 'Enter a backup encryption passphrase (at least 6 characters).',
      });
      return;
    }
    try {
      const encrypted = await encryptVaultBackup(vaultState, backupPassphrase);
      const blob = new Blob([encrypted], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ChamberDraft_Backup_${new Date().toISOString().slice(0, 10)}.chamber`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);

      const now = new Date().toISOString();
      await onUpdateSettings({ ...settings, lastBackupAt: now });
      await onLogAudit('Exported Encrypted Chamber Backup', 'Security', 'AES-256-GCM .chamber file');
      setBackupPassphrase('');
      setNotice({ type: 'success', msg: 'Encrypted .chamber backup exported to your computer.' });
    } catch {
      setNotice({ type: 'error', msg: 'Failed to create encrypted backup.' });
    }
  };

  const handleRestoreEncryptedBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!restorePassphrase) {
      setNotice({
        type: 'error',
        msg: 'Enter the backup decryption passphrase first before selecting the .chamber file.',
      });
      if (backupFileRef.current) backupFileRef.current.value = '';
      return;
    }
    try {
      const text = await file.text();
      const restored = await decryptVaultBackup(text, restorePassphrase);
      await onRestoreVault(restored);
      setRestorePassphrase('');
      setNotice({ type: 'success', msg: 'Encrypted Chamber Vault restored successfully.' });
    } catch {
      setNotice({
        type: 'error',
        msg: 'Decryption failed. Verify your passphrase and .chamber backup file.',
      });
    } finally {
      if (backupFileRef.current) backupFileRef.current.value = '';
    }
  };

  return (
    <div className="space-y-6 chamber-stage-enter">
      <ChamberProgressBar active={isTestingApi} />
      {notice && (
        <StatusNotice
          tone={notice.type}
          message={notice.msg}
          onDismiss={() => setNotice(null)}
        />
      )}

      {/* Account Session & Self-Service Password / 2FA (for authenticated multi-device users & admins) */}
      {isAuthenticatedUser && currentUser && (
        <ChamberRevealSection>
        <SurfaceCard className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-[#20232B] pb-3">
            <div>
              <h2 className="text-base font-semibold text-[#0A1628] dark:text-white">
                Signed-In Chamber Account &amp; Two-Factor Security
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#A1A1AA] mt-0.5">
                User: <strong>{currentUser.displayName}</strong> (@{currentUser.username}) · Role:{' '}
                <span className="uppercase font-semibold">{currentUser.role}</span>
                {sessionState?.currentDevice ? ` · Device: ${sessionState.currentDevice.deviceName}` : ''}
              </p>
            </div>
            {onLogout && (
              <ChamberButton
                variant="secondary"
                size="sm"
                onClick={() => void onLogout()}
                className="border-red-300 dark:border-red-500/35 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </ChamberButton>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form onSubmit={handleChangeOwnPassword} className="space-y-2.5 text-xs">
              <div className="font-semibold text-[#0A1628] dark:text-white">
                Change Account Password (Argon2id)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <ChamberInput
                  type="password"
                  inputSize="sm"
                  required
                  value={curPwd}
                  onChange={(e) => setCurPwd(e.target.value)}
                  placeholder="Current password"
                />
                <ChamberInput
                  type="password"
                  inputSize="sm"
                  required
                  minLength={8}
                  value={nextAccountPwd}
                  onChange={(e) => setNextAccountPwd(e.target.value)}
                  placeholder="New password (8+ chars)"
                />
              </div>
              <ChamberButton type="submit" variant="primary" size="sm">
                Update Account Password
              </ChamberButton>
            </form>

            <div className="space-y-2.5 text-xs">
              <div className="font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#B4882E] dark:text-[#60A5FA]" />
                <span>Two-Factor Authentication (TOTP Authenticator)</span>
              </div>
              {currentUser.totpEnabled ? (
                <form onSubmit={handleDisableTotp} className="flex flex-wrap items-center gap-2">
                  <ChamberBadge tone="success">Active on your account</ChamberBadge>
                  <ChamberInput
                    type="password"
                    inputSize="sm"
                    required
                    value={totpDisablePwd}
                    onChange={(e) => setTotpDisablePwd(e.target.value)}
                    placeholder="Password to disable 2FA"
                    className="w-auto"
                  />
                  <ChamberButton
                    type="submit"
                    variant="secondary"
                    size="sm"
                    className="border-red-300 dark:border-red-500/35 text-red-700 dark:text-red-300"
                  >
                    Disable 2FA
                  </ChamberButton>
                </form>
              ) : totpSecretData ? (
                <form onSubmit={handleConfirmTotp} className="space-y-2">
                  <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] font-mono-tabular break-all text-slate-700 dark:text-slate-200">
                    Secret Key: <strong>{totpSecretData.secret}</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <ChamberInput
                      type="text"
                      inputSize="sm"
                      required
                      maxLength={6}
                      value={totpVerifyCode}
                      onChange={(e) => setTotpVerifyCode(e.target.value)}
                      placeholder="6-digit authenticator code"
                      className="font-mono-tabular"
                    />
                    <ChamberButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      className="bg-emerald-700 hover:bg-emerald-800 dark:bg-[#16A34A] dark:hover:bg-emerald-500"
                    >
                      Verify &amp; Enable
                    </ChamberButton>
                  </div>
                </form>
              ) : (
                <ChamberButton
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleStartTotpSetup()}
                >
                  Configure 2FA Authenticator
                </ChamberButton>
              )}
            </div>
          </div>
        </SurfaceCard>
        </ChamberRevealSection>
      )}

      {/* PART 3: NETWORK & DEVICE ACCESS SUBSECTION (Administrator Only) */}
      {isAdmin && sessionState && onSessionRefresh && onVaultRefresh && (
        <ChamberRevealSection>
          <NetworkDeviceAccessPanel
            sessionState={sessionState}
            onSessionRefresh={onSessionRefresh}
            onVaultRefresh={onVaultRefresh}
          />
        </ChamberRevealSection>
      )}

      {!isAdmin && (
        <SurfaceCard className="text-xs text-slate-600 dark:text-[#A1A1AA]">
          Server configuration, user/device administration, master templates, and security audit logs are restricted to the Chamber Draft administrator on the host Windows PC.
        </SurfaceCard>
      )}

      {isAdmin && (
      <ChamberRevealSection className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 6 Cols: Customization, AI Access, Profile & Chamber Lock */}
        <div className="lg:col-span-6 space-y-6">
          {/* Display Theme & Server AI Setup */}
          <SurfaceCard className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#20232B] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
                <h2 className="text-base font-semibold text-[#0A1628] dark:text-white">
                  Chamber Appearance &amp; AI Access
                </h2>
              </div>
              <button
                type="button"
                onClick={() => onOpenCustomize('ai')}
                className="text-xs font-medium text-[#9A7020] dark:text-[#60A5FA] hover:underline whitespace-nowrap"
              >
                Open Full Setup
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'light' })}
                className={`px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition-all ${
                  !isAmoled
                    ? 'bg-[#0A1628] text-white border-[#0A1628] shadow-xs'
                    : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:border-slate-300 dark:hover:border-[#2E3440]'
                }`}
              >
                <Sun className="w-3.5 h-3.5 text-[#C59B43] dark:text-[#A1A1AA]" />
                Parchment Light
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ ...settings, theme: 'amoled' })}
                className={`px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center justify-center gap-2 transition-all ${
                  isAmoled
                    ? 'bg-[#1677FF] text-white border-[#1677FF] shadow-[0_2px_12px_-2px_rgba(22,119,255,0.35)]'
                    : 'bg-slate-50 dark:bg-[#0B0B0B] text-slate-700 dark:text-[#A1A1AA] border-slate-200 dark:border-[#20232B] hover:border-slate-300'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                AMOLED Obsidian
              </button>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-[#20232B] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#0A1628] dark:text-white flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#B4882E] dark:text-[#60A5FA]" />
                  <span>Gemini Cloud AI Status</span>
                </div>
                <div className="text-xs flex items-center gap-1.5">
                  {aiServerStatus.aiConfigured ? (
                    <span className="text-emerald-700 dark:text-emerald-400 flex items-center gap-1 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {aiServerStatus.keySource === 'chamber_app'
                        ? `Active via In-App Key (${maskApiKeyPreview(settings.customGeminiApiKey) || 'Saved'})`
                        : 'Active via Server GEMINI_API_KEY'}
                    </span>
                  ) : (
                    <span className="text-amber-700 dark:text-amber-400 flex items-center gap-1 font-medium">
                      <AlertCircle className="w-3.5 h-3.5" />
                      No API Key configured yet
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <ChamberButton
                  variant="secondary"
                  size="sm"
                  onClick={handleCheckApi}
                  disabled={isTestingApi}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTestingApi ? 'animate-spin' : ''}`} />
                  Test API
                </ChamberButton>
                <ChamberButton
                  variant="gold"
                  size="sm"
                  onClick={() => onOpenCustomize('ai')}
                >
                  Configure API Key
                </ChamberButton>
              </div>
            </div>
          </SurfaceCard>

          {/* Advocate Profile */}
          <SurfaceCard>
            <h2 className="text-base font-semibold text-[#0A1628] dark:text-white border-b border-slate-100 dark:border-[#20232B] pb-3">
              Advocate Chamber Profile (Appears in Court Signature Blocks)
            </h2>
            <form onSubmit={handleSaveProfileAndPrivacy} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Advocate Name
                </label>
                <ChamberInput
                  type="text"
                  value={advocateName}
                  onChange={(e) => setAdvocateName(e.target.value)}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    State Bar Enrollment No.
                  </label>
                  <ChamberInput
                    type="text"
                    value={enrollmentNo}
                    onChange={(e) => setEnrollmentNo(e.target.value)}
                    className="font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Chamber Location
                  </label>
                  <ChamberInput
                    type="text"
                    value={chamberLocation}
                    onChange={(e) => setChamberLocation(e.target.value)}
                  />
                </div>
              </div>
              <ChamberButton type="submit" variant="primary" size="sm">
                Save Chamber Profile
              </ChamberButton>
            </form>
          </SurfaceCard>

          {/* Private Login / Chamber Lock */}
          <SurfaceCard className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#20232B] pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
                <h2 className="text-base font-semibold text-[#0A1628] dark:text-white">
                  Private Login &amp; Chamber Vault Lock
                </h2>
              </div>
              {settings.lockEnabled && (
                <ChamberButton variant="secondary" size="sm" onClick={onLockNow}>
                  <Lock className="w-3.5 h-3.5" />
                  Lock Now
                </ChamberButton>
              )}
            </div>

            <form onSubmit={handleSetPasscode} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ChamberInput
                  type="password"
                  value={newPasscode}
                  onChange={(e) => setNewPasscode(e.target.value)}
                  placeholder="New Chamber Passcode"
                />
                <ChamberInput
                  type="password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Confirm Passcode"
                />
              </div>
              <div className="flex items-center gap-3">
                <ChamberButton type="submit" variant="gold" size="sm">
                  {settings.lockEnabled ? 'Update Passcode' : 'Enable Passcode Lock'}
                </ChamberButton>
                {settings.lockEnabled && (
                  <ChamberButton
                    variant="secondary"
                    size="sm"
                    onClick={handleDisablePasscode}
                  >
                    Disable Lock
                  </ChamberButton>
                )}
              </div>
            </form>
          </SurfaceCard>

          {/* Cloud AI Confidentiality Controls */}
          <SurfaceCard className="space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-[#20232B] pb-3">
              <ShieldCheck className="w-4 h-4 text-[#0A1628] dark:text-[#60A5FA]" />
              <h2 className="text-base font-semibold text-[#0A1628] dark:text-white">
                Cloud AI Confidentiality &amp; Key Governance
              </h2>
            </div>

            <label className="flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.redactBeforeCloudAI}
                onChange={() => handleTogglePrivacyFlag('redactBeforeCloudAI')}
                className="mt-0.5 rounded border-slate-300 dark:border-[#20232B] accent-[#0A1628] dark:accent-[#1677FF]"
              />
              <span>
                <strong className="text-[#0A1628] dark:text-white block">
                  Default to PII Redaction Before Cloud AI Calls
                </strong>
                Automatically masks names, addresses, mobile numbers, IDs, and crime numbers locally before transmitting a brief to the server-side AI endpoint.
              </span>
            </label>

            <label className="flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.requireManualCloudConfirmation}
                onChange={() => handleTogglePrivacyFlag('requireManualCloudConfirmation')}
                className="mt-0.5 rounded border-slate-300 dark:border-[#20232B] accent-[#0A1628] dark:accent-[#1677FF]"
              />
              <span>
                <strong className="text-[#0A1628] dark:text-white block">
                  Require Manual Payload Inspection Prior to Cloud AI
                </strong>
                Prevents automatic background transmission; advocate reviews the exact outbound payload before clicking confirm.
              </span>
            </label>

            <div className="p-3 bg-slate-50 dark:bg-[#0B0B0B] border border-slate-200 dark:border-[#20232B] rounded-xl text-xs text-slate-600 dark:text-[#A1A1AA]">
              In-app Gemini API keys are kept locally inside your Chamber Vault and forwarded only through the app&apos;s own <span className="font-mono-tabular">/api/*</span> gateway (with optional <span className="font-mono-tabular">.env</span> <span className="font-mono-tabular">GEMINI_API_KEY</span> fallback when cleared).
            </div>
          </SurfaceCard>
        </div>

        {/* Right 6 Cols: Encrypted Backup, Local Storage & Audit History */}
        <div className="lg:col-span-6 space-y-6">
          {/* Encrypted Backup */}
          <SurfaceCard className="space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#20232B] pb-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-[#B4882E] dark:text-[#60A5FA]" />
                <h2 className="text-base font-semibold text-[#0A1628] dark:text-white">
                  Encrypted Local Vault Backup (AES-256-GCM)
                </h2>
              </div>
              {settings.lastBackupAt && (
                <ChamberBadge tone="neutral" className="font-mono-tabular">
                  Last backup: {new Date(settings.lastBackupAt).toLocaleDateString('en-IN')}
                </ChamberBadge>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Export Encrypted .chamber Archive
                </label>
                <ChamberInput
                  type="password"
                  inputSize="sm"
                  value={backupPassphrase}
                  onChange={(e) => setBackupPassphrase(e.target.value)}
                  placeholder="Encryption passphrase"
                />
                <ChamberButton
                  variant="primary"
                  size="sm"
                  onClick={handleExportEncryptedBackup}
                  className="w-full"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Encrypted Backup
                </ChamberButton>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Restore from .chamber Archive
                </label>
                <ChamberInput
                  type="password"
                  inputSize="sm"
                  value={restorePassphrase}
                  onChange={(e) => setRestorePassphrase(e.target.value)}
                  placeholder="Decryption passphrase"
                />
                <label className="w-full min-h-[34px] py-1.5 px-3 text-xs font-medium border border-slate-200 dark:border-[#20232B] bg-white dark:bg-[#101010] text-slate-700 dark:text-white rounded-xl hover:bg-slate-50 dark:hover:bg-[#16181E] cursor-pointer flex items-center justify-center gap-1.5 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Select .chamber File
                  <input
                    ref={backupFileRef}
                    type="file"
                    accept=".chamber,application/json"
                    onChange={handleRestoreEncryptedBackup}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </SurfaceCard>

          {/* Local Windows Architecture Note */}
          <SurfaceCard className="space-y-2">
            <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white">
              Local-First &amp; Windows Desktop Deployment Blueprint
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#A1A1AA] leading-relaxed">
              This interactive web chamber stores all cases, drafts, master `.docx` templates, generated DOCX/PDF files, and knowledge notes locally in your browser’s IndexedDB vault — enabling offline drafting, editing, and DOCX/PDF export without cloud databases. For native Windows desktop installation (`C:\ChamberDraft\`), the modular frontend connects identically to a local Python FastAPI + SQLite + `python-docx` + LibreOffice (headless PDF) + optional local LLM backend.
            </p>
          </SurfaceCard>

          {/* Audit History */}
          <SurfaceCard padding="none" className="overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#20232B] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[#0A1628] dark:text-[#60A5FA]" />
                <h2 className="text-sm font-semibold text-[#0A1628] dark:text-white">
                  Local Chamber Audit History
                </h2>
              </div>
              <ChamberBadge tone="neutral" className="font-sans tabular-nums">
                {auditLog.length} events
              </ChamberBadge>
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-[#20232B]">
              {auditLog.map((entry) => (
                <div key={entry.id} className="px-5 py-2.5 text-xs hover:bg-slate-50/70 dark:hover:bg-[#0B0B0B] transition-colors">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#0A1628] dark:text-white">
                      {entry.action}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-400 dark:text-[#71717A]">
                      {new Date(entry.timestamp).toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-[#A1A1AA] mt-0.5">
                    {entry.category} · {entry.details}
                  </div>
                </div>
              ))}
            </div>
          </SurfaceCard>
        </div>
      </ChamberRevealSection>
      )}
    </div>
  );
};
