import React from 'react';
import {
  Activity,
  Camera,
  Cpu,
  Gamepad2,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  Sliders,
  ArrowRight,
  BarChart3,
  CheckCircle2
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import { LiveCameraWidget } from './LiveCameraWidget';
import { BiometricTrendChart } from './BiometricTrendChart';
import { HrZoneConfig } from '../utils/hrZoneAlerts';
import {
  SparklineCurve,
  RadialArcGauge,
  RespirationSineWave,
  OpticalStandbySchematic,
  WorkspacePreviewGraphic
} from './ClinicalGraphics';

interface DashboardProps {
  setCurrentTab: (tab: string) => void;
  metrics: BiometricMetrics;
  isCameraActive: boolean;
  toggleCamera: () => void;
  currentUser: FirebaseUser | null;
  hrZoneConfig: HrZoneConfig;
  isAdmin?: boolean;
  clinicalNotice?: string;
}

export const Dashboard: React.FC<DashboardProps> = ({
  setCurrentTab,
  metrics,
  isCameraActive,
  toggleCamera,
  currentUser,
  hrZoneConfig,
  isAdmin = false,
  clinicalNotice = 'Optical webcam rPPG estimates wellness trends only and is not a diagnostic medical device.'
}) => {
  const hasValidHr = isCameraActive && metrics.heartRate >= 35;
  return (
    <div className="space-y-8 sm:space-y-10">
      {/* Asymmetric Hero + Live Optical Viewport */}
      <section className="glass-panel rounded-2xl p-5 sm:p-8 lg:p-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <p className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">
              Presage SmartSpectra Enterprise
            </p>

            <h1 className="text-3xl sm:text-5xl font-bold text-white tracking-tight leading-[1.12]">
              Clinical Optical rPPG &amp; Human-Sensing Telemetry
            </h1>

            <p className="text-slate-400 text-sm sm:text-base leading-relaxed max-w-2xl">
              Extract contactless heart rate, respiration, HRV, and cognitive load in real time using MediaPipe Face Mesh tracking and POS chrominance bandpass filtering with zero server video storage.
            </p>

            <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-1">
              {!isCameraActive && (
                <button
                  onClick={toggleCamera}
                  className="min-h-[44px] flex items-center justify-center space-x-2 px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
                >
                  <Camera className="w-4 h-4" />
                  <span>Start Camera Feed</span>
                </button>
              )}

              <button
                onClick={() => setCurrentTab('studio')}
                className="min-h-[44px] flex items-center justify-center space-x-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm transition-colors"
              >
                <Camera className="w-4 h-4 text-cyan-400" />
                <span>Open Optical Studio</span>
              </button>

              <button
                onClick={() => setCurrentTab('wellbeing')}
                className="min-h-[44px] flex items-center justify-center space-x-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-sm transition-colors"
              >
                <Sparkles className="w-4 h-4 text-emerald-400" />
                <span>Wellbeing &amp; AI Coach</span>
              </button>
            </div>
          </div>

          {/* Live Optical Viewport / Standby Frame */}
          <div className="lg:col-span-5 flex justify-center lg:justify-end">
            {isCameraActive ? (
              <LiveCameraWidget isCameraActive={isCameraActive} metrics={metrics} />
            ) : (
              <button
                type="button"
                onClick={toggleCamera}
                className="group w-full max-w-md glass-panel-interactive rounded-2xl overflow-hidden text-left"
              >
                <div className="px-3.5 py-2.5 bg-slate-950/60 border-b border-cyan-500/15 flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
                    <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                      Optical Viewport · Standby
                    </span>
                  </div>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-400">
                    Tap to Enable
                  </span>
                </div>

                <div className="aspect-[4/3] flex flex-col items-center justify-between p-4 sm:p-5 text-center">
                  <OpticalStandbySchematic />
                  <div className="space-y-1">
                    <h3 className="text-white font-semibold text-sm sm:text-base">
                      Enable Live Optical Preview
                    </h3>
                    <p className="text-xs text-slate-400 max-w-[260px] mx-auto">
                      Activate webcam sensing for face mesh lock and real-time pulse extraction.
                    </p>
                  </div>
                </div>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Primary Telemetry Readout Grid with Graphical Instruments */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Heart Rate</span>
              <HeartPulse className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="mt-2 flex items-baseline space-x-1.5">
              <span className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">
                {hasValidHr ? metrics.heartRate : '--'}
              </span>
              <span className="text-xs font-mono text-cyan-400">BPM</span>
            </div>
          </div>
          <div className="space-y-1">
            <SparklineCurve samples={metrics.rppgWaveform} color="#22d3ee" />
            <p className="text-[11px] font-mono text-slate-400">
              {isCameraActive
                ? hasValidHr
                  ? 'Live POS optical pulse'
                  : `Calibrating lock (${metrics.calibrationProgress ?? 0}%)`
                : 'Standby trace'}
            </p>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block">
              Stress Index
            </span>
            <div className="flex items-baseline space-x-1.5">
              <span
                className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                  metrics.stressIndex > 60 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {metrics.stressIndex}
              </span>
              <span className="text-xs font-mono text-slate-500">/ 100</span>
            </div>
            <p className="text-[11px] font-mono text-slate-400">
              {metrics.stressIndex > 60 ? 'Elevated load' : 'Autonomic calm'}
            </p>
          </div>
          <RadialArcGauge
            value={metrics.stressIndex}
            color={metrics.stressIndex > 60 ? '#fb7185' : '#34d399'}
            size={64}
          />
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Respiration</span>
              <Cpu className="w-4 h-4 text-indigo-400" />
            </div>
            <div className="mt-2 flex items-baseline space-x-1.5">
              <span className="text-2xl sm:text-3xl font-bold text-white font-mono tabular-nums">
                {metrics.respirationRate}
              </span>
              <span className="text-xs font-mono text-indigo-400">Br/min</span>
            </div>
          </div>
          <div className="space-y-1">
            <RespirationSineWave rateBrM={metrics.respirationRate} color="#818cf8" />
            <p className="text-[11px] font-mono text-slate-400">0.2–0.5 Hz respiratory band</p>
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-400 uppercase tracking-wider block">
              Signal Quality
            </span>
            <div className="flex items-baseline space-x-1.5">
              <span
                className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums ${
                  metrics.signalQuality >= 50 ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                {metrics.signalQuality}%
              </span>
              <span className="text-xs font-mono text-slate-500">SNR</span>
            </div>
            <p className="text-[11px] font-mono text-slate-400">Client-side lock</p>
          </div>
          <RadialArcGauge
            value={metrics.signalQuality}
            color={metrics.signalQuality >= 50 ? '#34d399' : '#fbbf24'}
            size={64}
          />
        </div>
      </section>

      {/* Interactive 24-Hour Heart Rate & HRV Trend Graph */}
      <BiometricTrendChart
        currentUser={currentUser}
        metrics={metrics}
        isCameraActive={isCameraActive}
        toggleCamera={toggleCamera}
        hrZoneConfig={hrZoneConfig}
        onOpenAnalytics={() => setCurrentTab('analytics')}
      />

      {/* Workspaces Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">Enterprise Workspaces</h2>
          <span className="font-mono text-xs text-slate-400">{isAdmin ? '6 modules' : '5 modules'}</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => setCurrentTab('game')}
            className="group text-left glass-panel-interactive rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <WorkspacePreviewGraphic kind="game" />
              <div className="flex items-center space-x-2.5">
                <Gamepad2 className="w-4 h-4 text-cyan-400 shrink-0" />
                <h3 className="text-base font-semibold text-white group-hover:text-cyan-400 transition-colors">
                  BioPulse Quest
                </h3>
              </div>
              <p className="text-slate-400 text-sm leading-relaxed">
                Interactive biofeedback experience where live rPPG heart rate and breath pacing power your stealth shield.
              </p>
            </div>
            <div className="pt-2 flex items-center text-xs font-semibold text-cyan-400">
              <span>Launch module</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCurrentTab('wellbeing')}
            className="group text-left glass-panel-interactive rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <WorkspacePreviewGraphic kind="wellbeing" />
              <div className="flex items-center space-x-2.5">
                <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-base font-semibold text-white group-hover:text-emerald-400 transition-colors">
                  Zenith Wellbeing
                </h3>
              </div>
              <p className="text-slate-400 text-sm leading-relaxed">
                Real-time stress biofeedback, guided 4-7-8 breathing, and physiological AI wellness coaching.
              </p>
            </div>
            <div className="pt-2 flex items-center text-xs font-semibold text-emerald-400">
              <span>Open wellbeing suite</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCurrentTab('focus')}
            className="group text-left glass-panel-interactive rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <WorkspacePreviewGraphic kind="focus" />
              <div className="flex items-center space-x-2.5">
                <Activity className="w-4 h-4 text-indigo-400 shrink-0" />
                <h3 className="text-base font-semibold text-white group-hover:text-indigo-400 transition-colors">
                  Focus Flow State
                </h3>
              </div>
              <p className="text-slate-400 text-sm leading-relaxed">
                Ergonomics tracking, blink fatigue monitoring, and structured deep-work intervals.
              </p>
            </div>
            <div className="pt-2 flex items-center text-xs font-semibold text-indigo-400">
              <span>Launch focus monitor</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setCurrentTab('inspector')}
              className="group text-left glass-panel-interactive rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3.5">
                <WorkspacePreviewGraphic kind="inspector" />
                <div className="flex items-center space-x-2.5">
                  <Sliders className="w-4 h-4 text-amber-400 shrink-0" />
                  <h3 className="text-base font-semibold text-white group-hover:text-amber-400 transition-colors">
                    SDK Inspector
                  </h3>
                </div>
                <p className="text-slate-400 text-sm leading-relaxed">
                  Raw optical BVP waveforms, Web Bluetooth chest strap calibration, and CSV telemetry export.
                </p>
              </div>
              <div className="pt-2 flex items-center text-xs font-semibold text-amber-400">
                <span>View developer toolkit</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-1 transition-transform" />
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCurrentTab('analytics')}
            className="group text-left glass-panel-interactive rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3.5">
              <WorkspacePreviewGraphic kind="analytics" />
              <div className="flex items-center space-x-2.5">
                <BarChart3 className="w-4 h-4 text-cyan-400 shrink-0" />
                <h3 className="text-base font-semibold text-white group-hover:text-cyan-400 transition-colors">
                  Clinical Analytics
                </h3>
              </div>
              <p className="text-slate-400 text-sm leading-relaxed">
                Review authenticated Firestore biometric logs and export clinical PDF and CSV audit reports.
              </p>
            </div>
            <div className="pt-2 flex items-center text-xs font-semibold text-cyan-400">
              <span>Open analytics reports</span>
              <ArrowRight className="w-3.5 h-3.5 ml-1.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </button>

          <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <WorkspacePreviewGraphic kind="privacy" />
              <div className="flex items-center space-x-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-base font-semibold text-white">Zero-Trust Privacy</h3>
              </div>
              <p className="text-slate-400 text-sm leading-relaxed">
                Optical signal extraction runs entirely in volatile browser memory. No video stream is recorded or transmitted.
              </p>
            </div>
            <div className="pt-2 flex items-center text-xs font-semibold text-emerald-400 space-x-1.5">
              <CheckCircle2 className="w-4 h-4" />
              <span>HIPAA &amp; GDPR Client-Side</span>
            </div>
          </div>
        </div>
      </section>

      {/* Non-Diagnostic Wellness Notice Footer */}
      <footer className="glass-subpanel rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
        <span>{clinicalNotice}</span>
        <span className="font-mono text-[11px] text-slate-500 shrink-0">
          Account-Scoped History Synced
        </span>
      </footer>
    </div>
  );
};
