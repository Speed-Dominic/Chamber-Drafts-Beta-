import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  KeyRound,
  Laptop,
  Lock,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Tablet,
  UserPlus,
} from 'lucide-react';
import { AuthSessionState } from '../types/legal';
import { AdvocateBandIcon } from './AdvocateBandIcon';
import {
  checkDeviceRegistrationStatus,
  loginToChamber,
  registerRemoteDevice,
  setupInitialAdmin,
} from '../services/centralVaultClient';
import {
  CHAMBER_DURATION,
  CHAMBER_EASE,
  ChamberBadge,
  ChamberButton,
  ChamberInput,
  ChamberProgressBar,
  ChamberSelect,
  SegmentedTabs,
  StatusNotice,
  SurfaceCard,
} from './ui/ChamberPrimitives';

interface AuthGateViewProps {
  sessionState: AuthSessionState;
  onAuthenticated: () => Promise<void>;
}

function guessDefaultDeviceInfo(): { deviceName: string; deviceType: string } {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/ipad/i.test(ua) || (/macintosh/i.test(ua) && /mobile/i.test(ua))) {
    return { deviceName: 'Chamber iPad', deviceType: 'iPad / Tablet' };
  }
  if (/iphone/i.test(ua)) {
    return { deviceName: 'Advocate iPhone', deviceType: 'iPhone' };
  }
  if (/android/i.test(ua)) {
    return {
      deviceName: /mobile/i.test(ua) ? 'Android Phone' : 'Android Tablet',
      deviceType: /mobile/i.test(ua) ? 'Android Phone' : 'Android Tablet',
    };
  }
  if (/macintosh|mac os/i.test(ua)) {
    return { deviceName: 'Chamber MacBook', deviceType: 'Mac' };
  }
  if (/windows/i.test(ua)) {
    return { deviceName: 'Chamber Windows Laptop', deviceType: 'Windows PC' };
  }
  return { deviceName: 'Authorized Chamber Browser', deviceType: 'Desktop Browser' };
}

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  sessionState,
  onAuthenticated,
}) => {
  const defaultTab = sessionState.needsInitialAdminSetup
    ? 'setup_admin'
    : sessionState.deviceStatus === 'unregistered'
      ? 'register_device'
      : 'login';

  const [activeTab, setActiveTab] = useState<'login' | 'register_device' | 'setup_admin'>(
    defaultTab
  );

  // Login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [requiresTotp, setRequiresTotp] = useState(false);

  // Device Registration state
  const guessed = guessDefaultDeviceInfo();
  const [invitationCode, setInvitationCode] = useState('');
  const [deviceName, setDeviceName] = useState(guessed.deviceName);
  const [deviceType, setDeviceType] = useState(guessed.deviceType);
  const [requestedUsername, setRequestedUsername] = useState('');
  const [regStatus, setRegStatus] = useState<{
    registered: boolean;
    deviceId?: string;
    deviceName?: string;
    approvalStatus: string;
    assignedUsername?: string | null;
  }>({
    registered: Boolean(sessionState.deviceStatus && sessionState.deviceStatus !== 'unregistered'),
    deviceId: sessionState.currentDevice?.id,
    deviceName: sessionState.currentDevice?.deviceName,
    approvalStatus: sessionState.deviceStatus || 'unregistered',
  });

  // Initial Admin Setup state
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminDisplayName, setAdminDisplayName] = useState('Chief Advocate');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setRegStatus({
      registered: Boolean(sessionState.deviceStatus && sessionState.deviceStatus !== 'unregistered'),
      deviceId: sessionState.currentDevice?.id,
      deviceName: sessionState.currentDevice?.deviceName,
      approvalStatus: sessionState.deviceStatus || 'unregistered',
    });
  }, [sessionState.deviceStatus, sessionState.currentDevice]);

  const handleCheckApproval = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const status = await checkDeviceRegistrationStatus();
      setRegStatus(status);
      if (status.approvalStatus === 'approved') {
        setInfoMsg(
          `Device approved${status.assignedUsername ? ` for @${status.assignedUsername}` : ''}. Sign in with your Chamber account credentials.`
        );
        setActiveTab('login');
        if (status.assignedUsername && !username) {
          setUsername(status.assignedUsername);
        }
      } else if (status.approvalStatus === 'pending') {
        setInfoMsg('Device request is still waiting for Administrator approval on the host PC.');
      } else {
        setErrorMsg(`Device access status: ${status.approvalStatus}.`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to check device status.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await loginToChamber({
        username: username.trim(),
        password,
        totpCode: requiresTotp ? totpCode.trim() : undefined,
      });
      if (res.requiresTotp && !res.authenticated) {
        setRequiresTotp(true);
        setInfoMsg('Enter the 6-digit Two-Factor Authentication code from your authenticator app.');
        return;
      }
      if (res.authenticated) {
        await onAuthenticated();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await registerRemoteDevice({
        invitationCode: invitationCode.trim(),
        deviceName: deviceName.trim(),
        deviceType,
        requestedUsername: requestedUsername.trim() || undefined,
      });
      setRegStatus({
        registered: true,
        deviceId: res.deviceId,
        deviceName: res.deviceName,
        approvalStatus: res.approvalStatus,
      });
      setInfoMsg(
        `Device registered (${res.deviceId}). Ask the Chamber Draft administrator on the Windows host PC to approve this device under Vault & Security → Network & Device Access.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Device registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminPassword !== adminConfirm) {
      setErrorMsg('Administrator passwords do not match.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await setupInitialAdmin({
        username: adminUsername.trim(),
        displayName: adminDisplayName.trim(),
        password: adminPassword,
      });
      await onAuthenticated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initialize administrator account.');
    } finally {
      setBusy(false);
    }
  };

  const DeviceIcon =
    /ipad|tablet/i.test(deviceType) ? Tablet : /phone/i.test(deviceType) ? Smartphone : Laptop;

  const portalTabs: Array<{ id: 'login' | 'register_device' | 'setup_admin'; label: string }> = [
    { id: 'login', label: 'User Sign In' },
    { id: 'register_device', label: 'Register Device' },
    ...(sessionState.needsInitialAdminSetup
      ? [{ id: 'setup_admin' as const, label: 'Admin Setup' }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0A1628] via-[#132644] to-[#0A1628] dark:bg-black dark:from-black dark:via-[#040B1A] dark:to-black flex items-center justify-center p-4 sm:p-6">
      <SurfaceCard
        padding="lg"
        className="chamber-stage-enter max-w-lg w-full space-y-5 shadow-2xl border-slate-200/90 dark:border-[#20232B]"
      >
        <div className="flex items-center gap-3 pb-4 border-b border-slate-100 dark:border-[#20232B]">
          <AdvocateBandIcon className="w-10 h-10 shrink-0" />
          <div className="min-w-0 flex-1">
            <h1 className="font-serif-legal text-xl font-bold text-[#0A1628] dark:text-white tracking-wide">
              CHAMBER DRAFT
            </h1>
            <p className="text-xs text-slate-500 dark:text-[#A1A1AA] flex items-center gap-1.5">
              <Lock className="w-3 h-3 text-[#B4882E] dark:text-[#60A5FA] shrink-0" />
              <span>Centralized Multi-Device Chamber Portal · Authorized Access Only</span>
            </p>
          </div>
        </div>

        {/* Device Authorization Status Banner */}
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            regStatus.approvalStatus === 'approved'
              ? 'bg-emerald-50 dark:bg-[#16A34A]/10 border-emerald-200 dark:border-[#16A34A]/35 text-emerald-900 dark:text-emerald-200'
              : regStatus.approvalStatus === 'pending'
                ? 'bg-amber-50 dark:bg-[#F59E0B]/10 border-amber-200 dark:border-[#F59E0B]/35 text-amber-900 dark:text-amber-200'
                : 'bg-slate-50 dark:bg-[#0B0B0B] border-slate-200 dark:border-[#20232B] text-slate-700 dark:text-[#A1A1AA]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShieldCheck className="w-4 h-4 shrink-0 opacity-85" />
            <div className="min-w-0">
              <div className="font-semibold flex items-center gap-2 flex-wrap">
                <span>Device Status:</span>
                <ChamberBadge
                  tone={
                    regStatus.approvalStatus === 'approved'
                      ? 'success'
                      : regStatus.approvalStatus === 'pending'
                        ? 'warning'
                        : 'neutral'
                  }
                  size="sm"
                >
                  {regStatus.approvalStatus.toUpperCase()}
                </ChamberBadge>
                {regStatus.deviceName && (
                  <span className="font-normal opacity-85 truncate">({regStatus.deviceName})</span>
                )}
              </div>
              {regStatus.deviceId && (
                <div className="text-[11px] font-mono-tabular opacity-80 truncate mt-0.5">
                  ID: {regStatus.deviceId}
                </div>
              )}
            </div>
          </div>

          {regStatus.registered && regStatus.approvalStatus !== 'approved' && (
            <ChamberButton
              variant="secondary"
              size="sm"
              onClick={handleCheckApproval}
              disabled={busy}
            >
              <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
              <span>Check</span>
            </ChamberButton>
          )}
        </div>

        {/* Portal Mode Tabs */}
        <SegmentedTabs<'login' | 'register_device' | 'setup_admin'>
          className="w-full"
          value={activeTab}
          onChange={(next) => {
            setActiveTab(next);
            setErrorMsg(null);
          }}
          items={portalTabs}
        />

        {errorMsg && <StatusNotice tone="error" message={errorMsg} />}
        {infoMsg && <StatusNotice tone="success" message={infoMsg} />}
        <ChamberProgressBar active={busy} />

        <AnimatePresence mode="wait" initial={false}>
        {/* TAB 1: LOGIN */}
        {activeTab === 'login' && (
          <motion.form
            key="login"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
            onSubmit={handleLogin}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Username
              </label>
              <ChamberInput
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter your Chamber username"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Password
              </label>
              <ChamberInput
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your Chamber password"
              />
            </div>

            {requiresTotp && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  2FA Authenticator Code (6 digits)
                </label>
                <ChamberInput
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456"
                  className="font-mono-tabular tracking-widest"
                />
              </div>
            )}

            <ChamberButton type="submit" variant="primary" size="md" disabled={busy} className="w-full">
              {busy ? 'Verifying Credentials...' : 'Sign In to Chamber Draft'}
            </ChamberButton>

            {regStatus.approvalStatus === 'unregistered' && (
              <p className="text-[11px] text-slate-500 dark:text-[#A1A1AA] text-center">
                New iPad or laptop? Switch to{' '}
                <button
                  type="button"
                  onClick={() => setActiveTab('register_device')}
                  className="font-semibold text-[#9A7020] dark:text-[#60A5FA] hover:underline"
                >
                  Register Device
                </button>{' '}
                using an invitation code issued by your administrator.
              </p>
            )}
          </motion.form>
        )}

        {/* TAB 2: REGISTER DEVICE */}
        {activeTab === 'register_device' && (
          <motion.form
            key="register_device"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
            onSubmit={handleRegisterDevice}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Administrator Invitation Code
              </label>
              <ChamberInput
                type="text"
                required
                value={invitationCode}
                onChange={(e) => setInvitationCode(e.target.value.toUpperCase())}
                placeholder="CHMB-XXXX-XXXX-XXXX"
                className="font-mono-tabular uppercase"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Device Name
                </label>
                <ChamberInput
                  type="text"
                  required
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="e.g., Junior Advocate iPad"
                  leftIcon={<DeviceIcon className="w-4 h-4" />}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Device Type
                </label>
                <ChamberSelect
                  value={deviceType}
                  onChange={(e) => setDeviceType(e.target.value)}
                >
                  <option value="iPad / Tablet">iPad / Tablet</option>
                  <option value="Windows PC">Windows Laptop / PC</option>
                  <option value="Mac">MacBook / iMac</option>
                  <option value="iPhone">iPhone</option>
                  <option value="Android Tablet">Android Tablet</option>
                  <option value="Android Phone">Android Phone</option>
                  <option value="Desktop Browser">Desktop Browser</option>
                </ChamberSelect>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                Requested Chamber Username (Optional)
              </label>
              <ChamberInput
                type="text"
                value={requestedUsername}
                onChange={(e) => setRequestedUsername(e.target.value)}
                placeholder="e.g., associate1"
              />
            </div>

            <ChamberButton type="submit" variant="gold" size="md" disabled={busy} className="w-full">
              <KeyRound className="w-4 h-4" />
              <span>{busy ? 'Submitting Request...' : 'Request Device Authorization'}</span>
            </ChamberButton>
          </motion.form>
        )}

        {/* TAB 3: INITIAL ADMIN SETUP */}
        {activeTab === 'setup_admin' && sessionState.needsInitialAdminSetup && (
          <motion.form
            key="setup_admin"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: CHAMBER_DURATION.base, ease: CHAMBER_EASE }}
            onSubmit={handleSetupAdmin}
            className="space-y-3.5"
          >
            <StatusNotice
              tone="info"
              message="Create the primary Administrator account for this Windows Chamber server. Passwords are hashed locally with Argon2id."
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Admin Username
                </label>
                <ChamberInput
                  type="text"
                  required
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Advocate Display Name
                </label>
                <ChamberInput
                  type="text"
                  required
                  value={adminDisplayName}
                  onChange={(e) => setAdminDisplayName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Password (min 8 chars)
                </label>
                <ChamberInput
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-[#A1A1AA] mb-1">
                  Confirm Password
                </label>
                <ChamberInput
                  type="password"
                  required
                  minLength={8}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                />
              </div>
            </div>
            <ChamberButton type="submit" variant="primary" size="md" disabled={busy} className="w-full">
              <UserPlus className="w-4 h-4" />
              <span>Initialize Chamber Administrator &amp; Sign In</span>
            </ChamberButton>
          </motion.form>
        )}
        </AnimatePresence>
      </SurfaceCard>
    </div>
  );
};
