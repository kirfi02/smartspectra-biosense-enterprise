import React, { useState, useMemo } from 'react';
import { Sliders, Cpu, Download, CheckCircle2, Terminal, Bluetooth, HeartPulse, AlertTriangle } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar
} from 'recharts';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';

interface SDKInspectorProps {
  metrics: BiometricMetrics;
}

export const SDKInspector: React.FC<SDKInspectorProps> = ({ metrics }) => {
  const [sensitivity, setSensitivity] = useState<number>(85);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);
  const [bleConnected, setBleConnected] = useState<boolean>(false);
  const [bleDeviceName, setBleDeviceName] = useState<string>('');
  const [bleHeartRate, setBleHeartRate] = useState<number | null>(null);
  const [bleError, setBleError] = useState<string | null>(null);

  const exportCSV = () => {
    let csv = 'Timestamp,HeartRate,HRV,RespirationRate,StressIndex,FocusScore,BlinkRate,SignalQuality\n';
    csv += `${new Date().toISOString()},${metrics.heartRate},${metrics.hrv},${metrics.respirationRate},${metrics.stressIndex},${metrics.focusScore},${metrics.blinkRate},${metrics.signalQuality}\n`;

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smartspectra_production_telemetry.csv';
    a.click();

    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 3000);
  };

  const connectBluetoothSensor = async () => {
    setBleError(null);
    try {
      if (!(navigator as any).bluetooth) {
        setBleError('Web Bluetooth requires a supported Chromium browser over HTTPS.');
        return;
      }
      const device = await (navigator as any).bluetooth.requestDevice({
        filters: [{ services: ['heart_rate'] }]
      });

      setBleDeviceName(device.name || 'BLE Heart Rate Sensor');
      device.addEventListener('gattserverdisconnected', () => {
        setBleConnected(false);
        setBleHeartRate(null);
      });

      const server = await device.gatt.connect();
      const service = await server.getPrimaryService('heart_rate');
      const characteristic = await service.getCharacteristic('heart_rate_measurement');

      await characteristic.startNotifications();
      characteristic.addEventListener('characteristicvaluechanged', (event: Event) => {
        const target = event.target as any;
        if (target && target.value) {
          const value: DataView = target.value;
          const flags = value.getUint8(0);
          const rate16Bits = flags & 0x1;
          const hr = rate16Bits ? value.getUint16(1, true) : value.getUint8(1);
          setBleHeartRate(hr);
        }
      });

      setBleConnected(true);
    } catch (err: any) {
      console.warn('Bluetooth pairing cancelled or unavailable:', err);
      setBleError(err?.message || 'BLE pairing was cancelled or no heart_rate GATT sensor was found.');
    }
  };

  const waveSlice = metrics.rppgWaveform.slice(-60);
  const gainScale = sensitivity / 85;

  const waveData = useMemo(
    () =>
      waveSlice.map((val, idx) => ({
        frame: idx + 1,
        timeSec: ((idx - waveSlice.length + 1) / 30).toFixed(2),
        bvp: Number((val * gainScale).toFixed(5))
      })),
    [waveSlice, gainScale]
  );

  const radarData = useMemo(
    () => [
      { axis: 'SNR Lock', score: Math.round(metrics.signalQuality) },
      { axis: 'Focus', score: Math.round(metrics.focusScore) },
      { axis: 'Calm', score: Math.max(0, 100 - Math.round(metrics.stressIndex)) },
      { axis: 'HRV Index', score: Math.min(100, Math.round((metrics.hrv / 110) * 100)) },
      { axis: 'Blink Sync', score: Math.max(20, Math.min(100, Math.round(100 - Math.abs(15 - metrics.blinkRate) * 4))) }
    ],
    [metrics.signalQuality, metrics.focusScore, metrics.stressIndex, metrics.hrv, metrics.blinkRate]
  );

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-amber-400">
            Developer Signal Workbench
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            SDK Inspector &amp; BLE Calibration
          </h1>
          <p className="text-slate-400 text-sm max-w-xl">
            Inspect raw green-channel rPPG waveforms, pair a Web Bluetooth chest strap for ground-truth validation, and export CSV telemetry.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={connectBluetoothSensor}
            className={`min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl font-semibold text-xs border transition-colors ${
              bleConnected
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'glass-subpanel hover:border-cyan-400/35 text-white'
            }`}
          >
            <Bluetooth className="w-4 h-4 text-cyan-400" />
            <span>
              {bleConnected ? `${bleDeviceName} (${bleHeartRate ?? '--'} BPM)` : 'Pair BLE Chest Strap'}
            </span>
          </button>

          <button
            onClick={exportCSV}
            className="min-h-[44px] flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {bleError && (
        <div className="bg-amber-500/10 border border-amber-500/30 text-amber-300 px-4 py-3 rounded-xl flex items-center justify-between gap-3 text-xs sm:text-sm">
          <div className="flex items-center space-x-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>{bleError}</span>
          </div>
          <button onClick={() => setBleError(null)} className="text-xs font-semibold hover:text-white shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {exportSuccess && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Telemetry snapshot exported to CSV.</span>
        </div>
      )}

      {/* Controls & Pipeline Readouts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">SDK Parameters</h3>
              <p className="text-xs text-slate-400">CHROM optical filter gain</p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs text-slate-300 mb-2">
                <span>rPPG Optical Gain</span>
                <span className="font-mono text-amber-400">{sensitivity}%</span>
              </div>
              <input
                type="range"
                min="20"
                max="100"
                value={sensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            {bleConnected && (
              <div className="bg-emerald-500/10 border border-emerald-500/30 p-3 rounded-xl flex items-center justify-between text-xs text-emerald-300">
                <span className="flex items-center space-x-2">
                  <HeartPulse className="w-4 h-4 text-emerald-400" />
                  <span>BLE Reference HR</span>
                </span>
                <span className="font-mono font-bold text-emerald-400">{bleHeartRate ?? '--'} BPM</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-4 border-t border-cyan-500/15 text-xs">
              <span className="text-slate-400">Engine State</span>
              <span className={`font-mono font-semibold ${metrics.isLive ? 'text-emerald-400' : 'text-slate-400'}`}>
                {metrics.isLive ? 'Live rPPG Active' : 'Standby'}
              </span>
            </div>
          </div>
        </div>

        <div className="md:col-span-2 glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Pipeline Telemetry &amp; Calibration Radar</h3>
              <p className="text-xs text-slate-400">Real-time optical processing &amp; 5-axis signal balance</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-7 grid grid-cols-2 gap-3">
              <div className="glass-subpanel p-4 rounded-xl">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Sample Rate</span>
                <p className="text-lg font-bold text-white font-mono tabular-nums mt-1">30 FPS</p>
              </div>
              <div className="glass-subpanel p-4 rounded-xl">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Signal SNR</span>
                <p className="text-lg font-bold text-emerald-400 font-mono tabular-nums mt-1">
                  {metrics.signalQuality}%
                </p>
              </div>
              <div className="glass-subpanel p-4 rounded-xl">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Face Mesh</span>
                <p className="text-lg font-bold text-cyan-400 font-mono mt-1">
                  {metrics.mlModelLoaded ? 'TFJS' : 'Skin ROI'}
                </p>
              </div>
              <div className="glass-subpanel p-4 rounded-xl">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Bandpass</span>
                <p className="text-sm font-bold text-indigo-300 font-mono mt-1.5">0.7–4.0 Hz</p>
              </div>
            </div>

            <div className="lg:col-span-5 h-48 glass-subpanel rounded-xl p-2 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="52%" outerRadius="68%" data={radarData}>
                  <PolarGrid stroke="#1e293b" />
                  <PolarAngleAxis
                    dataKey="axis"
                    tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                  />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar
                    name="Telemetry"
                    dataKey="score"
                    stroke="#22d3ee"
                    strokeWidth={2}
                    fill="#22d3ee"
                    fillOpacity={0.22}
                    isAnimationActive={false}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Recharts Raw BVP Oscilloscope */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
              <Terminal className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-white">Green-Channel BVP Signal Buffer</h3>
              <p className="text-xs text-slate-400">
                Normalized AC/DC optical intensity time-series · Gain {sensitivity}%
              </p>
            </div>
          </div>
          <span className="text-xs font-mono text-slate-400">Buffer: {waveSlice.length} frames · 30 Hz</span>
        </div>

        <div className="h-56 glass-subpanel rounded-xl pt-3 pr-3 pb-1 pl-0 min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={waveData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
              <defs>
                <linearGradient id="sdkBvpFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22d3ee" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#22d3ee" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="#1e293b" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="timeSec"
                stroke="#475569"
                tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                tickFormatter={(v: string) => `${v}s`}
                minTickGap={26}
              />
              <YAxis
                stroke="#475569"
                tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'JetBrains Mono, monospace' }}
                width={52}
                tickFormatter={(v: number) => v.toFixed(3)}
              />
              <ReferenceLine y={0} stroke="#334155" strokeDasharray="3 3" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#080B11',
                  borderColor: '#334155',
                  borderRadius: '10px',
                  fontSize: '12px',
                  fontFamily: 'JetBrains Mono, monospace'
                }}
                labelFormatter={(label) => `Offset ${label}s`}
                formatter={(val: unknown) => [Number(val).toFixed(5), 'BVP AC/DC']}
              />
              <Area
                type="monotone"
                dataKey="bvp"
                stroke="#22d3ee"
                strokeWidth={2}
                fill="url(#sdkBvpFill)"
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
