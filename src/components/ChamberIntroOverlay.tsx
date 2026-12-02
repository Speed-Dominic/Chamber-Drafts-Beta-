import React, { useEffect, useRef, useState } from 'react';
import { AdvocateBandIcon } from './AdvocateBandIcon';

export const WELCOME_MIN_DURATION_MS = 3500;
const WELCOME_FADE_OUT_MS = 400;

interface ChamberIntroOverlayProps {
  vaultReady: boolean;
}

function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const ChamberIntroOverlay: React.FC<ChamberIntroOverlayProps> = ({ vaultReady }) => {
  const startTimeRef = useRef<number>(Date.now());
  const [phase, setPhase] = useState<'enter' | 'exit' | 'done'>('enter');
  const [minElapsed, setMinElapsed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(getPrefersReducedMotion);

  // Listen for OS/browser reduced-motion changes cleanly
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Enforce minimum display time measured from initial mount (StrictMode-safe)
  useEffect(() => {
    if (phase !== 'enter' || minElapsed) return;
    const elapsed = Date.now() - startTimeRef.current;
    const remaining = Math.max(0, WELCOME_MIN_DURATION_MS - elapsed);

    const minTimer = window.setTimeout(() => {
      setMinElapsed(true);
    }, remaining);

    return () => window.clearTimeout(minTimer);
  }, [phase, minElapsed]);

  // Begin exit transition only once BOTH minimum display time and app readiness are satisfied
  useEffect(() => {
    if (phase !== 'enter' || !minElapsed || !vaultReady) return;
    if (reducedMotion) {
      setPhase('done');
    } else {
      setPhase('exit');
    }
  }, [phase, minElapsed, vaultReady, reducedMotion]);

  // Smooth fade-out completion timer
  useEffect(() => {
    if (phase !== 'exit') return;
    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, WELCOME_FADE_OUT_MS);
    return () => window.clearTimeout(doneTimer);
  }, [phase]);

  // Block Enter/Space/Escape skipping before minimum time and vault readiness complete
  useEffect(() => {
    if (phase === 'done') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        if (!minElapsed || !vaultReady) {
          e.preventDefault();
          e.stopPropagation();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [phase, minElapsed, vaultReady]);

  if (phase === 'done') return null;

  return (
    <div
      data-testid="chamber-intro-overlay"
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-[100] bg-[#050608] text-white flex flex-col justify-between items-center p-4 sm:p-6 overflow-y-auto select-none ${
        reducedMotion
          ? 'transition-none'
          : 'transition-opacity duration-[400ms] ease-out'
      } ${phase === 'exit' ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      <div className="flex-1 w-full flex items-center justify-center py-6">
        <div className="flex flex-col items-center text-center max-w-md w-full">
          <div className="chamber-intro-emblem mb-5">
            <AdvocateBandIcon className="w-20 h-20 shadow-2xl" animated={!reducedMotion} />
          </div>

          <div className="chamber-intro-rule w-16 h-px bg-white/40 mb-4 origin-center" />

          <h1 className="chamber-intro-title font-serif-legal text-3xl sm:text-4xl font-bold tracking-[0.14em] text-white">
            CHAMBER DRAFT
          </h1>

          <p className="chamber-intro-subtitle mt-2 text-xs tracking-wider text-slate-400">
            High Court of Madhya Pradesh · Legal Drafting Chamber
          </p>

          <p className="mt-6 text-[11px] text-slate-400/90">
            {!vaultReady ? 'Opening Local Chamber Vault...' : 'Preparing Chamber Workspace...'}
          </p>
        </div>
      </div>

      <footer className="w-full shrink-0 pt-3 pb-2 sm:pb-4 px-3 text-center">
        <p className="font-latin-system mx-auto max-w-xl text-xs sm:text-[13px] leading-relaxed tracking-normal text-slate-300/90 break-words">
          Developed by Shalom Benjamin (Advocate, M P High Court)
        </p>
      </footer>
    </div>
  );
};
