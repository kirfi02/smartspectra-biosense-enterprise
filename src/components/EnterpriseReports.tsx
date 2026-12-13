import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  Download,
  RefreshCw,
  FileText,
  FileSpreadsheet,
  Save,
  Camera,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import jsPDF from 'jspdf';
import {
  BiometricSessionRecord,
  fetchBiometricSessions,
  saveBiometricSession
} from '../firebase';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';

interface EnterpriseReportsProps {
  currentUser: FirebaseUser | null;
  metrics: BiometricMetrics;
  isCameraActive: boolean;
  toggleCamera: () => void;
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const EnterpriseReports: React.FC<EnterpriseReportsProps> = ({
  currentUser,
  metrics,
  isCameraActive,
  toggleCamera
}) => {
  const [sessions, setSessions] = useState<BiometricSessionRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingLive, setSavingLive] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [modeFilter, setModeFilter] = useState<string>('all');
  const [rangeFilter, setRangeFilter] = useState<'all' | '24h' | '7d'>('all');

  const showStatus = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const loadSessions = useCallback(async () => {
    if (!currentUser) {
      setSessions([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchBiometricSessions(currentUser.uid);
      setSessions(data);
    } catch (err: any) {
      console.error('Error loading biometric sessions:', err);
      setErrorMsg('Unable to load biometric audit sessions from Firestore.');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleSaveLiveSession = async () => {
    if (!currentUser || !isCameraActive || metrics.heartRate < 35) return;
    setSavingLive(true);
    setErrorMsg(null);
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
        mode: 'analytics',
        rppgWaveform: metrics.rppgWaveform,
        sampleRateHz: 30
      });
      setSessions(prev => [saved, ...prev]);
      showStatus('Live rPPG pulse session saved to Firestore.');
    } catch (err) {
      console.error('Failed to capture session:', err);
      setErrorMsg('Failed to save rPPG session to Firestore. Check authentication status.');
    } finally {
      setSavingLive(false);
    }
  };

  const filteredSessions = useMemo(() => {
    const now = Date.now();
    return sessions.filter(s => {
      if (modeFilter !== 'all' && s.mode !== modeFilter) return false;
      if (rangeFilter !== 'all' && s.timestamp) {
        const ts = new Date(s.timestamp).getTime();
        const cutoff = rangeFilter === '24h' ? 86400000 : 7 * 86400000;
        if (now - ts > cutoff) return false;
      }
      return true;
    });
  }, [sessions, modeFilter, rangeFilter]);

  const availableModes = useMemo(() => {
    const set = new Set(sessions.map(s => s.mode).filter(Boolean));
    return ['all', ...Array.from(set)];
  }, [sessions]);

  const summary = useMemo(() => {
    if (filteredSessions.length === 0) {
      return { avgHr: 0, minHr: 0, maxHr: 0, avgHrv: 0, avgStress: 0, avgSnr: 0 };
    }
    const hrs = filteredSessions.map(s => Number(s.heartRate) || 0);
    const hrvs = filteredSessions.map(s => Number(s.hrv ?? 65));
    const stresses = filteredSessions.map(s => Number(s.stressIndex) || 0);
    const snrs = filteredSessions.map(s => Number(s.signalQuality ?? 0));
    const count = filteredSessions.length;
    return {
      avgHr: Math.round(hrs.reduce((a, b) => a + b, 0) / count),
      minHr: Math.min(...hrs),
      maxHr: Math.max(...hrs),
      avgHrv: Math.round(hrvs.reduce((a, b) => a + b, 0) / count),
      avgStress: Math.round(stresses.reduce((a, b) => a + b, 0) / count),
      avgSnr: Math.round(snrs.reduce((a, b) => a + b, 0) / count)
    };
  }, [filteredSessions]);

  const buildLivePseudoSession = (): BiometricSessionRecord => ({
    id: `live_${Date.now()}`,
    userId: currentUser?.uid || 'local_operator',
    heartRate: metrics.heartRate,
    hrv: metrics.hrv,
    stressIndex: metrics.stressIndex,
    respirationRate: metrics.respirationRate,
    focusScore: metrics.focusScore,
    blinkRate: metrics.blinkRate,
    signalQuality: metrics.signalQuality,
    postureStatus: metrics.postureStatus,
    mode: 'live_capture',
    rppgWaveform: metrics.rppgWaveform,
    sampleRateHz: 30,
    timestamp: new Date().toISOString()
  });

  // Multi-session clinical CSV export including raw BVP waveform array
  const exportBatchCSV = (rows: BiometricSessionRecord[]) => {
    if (rows.length === 0) return;
    const headers = [
      'SessionID',
      'Timestamp',
      'Mode',
      'HeartRate_BPM',
      'HRV_ms',
      'RespirationRate_BrM',
      'StressIndex_Pct',
      'FocusScore_Pct',
      'BlinkRate_PerMin',
      'SignalQuality_Pct',
      'PostureStatus',
      'SampleRate_Hz',
      'WaveformSamplesCount',
      'RawBVPWaveform_JSON'
    ];
    const lines = [headers.join(',')];
    rows.forEach(s => {
      const wave = Array.isArray(s.rppgWaveform) ? s.rppgWaveform : [];
      lines.push(
        [
          escapeCsvCell(s.id || 'live'),
          escapeCsvCell(s.timestamp),
          escapeCsvCell(s.mode),
          escapeCsvCell(s.heartRate),
          escapeCsvCell(s.hrv ?? ''),
          escapeCsvCell(s.respirationRate),
          escapeCsvCell(s.stressIndex),
          escapeCsvCell(s.focusScore),
          escapeCsvCell(s.blinkRate ?? ''),
          escapeCsvCell(s.signalQuality ?? ''),
          escapeCsvCell(s.postureStatus ?? ''),
          escapeCsvCell(s.sampleRateHz ?? 30),
          escapeCsvCell(wave.length),
          escapeCsvCell(JSON.stringify(wave))
        ].join(',')
      );
    });
    triggerDownload(
      lines.join('\n'),
      `smartspectra_raw_rppg_sessions_${new Date().toISOString().slice(0, 10)}.csv`,
      'text/csv;charset=utf-8;'
    );
    showStatus(`Exported ${rows.length} rPPG session(s) to CSV.`);
  };

  // Single-session sample-by-sample raw rPPG pulse CSV
  const exportSingleSessionRawCSV = (session: BiometricSessionRecord) => {
    const wave = Array.isArray(session.rppgWaveform) ? session.rppgWaveform : [];
    const hz = session.sampleRateHz || 30;
    const dtMs = 1000 / hz;

    const lines = [
      `# SmartSpectra BioSense - Raw Optical rPPG Pulse Session`,
      `# SessionID,${escapeCsvCell(session.id || 'live')}`,
      `# Timestamp,${escapeCsvCell(session.timestamp)}`,
      `# Mode,${escapeCsvCell(session.mode)}`,
      `# HeartRate_BPM,${session.heartRate}`,
      `# HRV_ms,${session.hrv ?? ''}`,
      `# Respiration_BrM,${session.respirationRate}`,
      `# StressIndex_Pct,${session.stressIndex}`,
      `# SignalQuality_Pct,${session.signalQuality ?? ''}`,
      `# SampleRate_Hz,${hz}`,
      'SampleIndex,TimeOffset_ms,RawGreenChannel_BVP'
    ];

    if (wave.length === 0) {
      lines.push('0,0,0');
    } else {
      wave.forEach((amp, idx) => {
        lines.push(`${idx},${(idx * dtMs).toFixed(2)},${amp}`);
      });
    }

    const stamp = (session.timestamp || new Date().toISOString()).replace(/[:.]/g, '-').slice(0, 19);
    triggerDownload(
      lines.join('\n'),
      `rppg_pulse_session_${stamp}.csv`,
      'text/csv;charset=utf-8;'
    );
    showStatus('Downloaded raw rPPG pulse waveform CSV.');
  };

  // Draw a crisp BVP waveform vector chart inside jsPDF
  const drawWaveformOnPdf = (
    doc: jsPDF,
    wave: number[],
    x: number,
    y: number,
    w: number,
    h: number
  ) => {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.rect(x, y, w, h, 'FD');

    const midY = y + h / 2;
    doc.setDrawColor(226, 232, 240);
    doc.line(x, midY, x + w, midY);

    if (wave.length < 2) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      doc.text('No raw BVP waveform samples recorded for this session.', x + 6, midY + 2);
      return;
    }

    const maxAbs = Math.max(0.005, ...wave.map(v => Math.abs(v)));
    doc.setDrawColor(8, 145, 178);
    doc.setLineWidth(0.5);

    const stepX = w / (wave.length - 1);
    for (let i = 1; i < wave.length; i++) {
      const x1 = x + (i - 1) * stepX;
      const x2 = x + i * stepX;
      const y1 = midY - (wave[i - 1] / maxAbs) * (h * 0.4);
      const y2 = midY - (wave[i] / maxAbs) * (h * 0.4);
      doc.line(x1, y1, x2, y2);
    }
  };

  // Single-session Clinical PDF with vitals + raw BVP waveform plot
  const exportSingleSessionPDF = (session: BiometricSessionRecord) => {
    const doc = new jsPDF();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(15, 23, 42);
    doc.text('SmartSpectra BioSense - Raw rPPG Pulse Session Report', 14, 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`Operator: ${currentUser?.displayName || currentUser?.email || 'Local Clinical Session'}`, 14, 29);
    doc.text(`Session ID: ${session.id || 'live_buffer'}   |   Timestamp: ${new Date(session.timestamp).toLocaleString()}`, 14, 35);
    doc.text(`Workspace Mode: ${session.mode}   |   Sampling Rate: ${session.sampleRateHz || 30} Hz`, 14, 41);

    // Vitals grid box
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(241, 245, 249);
    doc.rect(14, 48, 182, 28, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(`Heart Rate: ${session.heartRate} BPM`, 20, 58);
    doc.text(`HRV (RMSSD): ${session.hrv ?? '--'} ms`, 80, 58);
    doc.text(`Signal SNR: ${session.signalQuality ?? '--'}%`, 140, 58);

    doc.text(`Respiration: ${session.respirationRate} Br/m`, 20, 69);
    doc.text(`Stress Index: ${session.stressIndex}%`, 80, 69);
    doc.text(`Focus Score: ${session.focusScore}%`, 140, 69);

    // Raw BVP Waveform Plot
    const wave = Array.isArray(session.rppgWaveform) ? session.rppgWaveform : [];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(`Raw Green-Channel CHROM BVP Waveform (${wave.length} samples)`, 14, 88);
    drawWaveformOnPdf(doc, wave, 14, 92, 182, 46);

    // Tabular raw sample excerpt
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Raw Sample Values (AC/DC Normalized Optical Intensity):', 14, 150);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const formatted = wave.length > 0 ? wave.map((v, i) => `[${i}] ${v}`).join('   ') : 'No samples captured.';
    const wrapped = doc.splitTextToSize(formatted, 182);
    doc.text(wrapped.slice(0, 22), 14, 157);

    const stamp = (session.timestamp || new Date().toISOString()).replace(/[:.]/g, '-').slice(0, 19);
    doc.save(`rppg_pulse_session_${stamp}.pdf`);
    showStatus('Downloaded raw rPPG pulse session PDF.');
  };

  // Multi-session Executive Clinical PDF Report
  const exportBatchPDF = (rows: BiometricSessionRecord[]) => {
    if (rows.length === 0) return;
    const doc = new jsPDF();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.setTextColor(15, 23, 42);
    doc.text('SmartSpectra BioSense - Clinical Telemetry Audit', 14, 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`Operator: ${currentUser?.displayName || currentUser?.email || 'Authenticated User'}`, 14, 29);
    doc.text(`Generated: ${new Date().toLocaleString()}   |   Sessions Included: ${rows.length}`, 14, 35);
    doc.text('Architecture: Client-Side Optical rPPG (Zero Cloud Video Storage)', 14, 41);

    // Aggregate KPI bar
    const hrs = rows.map(r => Number(r.heartRate) || 0);
    const avgHr = Math.round(hrs.reduce((a, b) => a + b, 0) / rows.length);
    const minHr = Math.min(...hrs);
    const maxHr = Math.max(...hrs);
    const avgStress = Math.round(rows.reduce((a, r) => a + (Number(r.stressIndex) || 0), 0) / rows.length);
    const avgFocus = Math.round(rows.reduce((a, r) => a + (Number(r.focusScore) || 0), 0) / rows.length);

    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(241, 245, 249);
    doc.rect(14, 47, 182, 18, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `HR Avg/Range: ${avgHr} BPM (${minHr}-${maxHr})    |    Avg Stress: ${avgStress}%    |    Avg Focus: ${avgFocus}%`,
      18,
      58
    );

    // Latest raw BVP trace if available
    const latestWithWave = rows.find(r => Array.isArray(r.rppgWaveform) && r.rppgWaveform.length > 1);
    let y = 74;
    if (latestWithWave && latestWithWave.rppgWaveform) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.text(`Latest Raw rPPG Waveform (${new Date(latestWithWave.timestamp).toLocaleTimeString()})`, 14, y);
      drawWaveformOnPdf(doc, latestWithWave.rppgWaveform, 14, y + 4, 182, 34);
      y += 46;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Recorded Biometric Sessions:', 14, y);
    y += 7;

    rows.forEach((s, idx) => {
      if (y > 274) {
        doc.addPage();
        y = 20;
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(30, 41, 59);
      const samplesCount = Array.isArray(s.rppgWaveform) ? s.rppgWaveform.length : 0;
      doc.text(
        `${idx + 1}. ${new Date(s.timestamp).toLocaleString()} | ${s.mode} | HR: ${s.heartRate} BPM | HRV: ${s.hrv ?? '--'} ms | Stress: ${s.stressIndex}% | SNR: ${s.signalQuality ?? '--'}% | BVP: ${samplesCount}pts`,
        14,
        y
      );
      y += 7;
    });

    doc.save(`smartspectra_clinical_audit_${new Date().toISOString().slice(0, 10)}.pdf`);
    showStatus(`Exported clinical audit PDF (${rows.length} sessions).`);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">
            Clinical Telemetry &amp; Raw Signal Export
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Biometric Analytics &amp; Reports
          </h1>
          <p className="text-slate-400 text-sm max-w-xl">
            Inspect persisted rPPG pulse sessions and export raw green-channel BVP waveforms in clinical CSV or PDF format.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {isCameraActive && currentUser && (
            <button
              onClick={handleSaveLiveSession}
              disabled={savingLive || metrics.heartRate < 35}
              className="min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-semibold text-xs transition-colors disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>
                {savingLive
                  ? 'Saving...'
                  : metrics.heartRate < 35
                    ? `Calibrating (${metrics.calibrationProgress ?? 0}%)`
                    : 'Capture Live Session'}
              </span>
            </button>
          )}

          {isCameraActive && (
            <button
              onClick={() => exportSingleSessionRawCSV(buildLivePseudoSession())}
              className="min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4 text-amber-400" />
              <span>Export Live BVP CSV</span>
            </button>
          )}

          {filteredSessions.length > 0 && (
            <>
              <button
                onClick={() => exportBatchPDF(filteredSessions)}
                className="min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-xs transition-colors"
              >
                <FileText className="w-4 h-4 text-cyan-400" />
                <span>Audit PDF ({filteredSessions.length})</span>
              </button>

              <button
                onClick={() => exportBatchCSV(filteredSessions)}
                className="min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Batch CSV ({filteredSessions.length})</span>
              </button>
            </>
          )}
        </div>
      </div>

      {statusMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live Unsaved Buffer Quick-Export Card */}
      <div className="glass-panel rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <span className={`w-2 h-2 rounded-full ${isCameraActive ? 'bg-emerald-400' : 'bg-slate-600'}`} />
            <span className="text-xs font-semibold text-white">
              {isCameraActive ? 'Live rPPG Buffer Ready for Immediate Export' : 'Live Camera Buffer Standby'}
            </span>
          </div>
          <p className="text-xs text-slate-400 font-mono">
            {isCameraActive
              ? `${metrics.heartRate >= 35 ? `${metrics.heartRate} BPM` : `Calibrating (${metrics.calibrationProgress ?? 0}%)`} · HRV ${metrics.hrv} ms · SNR ${metrics.signalQuality}% · ${metrics.rppgWaveform.length} BVP samples`
              : 'Enable your camera feed to capture and download raw optical rPPG pulse waveforms.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isCameraActive ? (
            <button
              onClick={toggleCamera}
              className="min-h-[42px] flex items-center space-x-2 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors"
            >
              <Camera className="w-4 h-4" />
              <span>Start Camera</span>
            </button>
          ) : (
            <>
              <button
                onClick={() => exportSingleSessionRawCSV(buildLivePseudoSession())}
                className="min-h-[40px] flex items-center space-x-1.5 px-3.5 py-2 rounded-xl glass-subpanel hover:border-cyan-400/35 text-xs font-semibold text-slate-200 transition-colors"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                <span>Live Raw CSV</span>
              </button>
              <button
                onClick={() => exportSingleSessionPDF(buildLivePseudoSession())}
                className="min-h-[40px] flex items-center space-x-1.5 px-3.5 py-2 rounded-xl glass-subpanel hover:border-cyan-400/35 text-xs font-semibold text-slate-200 transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-indigo-400" />
                <span>Live Raw PDF</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Aggregate Telemetry Summary */}
      {currentUser && filteredSessions.length > 0 && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Filtered Sessions</span>
            <p className="text-2xl font-bold text-white font-mono mt-1">{filteredSessions.length}</p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Avg / Range HR</span>
            <p className="text-2xl font-bold text-cyan-400 font-mono mt-1">
              {summary.avgHr} <span className="text-xs text-slate-400">({summary.minHr}-{summary.maxHr})</span>
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Avg HRV / SNR</span>
            <p className="text-2xl font-bold text-emerald-400 font-mono mt-1">
              {summary.avgHrv}ms <span className="text-xs text-slate-400">/ {summary.avgSnr}%</span>
            </p>
          </div>
          <div className="glass-panel rounded-2xl p-4">
            <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Avg Stress Load</span>
            <p
              className={`text-2xl font-bold font-mono mt-1 ${
                summary.avgStress > 60 ? 'text-rose-400' : 'text-emerald-400'
              }`}
            >
              {summary.avgStress}%
            </p>
          </div>
        </div>
      )}

      {/* Sessions Archive */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <Activity className="w-4 h-4 text-cyan-400" />
            <span>Firestore Raw rPPG Sessions</span>
          </h3>

          {currentUser && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by mode"
                value={modeFilter}
                onChange={(e) => setModeFilter(e.target.value)}
                className="min-h-[38px] glass-subpanel rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                {availableModes.map(m => (
                  <option key={m} value={m}>
                    {m === 'all' ? 'All Modes' : m}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by time range"
                value={rangeFilter}
                onChange={(e) => setRangeFilter(e.target.value as 'all' | '24h' | '7d')}
                className="min-h-[38px] glass-subpanel rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              >
                <option value="all">All Time</option>
                <option value="24h">Last 24 Hours</option>
                <option value="7d">Last 7 Days</option>
              </select>

              <button
                onClick={loadSessions}
                aria-label="Refresh sessions"
                className="min-h-[38px] px-3 py-1.5 rounded-lg glass-subpanel hover:border-cyan-400/35 text-xs text-slate-300 flex items-center space-x-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </div>
          )}
        </div>

        {!currentUser ? (
          <div className="py-12 text-center text-slate-400 space-y-2">
            <p className="text-sm font-medium text-slate-300">
              Sign in with Google to view and archive persisted Firestore rPPG sessions.
            </p>
            <p className="text-xs text-slate-500">
              You can still export your live camera buffer immediately using the Live Buffer controls above.
            </p>
          </div>
        ) : loading ? (
          <div className="py-12 text-center text-slate-400 flex items-center justify-center space-x-2 text-sm">
            <RefreshCw className="w-4 h-4 animate-spin text-cyan-400" />
            <span>Loading cloud telemetry...</span>
          </div>
        ) : filteredSessions.length === 0 ? (
          <div className="py-12 text-center text-slate-400 space-y-2">
            <p className="text-sm font-medium text-slate-300">No recorded rPPG sessions match the current filter.</p>
            <p className="text-xs">
              Enable your camera feed and click Capture Live Session, or wait 60 seconds for automatic logging.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="md:hidden space-y-3">
              {filteredSessions.map((s, idx) => {
                const sampleCount = Array.isArray(s.rppgWaveform) ? s.rppgWaveform.length : 0;
                return (
                  <div key={s.id || idx} className="glass-subpanel rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-400">
                        {new Date(s.timestamp).toLocaleString()}
                      </span>
                      <span className="font-semibold text-cyan-400 capitalize">{s.mode}</span>
                    </div>

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-cyan-500/15 text-xs">
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">HR</span>
                        <span className="font-mono font-bold text-white">{s.heartRate}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">Stress</span>
                        <span
                          className={`font-mono font-bold ${
                            s.stressIndex > 60 ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {s.stressIndex}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">SNR</span>
                        <span className="font-mono text-slate-300">{s.signalQuality ?? '--'}%</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[10px] uppercase">BVP</span>
                        <span className="font-mono text-cyan-300">{sampleCount}pt</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-cyan-500/15">
                      <button
                        onClick={() => exportSingleSessionRawCSV(s)}
                        className="flex-1 min-h-[40px] flex items-center justify-center space-x-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Raw CSV</span>
                      </button>
                      <button
                        onClick={() => exportSingleSessionPDF(s)}
                        className="flex-1 min-h-[40px] flex items-center justify-center space-x-1.5 rounded-lg bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200"
                      >
                        <FileText className="w-3.5 h-3.5 text-indigo-400" />
                        <span>Session PDF</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm text-slate-300">
                <thead className="bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400 border-b border-cyan-500/15">
                  <tr>
                    <th className="px-4 py-3">Timestamp</th>
                    <th className="px-4 py-3">Mode</th>
                    <th className="px-4 py-3">Heart Rate</th>
                    <th className="px-4 py-3">HRV / SNR</th>
                    <th className="px-4 py-3">Stress</th>
                    <th className="px-4 py-3">Raw BVP</th>
                    <th className="px-4 py-3 text-right">Session Export</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-cyan-500/10">
                  {filteredSessions.map((s, idx) => {
                    const sampleCount = Array.isArray(s.rppgWaveform) ? s.rppgWaveform.length : 0;
                    return (
                      <tr key={s.id || idx} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-slate-400">
                          {new Date(s.timestamp).toLocaleString()}
                        </td>
                        <td className="px-4 py-3 font-medium text-cyan-400 capitalize">{s.mode}</td>
                        <td className="px-4 py-3 font-mono font-semibold text-white">{s.heartRate} BPM</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-300">
                          {s.hrv ?? '--'} ms · {s.signalQuality ?? '--'}%
                        </td>
                        <td className="px-4 py-3 font-mono">
                          <span
                            className={`text-xs font-semibold ${
                              s.stressIndex > 60 ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {s.stressIndex}%
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-cyan-300">
                          {sampleCount} samples
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center space-x-2">
                            <button
                              onClick={() => exportSingleSessionRawCSV(s)}
                              className="px-2.5 py-1.5 rounded-lg glass-subpanel hover:border-cyan-400/35 text-xs font-medium text-slate-200 inline-flex items-center space-x-1 transition-colors"
                            >
                              <FileSpreadsheet className="w-3.5 h-3.5 text-cyan-400" />
                              <span>CSV</span>
                            </button>
                            <button
                              onClick={() => exportSingleSessionPDF(s)}
                              className="px-2.5 py-1.5 rounded-lg glass-subpanel hover:border-cyan-400/35 text-xs font-medium text-slate-200 inline-flex items-center space-x-1 transition-colors"
                            >
                              <FileText className="w-3.5 h-3.5 text-indigo-400" />
                              <span>PDF</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
