import React, { useState, useEffect } from 'react';
import { ShieldCheck, Play, Pause, RotateCcw } from 'lucide-react';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import { RadialArcGauge } from './ClinicalGraphics';

interface FocusViewProps {
  metrics: BiometricMetrics;
}

export const FocusView: React.FC<FocusViewProps> = ({ metrics }) => {
  const [timerActive, setTimerActive] = useState<boolean>(false);
  const [sessionMode, setSessionMode] = useState<'Work' | 'Break'>('Work');
  const [timeLeft, setTimeLeft] = useState<number>(25 * 60);

  useEffect(() => {
    if (!timerActive) return;
    const interval = setInterval(() => {
      setTimeLeft(t => {
        if (t <= 1) {
          setTimerActive(false);
          const nextMode = sessionMode === 'Work' ? 'Break' : 'Work';
          setSessionMode(nextMode);
          return nextMode === 'Work' ? 25 * 60 : 5 * 60;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [timerActive, sessionMode]);

  const switchMode = (mode: 'Work' | 'Break') => {
    setTimerActive(false);
    setSessionMode(mode);
    setTimeLeft(mode === 'Work' ? 25 * 60 : 5 * 60);
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const totalSeconds = sessionMode === 'Work' ? 25 * 60 : 5 * 60;
  const progress = Math.max(0, Math.min(1, timeLeft / totalSeconds));
  const dialRadius = 104;
  const dialCircumference = 2 * Math.PI * dialRadius;
  const dialOffset = dialCircumference * (1 - progress);
  const dialColor = sessionMode === 'Work' ? '#22d3ee' : '#34d399';

  const tiltDeg =
    metrics.postureStatus === 'Leaning Left'
      ? -12
      : metrics.postureStatus === 'Leaning Right'
        ? 12
        : metrics.postureStatus === 'Slouching'
          ? 7
          : 0;
  const isPostureOptimal = metrics.postureStatus === 'Optimal';

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">
            Cognitive &amp; Ergonomics Monitor
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Focus Flow &amp; Posture Guard
          </h1>
          <p className="text-slate-400 text-sm max-w-xl">
            Continuous posture alignment, blink fatigue tracking, and structured deep-work intervals.
          </p>
        </div>

        <div className="glass-subpanel px-4 py-3 rounded-xl flex items-center gap-3.5 shrink-0">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Focus Score</span>
            <span className="text-xl font-bold text-emerald-400 font-mono tabular-nums">
              {metrics.focusScore}%
            </span>
          </div>
          <RadialArcGauge value={metrics.focusScore} color="#34d399" size={52} />
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Focus Circular Instrument Dial */}
        <div className="lg:col-span-2 glass-panel rounded-2xl p-5 sm:p-8 flex flex-col items-center justify-between space-y-6 text-center">
          <div className="inline-flex rounded-xl glass-subpanel p-1">
            {(['Work', 'Break'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => switchMode(mode)}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  sessionMode === mode
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {mode === 'Work' ? 'Deep Work (25m)' : 'Recovery (5m)'}
              </button>
            ))}
          </div>

          <div className="relative w-60 h-60 sm:w-64 sm:h-64 flex items-center justify-center">
            <svg viewBox="0 0 240 240" className="w-full h-full -rotate-90 block">
              <defs>
                <radialGradient id="focusDialGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={dialColor} stopOpacity="0.12" />
                  <stop offset="75%" stopColor={dialColor} stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#080b11" stopOpacity="0" />
                </radialGradient>
              </defs>

              <circle cx="120" cy="120" r="112" fill="url(#focusDialGlow)" />

              {/* 60 Precision Dial Tick Marks */}
              {Array.from({ length: 60 }).map((_, idx) => {
                const angle = (idx / 60) * Math.PI * 2;
                const isMajor = idx % 5 === 0;
                const rOuter = 114;
                const rInner = isMajor ? 108 : 111;
                const x1 = 120 + Math.cos(angle) * rInner;
                const y1 = 120 + Math.sin(angle) * rInner;
                const x2 = 120 + Math.cos(angle) * rOuter;
                const y2 = 120 + Math.sin(angle) * rOuter;
                return (
                  <line
                    key={idx}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isMajor ? '#475569' : '#1e293b'}
                    strokeWidth={isMajor ? '1.5' : '1'}
                  />
                );
              })}

              <circle
                cx="120"
                cy="120"
                r={dialRadius}
                fill="none"
                stroke="#1e293b"
                strokeWidth="7"
              />
              <circle
                cx="120"
                cy="120"
                r={dialRadius}
                fill="none"
                stroke={dialColor}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={dialCircumference}
                strokeDashoffset={dialOffset}
                className="transition-all duration-500"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span
                className="font-mono text-[11px] uppercase tracking-widest"
                style={{ color: dialColor }}
              >
                {sessionMode === 'Work' ? 'Deep Focus' : 'Recovery'}
              </span>
              <h2 className="text-4xl sm:text-5xl font-bold text-white font-mono tabular-nums tracking-tight mt-1">
                {formatTime(timeLeft)}
              </h2>
              <span className="font-mono text-[11px] text-slate-400 mt-1.5">
                {Math.round(progress * 100)}% remaining
              </span>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={() => setTimerActive(!timerActive)}
              className="min-h-[44px] flex items-center space-x-2 px-6 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              {timerActive ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{timerActive ? 'Pause Session' : 'Start Focus Timer'}</span>
            </button>
            <button
              onClick={() => {
                setTimerActive(false);
                setTimeLeft(sessionMode === 'Work' ? 25 * 60 : 5 * 60);
              }}
              aria-label="Reset Timer"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#080B11] hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-3 w-full pt-5 border-t border-slate-800">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Blink Rate</span>
              <p className="text-base sm:text-lg font-bold text-white font-mono tabular-nums mt-1">
                {metrics.blinkRate} /min
              </p>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Stress</span>
              <p
                className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-1 ${
                  metrics.stressIndex > 60 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {metrics.stressIndex}%
              </p>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Posture</span>
              <p className="text-base sm:text-lg font-bold text-cyan-400 font-mono mt-1">
                {metrics.postureStatus}
              </p>
            </div>
          </div>
        </div>

        {/* Ergonomics & Posture Vector Schematic */}
        <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Posture Ergonomics</h3>
                <p className="text-xs text-slate-400">Webcam landmark alignment</p>
              </div>
            </div>

            {/* Alignment Vector Diagram */}
            <div className="glass-subpanel rounded-xl p-4 flex flex-col items-center space-y-2">
              <svg viewBox="0 0 200 120" className="w-full max-w-[180px] h-auto block" aria-hidden="true">
                {/* Reference center plumb axis */}
                <line x1="100" y1="10" x2="100" y2="112" stroke="#1e293b" strokeWidth="1.2" strokeDasharray="3 3" />
                <line x1="40" y1="74" x2="160" y2="74" stroke="#1e293b" strokeWidth="1" />
                <circle cx="100" cy="42" r="34" fill="none" stroke="#1e293b" strokeWidth="1" />

                {/* Dynamic Posture Silhouette */}
                <g transform={`rotate(${tiltDeg} 100 100)`} className="transition-transform duration-300">
                  <circle
                    cx="100"
                    cy="40"
                    r="16"
                    fill={isPostureOptimal ? '#10b981' : '#f59e0b'}
                    fillOpacity="0.14"
                    stroke={isPostureOptimal ? '#34d399' : '#fbbf24'}
                    strokeWidth="1.8"
                  />
                  <path
                    d="M 64 98 C 68 72, 132 72, 136 98"
                    fill="none"
                    stroke={isPostureOptimal ? '#22d3ee' : '#f59e0b'}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <line
                    x1="100"
                    y1="56"
                    x2="100"
                    y2="98"
                    stroke={isPostureOptimal ? '#34d399' : '#fbbf24'}
                    strokeWidth="1.6"
                  />
                </g>
              </svg>
              <span
                className={`font-mono text-xs font-semibold ${
                  isPostureOptimal ? 'text-emerald-400' : 'text-amber-400'
                }`}
              >
                Axis: {metrics.postureStatus}
              </span>
            </div>

            <div className="glass-subpanel rounded-xl divide-y divide-cyan-500/10 px-4">
              <div className="py-3 flex items-center justify-between">
                <span className="text-xs text-slate-400">Spine Alignment</span>
                <span className="font-mono text-xs font-semibold text-emerald-400">{metrics.postureStatus}</span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-xs text-slate-400">Eye Strain Risk</span>
                <span className="font-mono text-xs font-semibold text-cyan-400">
                  {metrics.blinkRate < 10 ? 'Elevated' : 'Low'}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-xs text-slate-400">Cognitive Load</span>
                <span className="font-mono text-xs font-semibold text-indigo-300">
                  {metrics.stressIndex > 65 ? 'High' : 'Balanced'}
                </span>
              </div>
            </div>
          </div>

          <p className="text-xs text-slate-400 border-t border-slate-800 pt-4 leading-relaxed">
            Optical posture tracking detects sustained forward slouching or elevated autonomic tension during work sessions.
          </p>
        </div>
      </div>
    </div>
  );
};
