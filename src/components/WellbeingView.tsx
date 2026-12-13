import React, { useState, useEffect, useRef } from 'react';
import {
  HeartPulse,
  Brain,
  RefreshCw,
  CheckCircle2,
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Wind
} from 'lucide-react';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import { SmoothBvpOscilloscope } from './ClinicalGraphics';

interface WellbeingViewProps {
  metrics: BiometricMetrics;
}

interface BreathPhase {
  name: 'Inhale' | 'Hold' | 'Exhale' | 'Rest';
  durationSec: number;
  cue: string;
  accent: string;
}

const PROTOCOLS: Record<'4-7-8' | '4-4-4-4', BreathPhase[]> = {
  '4-7-8': [
    { name: 'Inhale', durationSec: 4, cue: 'Breathe in quietly through your nose', accent: '#34d399' },
    { name: 'Hold', durationSec: 7, cue: 'Hold breath gently with relaxed shoulders', accent: '#38bdf8' },
    { name: 'Exhale', durationSec: 8, cue: 'Slow, steady exhale through pursed lips', accent: '#818cf8' }
  ],
  '4-4-4-4': [
    { name: 'Inhale', durationSec: 4, cue: 'Steady nasal inhale', accent: '#34d399' },
    { name: 'Hold', durationSec: 4, cue: 'Hold with soft jaw and chest', accent: '#38bdf8' },
    { name: 'Exhale', durationSec: 4, cue: 'Controlled full exhale', accent: '#818cf8' },
    { name: 'Rest', durationSec: 4, cue: 'Pause before next breath', accent: '#94a3b8' }
  ]
};

export const WellbeingView: React.FC<WellbeingViewProps> = ({ metrics }) => {
  const [aiInsight, setAiInsight] = useState<string>(
    "Click 'Ask Gemini AI Coach' to analyze your live rPPG metrics and receive personalized autonomic optimization guidance."
  );
  const [exercises, setExercises] = useState<string[]>([
    '4-7-8 Parasympathetic Breath',
    'Vagus Nerve Reset',
    'Shoulder Release'
  ]);
  const [loadingAI, setLoadingAI] = useState<boolean>(false);

  // Synchronized 4-7-8 Breathing Visualizer state
  const [protocol, setProtocol] = useState<'4-7-8' | '4-4-4-4'>('4-7-8');
  const [breathingActive, setBreathingActive] = useState<boolean>(true);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [phaseIdx, setPhaseIdx] = useState<number>(0);
  const [elapsedInPhaseMs, setElapsedInPhaseMs] = useState<number>(0);
  const [cyclesCompleted, setCyclesCompleted] = useState<number>(0);
  const [baseline, setBaseline] = useState<{ hr: number; stress: number }>({
    hr: metrics.heartRate,
    stress: metrics.stressIndex
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioEnabledRef = useRef<boolean>(audioEnabled);
  audioEnabledRef.current = audioEnabled;

  const phases = PROTOCOLS[protocol];
  const currentPhase = phases[phaseIdx % phases.length];

  const playTransitionCue = (phaseName: BreathPhase['name']) => {
    if (!audioEnabledRef.current) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const freq = phaseName === 'Inhale' ? 432 : phaseName === 'Hold' ? 528 : 396;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    } catch {
      // Ignore audio errors if blocked by autoplay policy
    }
  };

  // High-resolution 50ms synchronized timer for smooth visual expansion & exact phase progression
  useEffect(() => {
    if (!breathingActive) return;
    const tickMs = 50;
    const timer = setInterval(() => {
      setElapsedInPhaseMs(prev => {
        const next = prev + tickMs;
        const activePhases = PROTOCOLS[protocol];
        const phase = activePhases[phaseIdx % activePhases.length];
        const targetMs = phase.durationSec * 1000;

        if (next >= targetMs) {
          const nextIdx = (phaseIdx + 1) % activePhases.length;
          setPhaseIdx(nextIdx);
          if (nextIdx === 0) {
            setCyclesCompleted(c => c + 1);
          }
          playTransitionCue(activePhases[nextIdx].name);
          return 0;
        }
        return next;
      });
    }, tickMs);

    return () => clearInterval(timer);
  }, [breathingActive, protocol, phaseIdx]);

  const switchProtocol = (nextProto: '4-7-8' | '4-4-4-4') => {
    setProtocol(nextProto);
    setPhaseIdx(0);
    setElapsedInPhaseMs(0);
  };

  const resetSession = () => {
    setPhaseIdx(0);
    setElapsedInPhaseMs(0);
    setCyclesCompleted(0);
    setBaseline({ hr: metrics.heartRate, stress: metrics.stressIndex });
  };

  const fetchAICoach = async () => {
    setLoadingAI(true);
    try {
      const res = await fetch('/api/gemini-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metrics,
          mode: 'Zenith Wellbeing & 4-7-8 Stress Biofeedback'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(typeof data?.error === 'string' ? data.error : 'AI Coach request failed.');
      }
      if (data.insight) {
        setAiInsight(data.insight);
      }
      if (Array.isArray(data.exercises) && data.exercises.length > 0) {
        setExercises(data.exercises);
      }
    } catch (err) {
      console.error(err);
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Unable to reach Gemini Bio-Coach right now. Please try again shortly.';
      setAiInsight(message);
    } finally {
      setLoadingAI(false);
    }
  };

  // Smooth phase fraction (0..1) and countdown seconds
  const phaseDurationMs = currentPhase.durationSec * 1000;
  const phaseProgress = Math.min(1, elapsedInPhaseMs / phaseDurationMs);
  const secondsLeft = Math.max(1, Math.ceil((phaseDurationMs - elapsedInPhaseMs) / 1000));

  // Compute organic lung orb scale synced to breath phase
  let orbScale = 0.72;
  if (currentPhase.name === 'Inhale') {
    // Ease out expansion 0.72 -> 1.05
    const eased = 1 - Math.pow(1 - phaseProgress, 2);
    orbScale = 0.72 + eased * 0.33;
  } else if (currentPhase.name === 'Hold') {
    orbScale = 1.05;
  } else if (currentPhase.name === 'Exhale') {
    // Slow controlled release 1.05 -> 0.72
    const eased = 1 - Math.pow(1 - phaseProgress, 1.5);
    orbScale = 1.05 - eased * 0.33;
  } else {
    orbScale = 0.72;
  }

  // SVG Ring circumference math
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - phaseProgress);

  const hasValidHr = metrics.heartRate >= 35;
  const hrDelta = hasValidHr && baseline.hr >= 35 ? metrics.heartRate - baseline.hr : 0;
  const stressDelta = metrics.stressIndex - baseline.stress;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-emerald-400">
            Autonomic Biofeedback Suite
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Zenith Wellbeing &amp; 4-7-8 Visualizer
          </h1>
          <p className="text-slate-400 text-sm max-w-xl">
            Regulate vagal tone with synchronized 4-7-8 breathing while monitoring live optical heart rate and stress response.
          </p>
        </div>

        <button
          onClick={fetchAICoach}
          disabled={loadingAI}
          className="min-h-[44px] flex items-center justify-center space-x-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors disabled:opacity-50 shrink-0"
        >
          {loadingAI ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
          <span>{loadingAI ? 'Analyzing...' : 'Ask Gemini AI Coach'}</span>
        </button>
      </div>

      {/* Synchronized 4-7-8 Breathing Visualizer + AI Coach */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Synchronized 4-7-8 Breathing Visualizer Widget */}
        <div className="lg:col-span-5 glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <Wind className="w-4 h-4 text-emerald-400" />
              <h3 className="text-base font-semibold text-white">Breathing Pacer</h3>
            </div>

            <div className="inline-flex rounded-lg glass-subpanel p-0.5">
              {(['4-7-8', '4-4-4-4'] as const).map(p => (
                <button
                  key={p}
                  onClick={() => switchProtocol(p)}
                  className={`px-2.5 py-1 rounded-md font-mono text-[11px] font-semibold transition-colors ${
                    protocol === p ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Radial SVG Visualizer */}
          <div className="flex flex-col items-center justify-center py-2 space-y-4">
            <div className="relative w-44 h-44 flex items-center justify-center">
              {/* Outer Progress Ring */}
              <svg className="absolute inset-0 w-full h-full -rotate-90" viewBox="0 0 160 160">
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#1e293b"
                  strokeWidth="4"
                />
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={currentPhase.accent}
                  strokeWidth="4.5"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>

              {/* Expanding / Contracting Breathing Orb */}
              <div
                className="w-32 h-32 rounded-full border flex flex-col items-center justify-center text-center transition-transform duration-75"
                style={{
                  transform: `scale(${orbScale})`,
                  borderColor: currentPhase.accent,
                  backgroundColor: 'rgba(15, 23, 42, 0.85)'
                }}
              >
                <span
                  className="font-mono text-[11px] uppercase tracking-widest font-semibold"
                  style={{ color: currentPhase.accent }}
                >
                  {currentPhase.name}
                </span>
                <span className="text-3xl font-bold text-white font-mono mt-0.5">{secondsLeft}s</span>
              </div>
            </div>

            <div className="text-center space-y-1 min-h-[38px]">
              <p className="text-xs font-medium text-slate-200">{currentPhase.cue}</p>
              <p className="font-mono text-[11px] text-slate-400">
                Cycle #{cyclesCompleted + 1} · {protocol === '4-7-8' ? '4s In · 7s Hold · 8s Out' : 'Box 4-4-4-4'}
              </p>
            </div>
          </div>

          {/* Synchronized Live HR & Stress Response Bar */}
          <div className="glass-subpanel rounded-xl grid grid-cols-2 divide-x divide-cyan-500/10">
            <div className="p-3">
              <span className="block text-[10px] uppercase tracking-wider text-slate-400">Live Pulse</span>
              <div className="mt-0.5 flex items-baseline justify-between">
                <span className="font-mono text-base font-bold text-white">
                  {hasValidHr ? `${metrics.heartRate} BPM` : '-- BPM'}
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    hrDelta <= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {hasValidHr && baseline.hr >= 35 ? (hrDelta > 0 ? `+${hrDelta}` : hrDelta) : '--'}
                </span>
              </div>
            </div>

            <div className="p-3">
              <span className="block text-[10px] uppercase tracking-wider text-slate-400">Stress Index</span>
              <div className="mt-0.5 flex items-baseline justify-between">
                <span
                  className={`font-mono text-base font-bold ${
                    metrics.stressIndex > 60 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {metrics.stressIndex}%
                </span>
                <span
                  className={`font-mono text-[11px] ${
                    stressDelta <= 0 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {stressDelta > 0 ? `+${stressDelta}%` : `${stressDelta}%`}
                </span>
              </div>
            </div>
          </div>

          {/* Pacer Controls */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setBreathingActive(!breathingActive)}
              className="flex-1 min-h-[44px] flex items-center justify-center space-x-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold transition-colors"
            >
              {breathingActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{breathingActive ? 'Pause' : 'Start'}</span>
            </button>

            <button
              onClick={() => setAudioEnabled(!audioEnabled)}
              aria-label={audioEnabled ? 'Mute transition cues' : 'Enable transition cues'}
              title={audioEnabled ? 'Audio cues ON' : 'Audio cues OFF'}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border text-xs transition-colors ${
                audioEnabled
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-[#080B11] border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {audioEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              onClick={resetSession}
              aria-label="Reset breathing session"
              title="Reset cycle and baseline"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#080B11] hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* AI Insight Card */}
        <div className="lg:col-span-7 glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Brain className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-white">Gemini Bio-Coach Analysis</h3>
                <p className="text-xs text-slate-400">Tailored to your live biometric metrics</p>
              </div>
            </div>

            <div className="glass-subpanel rounded-xl p-4 sm:p-5 text-slate-200 text-sm leading-relaxed">
              {aiInsight}
            </div>

            <div className="space-y-2.5">
              <h4 className="text-xs font-medium text-slate-400 uppercase tracking-wider">
                Recommended Protocols
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {exercises.map((ex, idx) => (
                  <div
                    key={idx}
                    className="glass-subpanel p-3 rounded-xl flex items-center space-x-2 text-xs font-medium text-slate-200"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{ex}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-cyan-500/15 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>
              Signal Quality: <strong className="text-emerald-400 font-mono">{metrics.signalQuality}%</strong>
            </span>
            <span>
              HRV: <strong className="text-cyan-400 font-mono">{metrics.hrv} ms</strong>
            </span>
            <span>
              Respiration: <strong className="text-indigo-300 font-mono">{metrics.respirationRate} Br/m</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Live Waveform Panel */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <HeartPulse className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Optical Pulse Waveform</h3>
              <p className="text-xs text-slate-400">Green-channel normalized blood volume pulse</p>
            </div>
          </div>

          <div className="flex items-center space-x-4 text-xs font-mono">
            <span className="text-cyan-400">HR: {hasValidHr ? `${metrics.heartRate} BPM` : 'Calibrating'}</span>
            <span className="text-indigo-300">Resp: {metrics.respirationRate} Br/m</span>
          </div>
        </div>

        <SmoothBvpOscilloscope
          samples={metrics.rppgWaveform}
          accent="#34d399"
          secondary="#22d3ee"
        />
      </div>
    </div>
  );
};
