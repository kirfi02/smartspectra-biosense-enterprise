import React, { useState } from 'react';
import {
  HeartPulse,
  ShieldCheck,
  History,
  Camera,
  LogIn,
  AlertTriangle,
  Sparkles
} from 'lucide-react';
import { signInWithGoogle } from '../firebase';

interface AuthGateProps {
  clinicalNotice?: string;
}

export const AuthGate: React.FC<AuthGateProps> = ({ clinicalNotice }) => {
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed-by-user')
          ? 'Sign-in window was closed before completing Google authentication.'
          : err instanceof Error && err.message.includes('unauthorized-domain')
            ? 'This domain is not yet authorized in Firebase Authentication. Contact the administrator.'
            : 'Unable to sign in with Google right now. Please allow popups and try again.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Brand & Value Column */}
        <div className="lg:col-span-7 glass-panel rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center">
                <HeartPulse className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <span className="font-bold text-lg text-white tracking-tight block">
                  SmartSpectra BioSense
                </span>
                <span className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">
                  Optical rPPG &amp; Telemetry Platform
                </span>
              </div>
            </div>

            <h1 className="text-2xl sm:text-4xl font-bold text-white tracking-tight leading-tight">
              Sign in to access your private biometric workspace
            </h1>

            <p className="text-slate-400 text-sm sm:text-base leading-relaxed">
              Every heart rate, HRV, and focus session is linked strictly to your verified Google account so your full 24-hour trends, alert zones, and session archive stay available even after you sign out or switch devices.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="glass-subpanel rounded-xl p-3.5 space-y-1.5">
              <Camera className="w-4 h-4 text-cyan-400" />
              <p className="text-xs font-semibold text-white">Local Optical Sensing</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Video frames stay strictly in browser memory with zero server recording.
              </p>
            </div>

            <div className="glass-subpanel rounded-xl p-3.5 space-y-1.5">
              <History className="w-4 h-4 text-emerald-400" />
              <p className="text-xs font-semibold text-white">Persistent History</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Sign out and return anytime to restore your saved sessions and HRV trends.
              </p>
            </div>

            <div className="glass-subpanel rounded-xl p-3.5 space-y-1.5">
              <Sparkles className="w-4 h-4 text-indigo-400" />
              <p className="text-xs font-semibold text-white">Guided Wellbeing</p>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                4-7-8 breath pacer, custom HR zones, and AI biofeedback coaching.
              </p>
            </div>
          </div>
        </div>

        {/* Right Sign-In Action Card */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <ShieldCheck className="w-6 h-6" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-white">Google Account Required</h2>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Authenticate with your Google account to unlock optical sensing, save biometric trends, and access your personal telemetry history.
              </p>
            </div>

            {authError && (
              <div className="bg-rose-500/10 border border-rose-500/35 text-rose-300 px-3.5 py-2.5 rounded-xl flex items-start space-x-2 text-xs">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="w-full min-h-[48px] flex items-center justify-center space-x-2.5 px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{signingIn ? 'Signing in with Google...' : 'Sign in with Google'}</span>
            </button>
          </div>

          <div className="glass-subpanel rounded-xl p-3.5 space-y-1.5 text-[11px] text-slate-400 leading-relaxed">
            <p className="font-mono uppercase tracking-wider text-amber-300 text-[10px]">
              Wellness &amp; Non-Diagnostic Notice
            </p>
            <p>
              {clinicalNotice ||
                'Webcam-based optical rPPG provides wellness and research estimates only and is not a medical or diagnostic device.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
