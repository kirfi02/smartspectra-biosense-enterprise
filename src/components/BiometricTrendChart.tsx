import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  Brush
} from 'recharts';
import {
  Activity,
  Camera,
  RefreshCw,
  PlusCircle,
  LogIn,
  AlertTriangle,
  BarChart3
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import {
  BiometricSessionRecord,
  fetchBiometricSessions,
  saveBiometricSession,
  signInWithGoogle
} from '../firebase';
import { HrZoneConfig } from '../utils/hrZoneAlerts';
import {
  TelemetryTrendPoint,
  loadLocalTelemetry24h,
  appendLocalTelemetryPoint,
  mergeTelemetry24h
} from '../utils/telemetryHistory';

interface BiometricTrendChartProps {
  currentUser: FirebaseUser | null;
  metrics: BiometricMetrics;
  isCameraActive: boolean;
  toggleCamera: () => void;
  hrZoneConfig?: HrZoneConfig;
  onOpenAnalytics?: () => void;
}

type TimeRangeFilter = '1h' | '6h' | '24h';
type SeriesVisibility = 'both' | 'hr' | 'hrv';

interface ChartDatum extends TelemetryTrendPoint {
  timeLabel: string;
  fullTimeLabel: string;
  exactIsoLabel: string;
  rrIntervalMs: number;
  hrvDeltaFromPrev: number | null;
}

function formatAxisTime(ts: number, spanMs: number): string {
  const d = new Date(ts);
  if (spanMs <= 2 * 60 * 60 * 1000) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatRelativeAge(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  const mins = diffMin % 60;
  return mins > 0 ? `${hrs}h ${mins}m ago` : `${hrs}h ago`;
}

function classifyHrvRecovery(rmssd: number): { label: string; colorClass: string } {
  if (rmssd >= 65) return { label: 'High Parasympathetic / Optimal', colorClass: 'text-emerald-400' };
  if (rmssd >= 40) return { label: 'Balanced Autonomic Tone', colorClass: 'text-cyan-300' };
  return { label: 'Sympathetic Strain / Low HRV', colorClass: 'text-amber-400' };
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartDatum }>;
  seriesMode: SeriesVisibility;
  avgHrv: number | null;
  hrZoneConfig?: HrZoneConfig;
}

const CustomTrendTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  seriesMode,
  avgHrv,
  hrZoneConfig
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const hrvStatus = classifyHrvRecovery(point.hrv);
  const hrvVsAvg = avgHrv !== null ? point.hrv - avgHrv : null;
  const outOfZone =
    hrZoneConfig?.enabled &&
    (point.heartRate > hrZoneConfig.maxBpm || point.heartRate < hrZoneConfig.minBpm);

  return (
    <div className="bg-[#070B14]/95 backdrop-blur-md border border-cyan-500/35 rounded-xl px-4 py-3 shadow-[0_14px_34px_rgba(0,0,0,0.7),0_0_20px_rgba(34,211,238,0.16)] text-xs space-y-2.5 min-w-[245px]">
      {/* Exact Timestamp Header */}
      <div className="border-b border-cyan-500/15 pb-2 space-y-0.5">
        <div className="flex items-center justify-between gap-3">
          <span className="font-mono text-white font-semibold tabular-nums">
            {point.fullTimeLabel}
          </span>
          <span className="font-mono text-[10px] text-cyan-300 tabular-nums shrink-0">
            {formatRelativeAge(point.timestampMs)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 font-mono text-[10px] text-slate-400">
          <span>{point.exactIsoLabel}</span>
          <span className="uppercase tracking-wider">
            {point.source === 'cloud' ? 'Cloud Sync' : 'Live Capture'}
          </span>
        </div>
      </div>

      {/* Primary Biometric Metrics */}
      <div className="space-y-1.5">
        {seriesMode !== 'hrv' && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              <span>Heart Rate</span>
            </span>
            <div className="flex items-center gap-2 font-mono tabular-nums">
              <span className="font-bold text-cyan-300">{point.heartRate} BPM</span>
              {hrZoneConfig?.enabled && (
                <span
                  className={`text-[10px] ${
                    outOfZone ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {outOfZone
                    ? point.heartRate > hrZoneConfig.maxBpm
                      ? 'Above Zone'
                      : 'Below Zone'
                    : 'In Zone'}
                </span>
              )}
            </div>
          </div>
        )}

        {seriesMode !== 'hr' && (
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400" />
                <span>HRV (RMSSD)</span>
              </span>
              <span className="font-mono tabular-nums font-bold text-emerald-400">
                {point.hrv} ms
              </span>
            </div>

            <div className="pl-3.5 space-y-1 text-[11px] border-l border-emerald-500/30">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-400">Autonomic Tone</span>
                <span className={`font-medium ${hrvStatus.colorClass}`}>{hrvStatus.label}</span>
              </div>

              <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
                <span className="text-slate-400">Mean R-R · Δ Avg</span>
                <span className="text-slate-200">
                  {point.rrIntervalMs} ms
                  {hrvVsAvg !== null && (
                    <span className={hrvVsAvg >= 0 ? ' text-emerald-400' : ' text-amber-400'}>
                      {' '}
                      · {hrvVsAvg >= 0 ? `+${hrvVsAvg}` : hrvVsAvg} ms
                    </span>
                  )}
                </span>
              </div>

              {point.hrvDeltaFromPrev !== null && (
                <div className="flex items-center justify-between gap-3 font-mono tabular-nums">
                  <span className="text-slate-400">Step Δ (Prev)</span>
                  <span className={point.hrvDeltaFromPrev >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                    {point.hrvDeltaFromPrev >= 0
                      ? `+${point.hrvDeltaFromPrev}`
                      : point.hrvDeltaFromPrev}{' '}
                    ms
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Signal & Stress Footer */}
      <div className="flex items-center justify-between gap-4 pt-1.5 border-t border-cyan-500/10 text-[11px] font-mono tabular-nums">
        <span className="text-slate-400">
          Stress <span className={point.stressIndex > 60 ? 'text-rose-400' : 'text-slate-200'}>{point.stressIndex}%</span>
        </span>
        <span className="text-slate-400">
          SNR <span className={point.signalQuality >= 50 ? 'text-emerald-400' : 'text-amber-400'}>{point.signalQuality}%</span>
        </span>
      </div>
    </div>
  );
};

export const BiometricTrendChart: React.FC<BiometricTrendChartProps> = ({
  currentUser,
  metrics,
  isCameraActive,
  toggleCamera,
  hrZoneConfig,
  onOpenAnalytics
}) => {
  const [cloudSessions, setCloudSessions] = useState<BiometricSessionRecord[]>([]);
  const [localPoints, setLocalPoints] = useState<TelemetryTrendPoint[]>(() =>
    loadLocalTelemetry24h(currentUser?.uid)
  );
  const [loadingCloud, setLoadingCloud] = useState<boolean>(false);
  const [savingPoint, setSavingPoint] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState<TimeRangeFilter>('24h');
  const [seriesMode, setSeriesMode] = useState<SeriesVisibility>('both');

  const loadCloudSessions = useCallback(async () => {
    if (!currentUser) {
      setCloudSessions([]);
      setErrorMsg(null);
      return;
    }
    setLoadingCloud(true);
    setErrorMsg(null);
    try {
      const data = await fetchBiometricSessions(currentUser.uid);
      setCloudSessions(data);
    } catch (err) {
      console.error('Failed to load 24h biometric trends:', err);
      setErrorMsg('Unable to sync cloud history from Firestore.');
    } finally {
      setLoadingCloud(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadCloudSessions();
  }, [loadCloudSessions]);

  // Refresh view from user-scoped local storage periodically while camera runs
  useEffect(() => {
    setLocalPoints(loadLocalTelemetry24h(currentUser?.uid));
    if (!isCameraActive || !currentUser?.uid) return;
    const id = setInterval(() => {
      setLocalPoints(loadLocalTelemetry24h(currentUser.uid));
    }, 5000);
    return () => clearInterval(id);
  }, [isCameraActive, currentUser?.uid]);

  const handleCaptureReading = async () => {
    if (!isCameraActive || metrics.heartRate < 35) return;
    setSavingPoint(true);
    setErrorMsg(null);
    const updatedLocal = appendLocalTelemetryPoint({
      userId: currentUser?.uid,
      heartRate: metrics.heartRate,
      hrv: metrics.hrv,
      stressIndex: metrics.stressIndex,
      signalQuality: metrics.signalQuality,
      mode: 'dashboard',
      minSpacingMs: 1000
    });
    setLocalPoints(updatedLocal);

    if (currentUser) {
      try {
        const saved = await saveBiometricSession({
          userId: currentUser.uid,
          heartRate: metrics.heartRate,
          hrv: metrics.hrv,
          stressIndex: metrics.stressIndex,
          respirationRate: metrics.respirationRate,
          focusScore: metrics.focusScore,
          blinkRate: metrics.blinkRate,
          signalQuality: metrics.signalQuality,
          postureStatus: metrics.postureStatus,
          mode: 'dashboard',
          rppgWaveform: metrics.rppgWaveform,
          sampleRateHz: 30
        });
        setCloudSessions(prev => [saved, ...prev]);
      } catch (err) {
        console.error('Failed to save dashboard reading:', err);
        setErrorMsg('Captured locally, but cloud sync failed.');
      }
    }
    setSavingPoint(false);
  };

  const merged24h = useMemo(
    () => mergeTelemetry24h(cloudSessions, localPoints),
    [cloudSessions, localPoints]
  );

  const windowedData = useMemo<ChartDatum[]>(() => {
    const now = Date.now();
    const windowMs =
      timeRange === '1h'
        ? 60 * 60 * 1000
        : timeRange === '6h'
          ? 6 * 60 * 60 * 1000
          : 24 * 60 * 60 * 1000;
    const cutoff = now - windowMs;
    const filtered = merged24h.filter(p => p.timestampMs >= cutoff);
    const spanMs =
      filtered.length >= 2
        ? filtered[filtered.length - 1].timestampMs - filtered[0].timestampMs
        : windowMs;

    return filtered.map((p, idx) => {
      const d = new Date(p.timestampMs);
      const prev = idx > 0 ? filtered[idx - 1] : null;
      return {
        ...p,
        timeLabel: formatAxisTime(p.timestampMs, spanMs),
        fullTimeLabel: d.toLocaleString([], {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        }),
        exactIsoLabel: d.toISOString().slice(11, 19) + ' UTC',
        rrIntervalMs: Math.round(60000 / Math.max(35, p.heartRate)),
        hrvDeltaFromPrev: prev ? p.hrv - prev.hrv : null
      };
    });
  }, [merged24h, timeRange]);

  const stats = useMemo(() => {
    if (windowedData.length === 0) {
      return { avgHr: null, minHr: null, maxHr: null, avgHrv: null, deltaHr: null };
    }
    const hrs = windowedData.map(d => d.heartRate);
    const hrvs = windowedData.map(d => d.hrv);
    const avgHr = Math.round(hrs.reduce((a, b) => a + b, 0) / hrs.length);
    const avgHrv = Math.round(hrvs.reduce((a, b) => a + b, 0) / hrvs.length);
    const firstHr = hrs[0];
    const lastHr = hrs[hrs.length - 1];
    return {
      avgHr,
      minHr: Math.min(...hrs),
      maxHr: Math.max(...hrs),
      avgHrv,
      deltaHr: windowedData.length > 1 ? lastHr - firstHr : 0
    };
  }, [windowedData]);

  const hrDomain = useMemo<[number, number]>(() => {
    if (windowedData.length === 0) return [50, 120];
    const hrs = windowedData.map(d => d.heartRate);
    const zoneMin = hrZoneConfig?.enabled ? hrZoneConfig.minBpm : Infinity;
    const zoneMax = hrZoneConfig?.enabled ? hrZoneConfig.maxBpm : -Infinity;
    const low = Math.max(35, Math.min(...hrs, zoneMin) - 8);
    const high = Math.min(210, Math.max(...hrs, zoneMax) + 8);
    return [low, Math.max(low + 15, high)];
  }, [windowedData, hrZoneConfig]);

  const hrvDomain = useMemo<[number, number]>(() => {
    if (windowedData.length === 0) return [20, 120];
    const hrvs = windowedData.map(d => d.hrv);
    const low = Math.max(0, Math.min(...hrvs) - 10);
    const high = Math.min(260, Math.max(...hrvs) + 12);
    return [low, Math.max(low + 20, high)];
  }, [windowedData]);

  return (
    <section className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-cyan-500/15 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
            <span className="font-mono uppercase tracking-wider text-cyan-400">24-Hour Biometric Trends</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {windowedData.length} {windowedData.length === 1 ? 'reading' : 'readings'}
            </span>
            {hrZoneConfig?.enabled && seriesMode !== 'hrv' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Target {hrZoneConfig.minBpm}–{hrZoneConfig.maxBpm} BPM
                </span>
              </>
            )}
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight">
            Heart Rate &amp; HRV Fluctuations
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Metric Series Segmented Toggle */}
          <div className="inline-flex items-center p-1 rounded-xl glass-subpanel">
            {(
              [
                { id: 'both', label: 'HR + HRV' },
                { id: 'hr', label: 'Heart Rate' },
                { id: 'hrv', label: 'HRV' }
              ] as const
            ).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSeriesMode(opt.id)}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  seriesMode === opt.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Time Window Segmented Toggle */}
          <div className="inline-flex items-center p-1 rounded-xl glass-subpanel">
            {(
              [
                { id: '1h', label: '1H' },
                { id: '6h', label: '6H' },
                { id: '24h', label: '24H' }
              ] as const
            ).map(win => (
              <button
                key={win.id}
                type="button"
                onClick={() => setTimeRange(win.id)}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg font-mono text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  timeRange === win.id
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {win.label}
              </button>
            ))}
          </div>

          {isCameraActive && (
            <button
              type="button"
              onClick={handleCaptureReading}
              disabled={savingPoint || metrics.heartRate < 35}
              className="min-h-[40px] inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>
                {savingPoint
                  ? 'Logging...'
                  : metrics.heartRate < 35
                    ? `Calibrating (${metrics.calibrationProgress ?? 0}%)`
                    : 'Log Reading'}
              </span>
            </button>
          )}

          {currentUser && (
            <button
              type="button"
              onClick={loadCloudSessions}
              disabled={loadingCloud}
              title="Refresh Cloud Sessions"
              className="min-h-[40px] inline-flex items-center space-x-1.5 px-3 py-2 rounded-xl bg-[#080B11] hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 whitespace-nowrap shrink-0 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${loadingCloud ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-1">
        <div>
          <span className="text-xs text-slate-400 block">Average Heart Rate</span>
          <span className="font-mono tabular-nums text-lg font-bold text-cyan-400">
            {stats.avgHr !== null ? `${stats.avgHr} BPM` : '—'}
          </span>
        </div>
        <div>
          <span className="text-xs text-slate-400 block">24h HR Range</span>
          <span className="font-mono tabular-nums text-lg font-bold text-white">
            {stats.minHr !== null && stats.maxHr !== null ? `${stats.minHr}–${stats.maxHr} BPM` : '—'}
          </span>
        </div>
        <div>
          <span className="text-xs text-slate-400 block">Average HRV (RMSSD)</span>
          <span className="font-mono tabular-nums text-lg font-bold text-emerald-400">
            {stats.avgHrv !== null ? `${stats.avgHrv} ms` : '—'}
          </span>
        </div>
        <div>
          <span className="text-xs text-slate-400 block">Window Trend</span>
          <span
            className={`font-mono tabular-nums text-lg font-bold ${
              stats.deltaHr === null
                ? 'text-slate-500'
                : stats.deltaHr > 0
                  ? 'text-amber-400'
                  : 'text-emerald-400'
            }`}
          >
            {stats.deltaHr === null
              ? '—'
              : stats.deltaHr === 0
                ? '0 BPM'
                : `${stats.deltaHr > 0 ? '+' : ''}${stats.deltaHr} BPM`}
          </span>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center justify-between gap-3 rounded-xl bg-amber-500/10 border border-amber-500/30 px-4 py-2.5 text-xs text-amber-200">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {currentUser && (
            <button
              type="button"
              onClick={loadCloudSessions}
              className="font-semibold text-amber-300 hover:text-white whitespace-nowrap"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {/* Main Chart Viewport (Loading / Empty / Populated) */}
      {loadingCloud && windowedData.length === 0 ? (
        <div className="h-[300px] w-full rounded-xl glass-subpanel animate-pulse flex flex-col justify-between p-5">
          <div className="h-3 w-40 bg-slate-800 rounded" />
          <div className="space-y-3">
            <div className="h-px w-full bg-slate-800/70" />
            <div className="h-px w-full bg-slate-800/70" />
            <div className="h-px w-full bg-slate-800/70" />
          </div>
          <div className="h-3 w-full bg-slate-800/60 rounded" />
        </div>
      ) : windowedData.length === 0 ? (
        <div className="h-[300px] w-full rounded-xl glass-subpanel flex flex-col items-center justify-center text-center px-6 py-8 space-y-4">
          <div className="w-12 h-12 rounded-xl bg-slate-900 border border-cyan-500/20 flex items-center justify-center text-cyan-400">
            <Activity className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h3 className="text-base font-semibold text-white">
              No Telemetry Recorded in This {timeRange.toUpperCase()} Window
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Start live optical sensing to plot real-time heart rate and HRV fluctuations, or sign in to load saved Firestore sessions from the past 24 hours.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {isCameraActive ? (
              <button
                type="button"
                onClick={handleCaptureReading}
                disabled={savingPoint || metrics.heartRate < 35}
                className="min-h-[40px] inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors"
              >
                <PlusCircle className="w-4 h-4" />
                <span>
                  {metrics.heartRate < 35
                    ? `Calibrating (${metrics.calibrationProgress ?? 0}%)`
                    : 'Log Current Reading'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={toggleCamera}
                className="min-h-[40px] inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>Start Camera Feed</span>
              </button>
            )}

            {!currentUser && (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="min-h-[40px] inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
              >
                <LogIn className="w-4 h-4 text-cyan-400" />
                <span>Sign In to Sync</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="w-full h-[290px] sm:h-[330px] min-w-0 glass-subpanel rounded-xl pt-4 pr-2 pb-2 pl-0">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={windowedData} margin={{ top: 8, right: 12, left: 4, bottom: 4 }}>
                <defs>
                  <linearGradient id="trendHrFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="trendHrvFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#34d399" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#34d399" stopOpacity={0} />
                  </linearGradient>
                </defs>

                <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />

                <XAxis
                  dataKey="timeLabel"
                  stroke="#64748b"
                  tick={{ fill: '#94a3b8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                  tickLine={false}
                  axisLine={{ stroke: '#1e293b' }}
                  minTickGap={28}
                />

                {seriesMode !== 'hrv' && (
                  <YAxis
                    yAxisId="hr"
                    domain={hrDomain}
                    stroke="#22d3ee"
                    tick={{ fill: '#67e8f9', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    tickLine={false}
                    axisLine={false}
                    width={46}
                    tickFormatter={(v: number) => `${v}`}
                  />
                )}

                {seriesMode !== 'hr' && (
                  <YAxis
                    yAxisId="hrv"
                    orientation={seriesMode === 'both' ? 'right' : 'left'}
                    domain={hrvDomain}
                    stroke="#34d399"
                    tick={{ fill: '#6ee7b7', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                    tickLine={false}
                    axisLine={false}
                    width={44}
                    tickFormatter={(v: number) => `${v}ms`}
                  />
                )}

                {hrZoneConfig?.enabled && seriesMode !== 'hrv' && (
                  <ReferenceArea
                    yAxisId="hr"
                    y1={hrZoneConfig.minBpm}
                    y2={hrZoneConfig.maxBpm}
                    fill="#22d3ee"
                    fillOpacity={0.07}
                    stroke="#22d3ee"
                    strokeOpacity={0.25}
                    strokeDasharray="3 3"
                  />
                )}

                <Tooltip
                  trigger="hover"
                  isAnimationActive={false}
                  content={
                    <CustomTrendTooltip
                      seriesMode={seriesMode}
                      avgHrv={stats.avgHrv}
                      hrZoneConfig={hrZoneConfig}
                    />
                  }
                  cursor={{ stroke: '#22d3ee', strokeOpacity: 0.55, strokeWidth: 1, strokeDasharray: '3 3' }}
                />

                {seriesMode !== 'hrv' && (
                  <Area
                    yAxisId="hr"
                    type="monotone"
                    dataKey="heartRate"
                    name="Heart Rate (BPM)"
                    stroke="#22d3ee"
                    strokeWidth={2.2}
                    fill="url(#trendHrFill)"
                    dot={windowedData.length <= 20 ? { r: 3, fill: '#22d3ee', stroke: '#080B11', strokeWidth: 1.5 } : false}
                    activeDot={{ r: 5.5, fill: '#a5f3fc', stroke: '#060910', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                )}

                {seriesMode !== 'hr' && (
                  <Area
                    yAxisId="hrv"
                    type="monotone"
                    dataKey="hrv"
                    name="HRV (ms)"
                    stroke="#34d399"
                    strokeWidth={2}
                    fill="url(#trendHrvFill)"
                    dot={windowedData.length <= 20 ? { r: 3, fill: '#34d399', stroke: '#080B11', strokeWidth: 1.5 } : false}
                    activeDot={{ r: 5.5, fill: '#a7f3d0', stroke: '#060910', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                )}

                {windowedData.length >= 6 && (
                  <Brush
                    dataKey="timeLabel"
                    height={22}
                    stroke="#334155"
                    fill="#0E131D"
                    travellerWidth={8}
                    tickFormatter={() => ''}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Clean Legend & Footer Link */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {seriesMode !== 'hrv' && (
                <span className="inline-flex items-center space-x-1.5">
                  <span className="w-3 h-0.5 bg-cyan-400 inline-block" />
                  <span>Heart Rate (BPM)</span>
                </span>
              )}
              {seriesMode !== 'hr' && (
                <span className="inline-flex items-center space-x-1.5">
                  <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
                  <span>HRV · RMSSD (ms)</span>
                </span>
              )}
              {hrZoneConfig?.enabled && seriesMode !== 'hrv' && (
                <span className="inline-flex items-center space-x-1.5">
                  <span className="w-3 h-2 bg-cyan-400/20 border border-cyan-400/40 inline-block rounded-xs" />
                  <span>Target Zone ({hrZoneConfig.minBpm}–{hrZoneConfig.maxBpm} BPM)</span>
                </span>
              )}
            </div>

            {onOpenAnalytics && (
              <button
                type="button"
                onClick={onOpenAnalytics}
                className="inline-flex items-center space-x-1.5 text-cyan-400 hover:text-cyan-300 font-medium self-start sm:self-auto"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Open Clinical Export</span>
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
