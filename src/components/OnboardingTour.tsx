import React, { useState } from 'react';
import { Camera, ShieldCheck, BarChart3, ArrowRight, X, CheckCircle2, HeartPulse } from 'lucide-react';

interface OnboardingTourProps {
  isOpen: boolean;
  onClose: () => void;
  onEnableCamera: () => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  isOpen,
  onClose,
  onEnableCamera
}) => {
  const [step, setStep] = useState<number>(1);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="glass-panel rounded-2xl max-w-lg w-full p-6 sm:p-7 relative space-y-6">
        <button
          onClick={onClose}
          aria-label="Close guide"
          className="absolute top-5 right-5 text-slate-400 hover:text-white p-2 rounded-lg glass-subpanel transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Step Indicator */}
        <div className="flex items-center space-x-2 pr-10">
          {[1, 2, 3, 4].map((s) => (
            <div
              key={s}
              className={`h-1 rounded-full flex-1 transition-colors ${
                s <= step ? 'bg-cyan-500' : 'bg-slate-800'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-3 text-center py-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <HeartPulse className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-white">Welcome to SmartSpectra BioSense</h2>
            <p className="text-slate-400 text-sm leading-relaxed">
              An enterprise human-sensing workspace powered by CHROM optical rPPG and MediaPipe Face Mesh tracking.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 text-center py-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Camera className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-white">Camera &amp; Lighting Calibration</h2>
            <p className="text-slate-400 text-sm leading-relaxed">
              Face an even light source so SmartSpectra can isolate forehead skin micro-pulsation for accurate pulse and HRV extraction.
            </p>
            <button
              onClick={() => {
                onEnableCamera();
                setStep(3);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              Enable Camera Now
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3 text-center py-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <BarChart3 className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-white">Clinical Analytics &amp; Cloud Sync</h2>
            <p className="text-slate-400 text-sm leading-relaxed">
              Sign in with Google to save biometric sessions to Firestore and export clinical PDF and CSV audit reports.
            </p>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3 text-center py-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <h2 className="text-xl font-bold text-white">Zero-Trust Local Processing</h2>
            <p className="text-slate-400 text-sm leading-relaxed">
              Video frames are processed exclusively inside browser memory. No video stream is ever recorded or uploaded.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between pt-4 border-t border-slate-800">
          <button
            onClick={() => setStep(s => Math.max(1, s - 1))}
            disabled={step === 1}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-white disabled:opacity-30"
          >
            Back
          </button>

          {step < 4 ? (
            <button
              onClick={() => setStep(s => s + 1)}
              className="min-h-[40px] flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              <span>Next</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={onClose}
              className="min-h-[40px] flex items-center space-x-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Enter Workspace</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
