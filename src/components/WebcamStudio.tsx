import React, { useRef, useEffect, useState } from 'react';
import {
  Camera,
  HeartPulse,
  Activity,
  VideoOff,
  Download,
  CheckCircle2,
  Eye,
  AlertTriangle,
  Bell,
  Volume2,
  VolumeX,
  Flame
} from 'lucide-react';
import { BiometricMetrics, smartSpectraSDK } from '../sdk/SmartSpectraSDK';
import {
  HrZoneConfig,
  HR_ZONE_PRESETS,
  playHrZoneAlertTone,
  playHeartbeatPulseTick,
  unlockSharedAudio
} from '../utils/hrZoneAlerts';

interface WebcamStudioProps {
  metrics: BiometricMetrics;
  isCameraActive: boolean;
  toggleCamera: () => void;
  hrZoneConfig: HrZoneConfig;
  onUpdateHrZoneConfig: (next: HrZoneConfig) => void;
  clinicalNotice?: string;
}

export const WebcamStudio: React.FC<WebcamStudioProps> = ({
  metrics,
  isCameraActive,
  toggleCamera,
  hrZoneConfig,
  onUpdateHrZoneConfig,
  clinicalNotice = 'Optical webcam rPPG estimates wellness trends only and is not a diagnostic medical device.'
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const thermalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const particleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveContainerRef = useRef<HTMLDivElement | null>(null);
  const [snapshotSaved, setSnapshotSaved] = useState<boolean>(false);
  const [heatmapEnabled, setHeatmapEnabled] = useState<boolean>(true);
  const [thermalOverlayEnabled, setThermalOverlayEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('smartspectra_thermal_overlay_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const [zonePanelOpen, setZonePanelOpen] = useState<boolean>(false);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 640, h: 480 });
  const [waveWidth, setWaveWidth] = useState<number>(320);
  const smoothedPulseRef = useRef<number>(0.5);
  const [pulseTickEnabled, setPulseTickEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem('smartspectra_pulse_tick_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const [pulseTickFlash, setPulseTickFlash] = useState<boolean>(false);
  const lastPulseTickAtRef = useRef<number>(0);
  const lastPeakBurstAtRef = useRef<number>(0);
  const pulseFlashTimerRef = useRef<number | null>(null);

  const particlesRef = useRef<
    Array<{
      x: number;
      y: number;
      prevX: number;
      prevY: number;
      vx: number;
      vy: number;
      radius: number;
      life: number;
      maxLife: number;
      color: string;
    }>
  >([]);
  const shockwavesRef = useRef<
    Array<{
      x: number;
      y: number;
      radius: number;
      maxRadius: number;
      life: number;
      maxLife: number;
      color: string;
    }>
  >([]);
  const waveWidthRef = useRef<number>(320);
  const isCameraActiveRef = useRef<boolean>(isCameraActive);

  useEffect(() => {
    return () => {
      if (pulseFlashTimerRef.current !== null) {
        window.clearTimeout(pulseFlashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const el = waveContainerRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setWaveWidth(el.clientWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isCameraActive && videoRef.current) {
      const stream = smartSpectraSDK.getVideoStream();
      if (stream) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(e => console.log(e));
      }
    }
  }, [isCameraActive]);

  const updateVideoDimensions = () => {
    const el = videoRef.current;
    if (el && el.videoWidth > 0 && el.videoHeight > 0) {
      setVideoDims({ w: el.videoWidth, h: el.videoHeight });
    }
  };

  const takeSnapshot = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      // Mirror horizontally to match the studio monitor orientation
      ctx.save();
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      if (thermalOverlayEnabled && thermalCanvasRef.current && metrics.faceDetected) {
        ctx.drawImage(thermalCanvasRef.current, 0, 0, canvas.width, canvas.height);
      }

      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `smartspectra_snapshot_${new Date().toISOString().slice(0, 10)}.png`;
      a.click();
      setSnapshotSaved(true);
      setTimeout(() => setSnapshotSaved(false), 3000);
    }
  };

  const toggleThermalOverlay = () => {
    const next = !thermalOverlayEnabled;
    setThermalOverlayEnabled(next);
    try {
      localStorage.setItem('smartspectra_thermal_overlay_enabled', String(next));
    } catch {
      // Ignore storage quota errors
    }
  };

  const box = metrics.faceBox || { x: 40, y: 30, width: 80, height: 70 };
  const widthPct = Math.max(8, Math.min(100, (box.width / 160) * 100));
  const heightPct = Math.max(8, Math.min(100, (box.height / 120) * 100));
  const mirroredLeftPct = Math.max(0, Math.min(100 - widthPct, 100 - ((box.x + box.width) / 160) * 100));
  const topPct = Math.max(0, Math.min(100 - heightPct, (box.y / 120) * 100));

  const isPortrait = videoDims.h > videoDims.w;

  // Build undistorted smooth SVG rPPG waveform geometry & detect dynamic systolic pulse peaks
  const waveSamples = metrics.rppgWaveform.slice(-60);
  const svgWidth = Math.max(240, waveWidth);
  const svgHeight = 128;
  const padY = 18;
  const padX = 6;

  const minVal = Math.min(...waveSamples);
  const maxVal = Math.max(...waveSamples);
  const span = Math.max(0.004, maxVal - minVal);
  const meanVal = waveSamples.reduce((acc, v) => acc + v, 0) / Math.max(1, waveSamples.length);

  const points = waveSamples.map((v, idx) => {
    const x =
      waveSamples.length > 1
        ? padX + (idx / (waveSamples.length - 1)) * (svgWidth - padX * 2)
        : svgWidth / 2;
    const norm = (v - minVal) / span; // 0..1
    const y = svgHeight - padY - norm * (svgHeight - padY * 2);
    return { x, y, v, idx };
  });

  // Smooth Catmull-Rom to cubic Bezier path
  let linePath = '';
  if (points.length > 1) {
    linePath = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[Math.max(0, i - 1)];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[Math.min(points.length - 1, i + 2)];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      linePath += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }
  }

  const areaPath =
    points.length > 1
      ? `${linePath} L ${svgWidth} ${svgHeight} L 0 ${svgHeight} Z`
      : '';

  // Dynamic systolic peak detection with minimum horizontal refractory spacing
  const peakMarkers: typeof points = [];
  let lastPeakIdx = -8;
  for (let i = 2; i < points.length - 2; i++) {
    const cur = points[i];
    if (
      isCameraActive &&
      cur.v > meanVal + span * 0.12 &&
      cur.v >= points[i - 1].v &&
      cur.v > points[i + 1].v &&
      cur.v >= points[i - 2].v &&
      cur.v >= points[i + 2].v &&
      i - lastPeakIdx >= 8
    ) {
      peakMarkers.push(cur);
      lastPeakIdx = i;
    }
  }
  const latestPoint = points[points.length - 1];
  const latestPeak = peakMarkers.length > 0 ? peakMarkers[peakMarkers.length - 1] : null;
  const latestPeakOffsetFromEnd = latestPeak ? points.length - 1 - latestPeak.idx : -1;

  const hasValidHr = isCameraActive && metrics.heartRate >= 35;

  const zoneOutOfRange =
    hrZoneConfig.enabled &&
    hasValidHr &&
    !metrics.isCalibrating &&
    metrics.faceDetected &&
    metrics.signalQuality >= 45 &&
    (metrics.heartRate > hrZoneConfig.maxBpm || metrics.heartRate < hrZoneConfig.minBpm);

  const zoneHigh = metrics.heartRate > hrZoneConfig.maxBpm;

  const triggerFlash = () => {
    setPulseTickFlash(true);
    if (pulseFlashTimerRef.current !== null) {
      window.clearTimeout(pulseFlashTimerRef.current);
    }
    pulseFlashTimerRef.current = window.setTimeout(() => {
      setPulseTickFlash(false);
      pulseFlashTimerRef.current = null;
    }, 160);
  };

  const togglePulseTick = () => {
    const next = !pulseTickEnabled;
    setPulseTickEnabled(next);
    try {
      localStorage.setItem('smartspectra_pulse_tick_enabled', String(next));
    } catch {
      // Ignore storage quota errors
    }
    if (next) {
      unlockSharedAudio();
      playHeartbeatPulseTick(zoneOutOfRange && hrZoneConfig.visualEnabled);
      triggerFlash();
    }
  };

  waveWidthRef.current = svgWidth;
  isCameraActiveRef.current = isCameraActive;

  // Spawn an animated particle + shockwave burst when a new systolic peak confirms
  useEffect(() => {
    if (!isCameraActive || !metrics.faceDetected || metrics.signalQuality < 35 || !latestPeak) {
      return;
    }
    if (latestPeakOffsetFromEnd < 2 || latestPeakOffsetFromEnd > 4) return;

    const now = performance.now();
    const minBeatIntervalMs = Math.max(
      320,
      Math.round((60000 / Math.max(45, metrics.heartRate)) * 0.6)
    );
    if (now - lastPeakBurstAtRef.current < minBeatIntervalMs) return;
    lastPeakBurstAtRef.current = now;

    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const isAlert = zoneOutOfRange && hrZoneConfig.visualEnabled;
    const palette = isAlert
      ? ['#fb7185', '#fda4af', '#f59e0b', '#fef3c7']
      : ['#34d399', '#6ee7b7', '#22d3ee', '#ecfeff'];

    const driftVx = -((svgWidth - 12) / 60) * 0.35;
    const count = 16;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 1.1 + Math.random() * 2.4;
      particlesRef.current.push({
        x: latestPeak.x,
        y: latestPeak.y,
        prevX: latestPeak.x,
        prevY: latestPeak.y,
        vx: Math.cos(angle) * speed + driftVx,
        vy: Math.sin(angle) * speed - 0.45,
        radius: 1.2 + Math.random() * 1.9,
        life: 0,
        maxLife: 24 + Math.random() * 16,
        color: palette[i % palette.length]
      });
    }

    // Cap particle pool for bounded memory
    if (particlesRef.current.length > 140) {
      particlesRef.current.splice(0, particlesRef.current.length - 140);
    }

    shockwavesRef.current.push({
      x: latestPeak.x,
      y: latestPeak.y,
      radius: 3.5,
      maxRadius: 26,
      life: 0,
      maxLife: 28,
      color: isAlert ? '#fb7185' : '#34d399'
    });
    if (shockwavesRef.current.length > 12) {
      shockwavesRef.current.shift();
    }
  }, [
    metrics.rppgWaveform,
    metrics.faceDetected,
    metrics.signalQuality,
    metrics.heartRate,
    isCameraActive,
    latestPeak,
    latestPeakOffsetFromEnd,
    svgWidth,
    zoneOutOfRange,
    hrZoneConfig.visualEnabled
  ]);

  // Animate particle burst overlay on the waveform oscilloscope canvas
  useEffect(() => {
    let rafId = 0;

    const renderFrame = () => {
      const canvas = particleCanvasRef.current;
      if (canvas) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.max(240, waveWidthRef.current);
        const targetH = 128;

        if (canvas.width !== Math.round(targetW * dpr) || canvas.height !== Math.round(targetH * dpr)) {
          canvas.width = Math.round(targetW * dpr);
          canvas.height = Math.round(targetH * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.globalCompositeOperation = 'lighter';

          // Render expanding systolic shockwaves
          const waves = shockwavesRef.current;
          for (let i = waves.length - 1; i >= 0; i--) {
            const w = waves[i];
            w.life += 1;
            const progress = w.life / w.maxLife;
            if (progress >= 1) {
              waves.splice(i, 1);
              continue;
            }
            const eased = 1 - Math.pow(1 - progress, 3);
            const r = 3.5 + (w.maxRadius - 3.5) * eased;
            const alpha = (1 - progress) * 0.72;
            ctx.beginPath();
            ctx.arc(w.x, w.y, r, 0, Math.PI * 2);
            ctx.strokeStyle = w.color;
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 1.6 * (1 - progress * 0.5);
            ctx.stroke();
          }

          // Render radial particle sparks with motion trails
          const particles = particlesRef.current;
          for (let i = particles.length - 1; i >= 0; i--) {
            const p = particles[i];
            p.life += 1;
            if (p.life >= p.maxLife) {
              particles.splice(i, 1);
              continue;
            }
            p.prevX = p.x;
            p.prevY = p.y;
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.94;
            p.vy = p.vy * 0.94 - 0.025;

            const t = p.life / p.maxLife;
            const alpha = Math.pow(1 - t, 1.35);

            // Spark streak
            ctx.beginPath();
            ctx.moveTo(p.prevX, p.prevY);
            ctx.lineTo(p.x, p.y);
            ctx.strokeStyle = p.color;
            ctx.globalAlpha = alpha * 0.75;
            ctx.lineWidth = Math.max(0.8, p.radius * (1 - t * 0.5));
            ctx.lineCap = 'round';
            ctx.stroke();

            // Luminous particle core
            ctx.beginPath();
            ctx.arc(p.x, p.y, Math.max(0.7, p.radius * (1 - t * 0.45)), 0, Math.PI * 2);
            ctx.fillStyle = p.color;
            ctx.globalAlpha = alpha;
            ctx.shadowBlur = 8;
            ctx.shadowColor = p.color;
            ctx.fill();
            ctx.shadowBlur = 0;
          }

          ctx.restore();
        }
      }

      if (isCameraActiveRef.current || particlesRef.current.length > 0 || shockwavesRef.current.length > 0) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    if (isCameraActive || particlesRef.current.length > 0 || shockwavesRef.current.length > 0) {
      rafId = window.requestAnimationFrame(renderFrame);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isCameraActive]);

  useEffect(() => {
    if (
      !pulseTickEnabled ||
      !isCameraActive ||
      !metrics.faceDetected ||
      metrics.heartRate < 35 ||
      metrics.signalQuality < 35 ||
      !latestPeak
    ) {
      return;
    }

    // Trigger strictly when a newly confirmed systolic peak enters the leading confirmation window
    if (latestPeakOffsetFromEnd < 2 || latestPeakOffsetFromEnd > 4) return;

    const now = performance.now();
    const minBeatIntervalMs = Math.max(
      320,
      Math.round((60000 / Math.max(45, metrics.heartRate)) * 0.6)
    );
    if (now - lastPulseTickAtRef.current < minBeatIntervalMs) return;

    lastPulseTickAtRef.current = now;
    playHeartbeatPulseTick(zoneOutOfRange && hrZoneConfig.visualEnabled);
    triggerFlash();
  }, [
    metrics.rppgWaveform,
    pulseTickEnabled,
    isCameraActive,
    metrics.faceDetected,
    metrics.signalQuality,
    metrics.heartRate,
    latestPeak,
    latestPeakOffsetFromEnd,
    zoneOutOfRange,
    hrZoneConfig.visualEnabled
  ]);

  // Render live thermal vascular blood-flow gradient directly onto the camera canvas
  const rawLatestWave = waveSamples[waveSamples.length - 1] ?? 0;
  const instantNormPulse = Math.max(0, Math.min(1, (rawLatestWave - minVal) / span));

  useEffect(() => {
    const canvas = thermalCanvasRef.current;
    if (!canvas) return;

    const targetW = Math.max(320, Math.min(640, videoDims.w || 640));
    const targetH = Math.max(240, Math.min(640, videoDims.h || 480));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, targetW, targetH);

    if (!isCameraActive || !thermalOverlayEnabled || !metrics.faceDetected) {
      return;
    }

    // Smoothly track systolic/diastolic BVP excursion
    smoothedPulseRef.current += (instantNormPulse - smoothedPulseRef.current) * 0.35;
    const p = smoothedPulseRef.current;

    const fx = (mirroredLeftPct / 100) * targetW;
    const fy = (topPct / 100) * targetH;
    const fw = (widthPct / 100) * targetW;
    const fh = (heightPct / 100) * targetH;
    const cx = fx + fw * 0.5;
    const cy = fy + fh * 0.48;

    ctx.save();
    // Clip perfusion gradient cleanly to an anatomical face ellipse
    ctx.beginPath();
    ctx.ellipse(cx, cy, fw * 0.48, fh * 0.5, 0, 0, Math.PI * 2);
    ctx.clip();

    // 1. Base facial thermal aura (cool cyan-blue baseline shifting warmer on systole)
    const baseGrad = ctx.createRadialGradient(cx, cy, fw * 0.08, cx, cy, Math.max(fw, fh) * 0.62);
    baseGrad.addColorStop(0, `rgba(249, 115, 22, ${(0.12 + p * 0.22).toFixed(3)})`);
    baseGrad.addColorStop(0.42, `rgba(16, 185, 129, ${(0.14 + p * 0.14).toFixed(3)})`);
    baseGrad.addColorStop(0.78, `rgba(14, 165, 233, ${(0.22 - p * 0.06).toFixed(3)})`);
    baseGrad.addColorStop(1, 'rgba(14, 165, 233, 0)');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(fx, fy, fw, fh);

    // 2. Forehead supraorbital CHROM hotspot (primary arterial pulse peak)
    const fhX = fx + fw * 0.5;
    const fhY = fy + fh * 0.24;
    const fhRadius = fw * (0.28 + p * 0.1);
    const foreheadGrad = ctx.createRadialGradient(fhX, fhY, fhRadius * 0.08, fhX, fhY, fhRadius);
    foreheadGrad.addColorStop(0, `rgba(254, 240, 138, ${(0.28 + p * 0.36).toFixed(3)})`);
    foreheadGrad.addColorStop(0.32, `rgba(244, 63, 94, ${(0.24 + p * 0.34).toFixed(3)})`);
    foreheadGrad.addColorStop(0.68, `rgba(245, 158, 11, ${(0.16 + p * 0.2).toFixed(3)})`);
    foreheadGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = foreheadGrad;
    ctx.beginPath();
    ctx.arc(fhX, fhY, fhRadius, 0, Math.PI * 2);
    ctx.fill();

    // 3. Bilateral malar (cheek) capillary blush perfusion hotspots
    const cheekSpots = [
      { x: fx + fw * 0.29, y: fy + fh * 0.57 },
      { x: fx + fw * 0.71, y: fy + fh * 0.57 }
    ];
    const cheekRadius = fw * (0.21 + p * 0.07);
    cheekSpots.forEach(spot => {
      const cheekGrad = ctx.createRadialGradient(spot.x, spot.y, cheekRadius * 0.08, spot.x, spot.y, cheekRadius);
      cheekGrad.addColorStop(0, `rgba(251, 146, 60, ${(0.2 + p * 0.32).toFixed(3)})`);
      cheekGrad.addColorStop(0.45, `rgba(239, 68, 68, ${(0.14 + p * 0.22).toFixed(3)})`);
      cheekGrad.addColorStop(0.8, `rgba(56, 189, 248, 0.08)`);
      cheekGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = cheekGrad;
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, cheekRadius, 0, Math.PI * 2);
      ctx.fill();
    });

    // 4. Subtle iso-thermal forehead contour ring expanding on systolic peak
    if (p > 0.45) {
      ctx.strokeStyle = `rgba(253, 224, 71, ${((p - 0.45) * 0.75).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(fhX, fhY, fw * (0.16 + p * 0.06), fh * (0.09 + p * 0.03), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }, [
    isCameraActive,
    thermalOverlayEnabled,
    metrics.faceDetected,
    instantNormPulse,
    mirroredLeftPct,
    topPct,
    widthPct,
    heightPct,
    videoDims.w,
    videoDims.h
  ]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Studio Control Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">
            Optical rPPG Studio Lab
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Clinical Optical Studio
          </h1>
          <p className="text-slate-400 text-sm max-w-xl">
            Live facial ROI tracking with forehead CHROM vascular pulse extraction and zero-storage local processing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => setZonePanelOpen(!zonePanelOpen)}
            className={`min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors ${
              zoneOutOfRange && hrZoneConfig.visualEnabled
                ? zoneHigh
                  ? 'bg-rose-500/15 text-rose-300 border-rose-500/45'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/45'
                : zonePanelOpen
                  ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                  : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
            }`}
          >
            <Bell className="w-4 h-4" />
            <span className="font-mono">
              {hrZoneConfig.enabled ? `Zone ${hrZoneConfig.minBpm}–${hrZoneConfig.maxBpm}` : 'Alerts Off'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setHeatmapEnabled(!heatmapEnabled)}
            className={`min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              heatmapEnabled
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
            }`}
          >
            <Eye className="w-4 h-4" />
            <span>{heatmapEnabled ? 'ROI Overlay ON' : 'ROI Overlay OFF'}</span>
          </button>

          <button
            type="button"
            onClick={toggleThermalOverlay}
            aria-pressed={thermalOverlayEnabled}
            title="Toggle live thermal facial blood flow overlay on camera canvas"
            className={`min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              thermalOverlayEnabled
                ? 'bg-amber-500/15 text-amber-300 border-amber-500/45'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
            }`}
          >
            <Flame className="w-4 h-4" />
            <span>{thermalOverlayEnabled ? 'Thermal Flow ON' : 'Thermal Flow OFF'}</span>
          </button>

          <button
            type="button"
            onClick={togglePulseTick}
            aria-pressed={pulseTickEnabled}
            title="Play audio heartbeat pulse tick synced to detected rPPG peaks"
            className={`min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              pulseTickEnabled
                ? pulseTickFlash
                  ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/70'
                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-600'
            }`}
          >
            {pulseTickEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{pulseTickEnabled ? 'Pulse Tick ON' : 'Pulse Tick OFF'}</span>
          </button>

          <button
            onClick={toggleCamera}
            className={`min-h-[44px] flex items-center space-x-2 px-5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
              isCameraActive
                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40 hover:bg-rose-500/25'
                : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
            }`}
          >
            {isCameraActive ? <VideoOff className="w-4 h-4" /> : <Camera className="w-4 h-4" />}
            <span>{isCameraActive ? 'Stop Camera' : 'Start Camera Feed'}</span>
          </button>

          {isCameraActive && (
            <button
              onClick={takeSnapshot}
              className="min-h-[44px] flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Snapshot</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Customizable HR Zone Threshold Panel */}
      {zonePanelOpen && (
        <div className="glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Heart Rate Zone Threshold Alerts</h3>
              <p className="text-xs text-slate-400">
                Trigger visual and audio notifications whenever live rPPG pulse exits your target range.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onUpdateHrZoneConfig({ ...hrZoneConfig, enabled: !hrZoneConfig.enabled })}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  hrZoneConfig.enabled
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                    : 'bg-[#080B11] text-slate-400 border-slate-700'
                }`}
              >
                {hrZoneConfig.enabled ? 'Monitoring ON' : 'Monitoring OFF'}
              </button>

              <button
                onClick={() =>
                  onUpdateHrZoneConfig({ ...hrZoneConfig, visualEnabled: !hrZoneConfig.visualEnabled })
                }
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  hrZoneConfig.visualEnabled
                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                    : 'bg-[#080B11] text-slate-400 border-slate-700'
                }`}
              >
                Visual {hrZoneConfig.visualEnabled ? 'ON' : 'OFF'}
              </button>

              <button
                onClick={() =>
                  onUpdateHrZoneConfig({ ...hrZoneConfig, audioEnabled: !hrZoneConfig.audioEnabled })
                }
                className={`min-h-[36px] inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  hrZoneConfig.audioEnabled
                    ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40'
                    : 'bg-[#080B11] text-slate-400 border-slate-700'
                }`}
              >
                {hrZoneConfig.audioEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                <span>Audio {hrZoneConfig.audioEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                onClick={() => playHrZoneAlertTone('high')}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#080B11] hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
              >
                Test Chime
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-slate-800">
            <div>
              <label className="text-[11px] uppercase tracking-wider text-slate-400 block mb-1.5">
                Target Preset
              </label>
              <div className="flex flex-wrap gap-1.5">
                {HR_ZONE_PRESETS.map(preset => (
                  <button
                    key={preset.id}
                    onClick={() =>
                      onUpdateHrZoneConfig({
                        ...hrZoneConfig,
                        minBpm: preset.minBpm,
                        maxBpm: preset.maxBpm,
                        presetName: preset.id
                      })
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-colors ${
                      hrZoneConfig.presetName === preset.id
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                        : 'bg-[#080B11] text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400 uppercase tracking-wider text-[11px]">Min Threshold</span>
                <span className="font-mono font-bold text-cyan-400">{hrZoneConfig.minBpm} BPM</span>
              </div>
              <input
                type="range"
                min={40}
                max={140}
                value={hrZoneConfig.minBpm}
                onChange={e =>
                  onUpdateHrZoneConfig({
                    ...hrZoneConfig,
                    minBpm: Number(e.target.value),
                    presetName: 'custom'
                  })
                }
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <span className="text-slate-400 uppercase tracking-wider text-[11px]">Max Threshold</span>
                <span className="font-mono font-bold text-rose-400">{hrZoneConfig.maxBpm} BPM</span>
              </div>
              <input
                type="range"
                min={55}
                max={190}
                value={hrZoneConfig.maxBpm}
                onChange={e =>
                  onUpdateHrZoneConfig({
                    ...hrZoneConfig,
                    maxBpm: Number(e.target.value),
                    presetName: 'custom'
                  })
                }
                className="w-full accent-rose-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      )}

      {snapshotSaved && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Camera snapshot downloaded to your device.</span>
        </div>
      )}

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Video Studio Monitor */}
        <div
          className={`lg:col-span-2 glass-panel rounded-2xl overflow-hidden flex flex-col transition-colors ${
            zoneOutOfRange && hrZoneConfig.visualEnabled
              ? zoneHigh
                ? 'border-rose-500/70'
                : 'border-amber-500/70'
              : ''
          }`}
        >
          {/* Monitor Bezel Top Bar */}
          <div className="px-4 py-2.5 bg-slate-950/60 border-b border-cyan-500/15 flex items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <span
                className={`w-2 h-2 rounded-full ${
                  isCameraActive ? (metrics.faceDetected ? 'bg-emerald-400' : 'bg-amber-400') : 'bg-slate-600'
                }`}
              />
              <span className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
                {isCameraActive ? `Optical Feed · ${videoDims.w}×${videoDims.h}` : 'Monitor Standby'}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-400 uppercase tracking-wider">
              {isCameraActive
                ? metrics.faceDetected
                  ? metrics.mlModelLoaded
                    ? 'ML Face Mesh Lock'
                    : 'Skin ROI Lock'
                  : 'Searching Face'
                : 'No Signal'}
            </span>
          </div>

          {/* Center Viewport */}
          {isCameraActive ? (
            <>
              <div className="bg-[#06090F] p-2.5 sm:p-4 flex items-center justify-center flex-1">
                <div
                  className={`relative w-full overflow-hidden rounded-xl bg-black border border-slate-800 ${
                    isPortrait ? 'max-w-[300px] sm:max-w-[340px]' : ''
                  }`}
                  style={{ aspectRatio: `${videoDims.w} / ${videoDims.h}` }}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    onLoadedMetadata={updateVideoDimensions}
                    onResize={updateVideoDimensions}
                    className="w-full h-full object-cover transform -scale-x-100"
                  />

                  {/* Live Thermal Facial Blood Flow Pulsation Canvas */}
                  <canvas
                    ref={thermalCanvasRef}
                    className={`absolute inset-0 w-full h-full pointer-events-none mix-blend-screen transition-opacity duration-200 ${
                      thermalOverlayEnabled && metrics.faceDetected ? 'opacity-100' : 'opacity-0'
                    }`}
                  />

                  {/* Subtle Optical Corner Frame Ticks */}
                  <div className="absolute top-3 left-3 w-4 h-4 border-t border-l border-slate-400/50 pointer-events-none" />
                  <div className="absolute top-3 right-3 w-4 h-4 border-t border-r border-slate-400/50 pointer-events-none" />
                  <div className="absolute bottom-3 left-3 w-4 h-4 border-b border-l border-slate-400/50 pointer-events-none" />
                  <div className="absolute bottom-3 right-3 w-4 h-4 border-b border-r border-slate-400/50 pointer-events-none" />

                  {/* Precision Mirrored Face Tracking Reticle */}
                  <div
                    className="absolute pointer-events-none transition-all duration-100 ease-out"
                    style={{
                      left: `${mirroredLeftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`
                    }}
                  >
                    <div
                      className={`absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 rounded-tl-sm ${
                        metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
                      }`}
                    />
                    <div
                      className={`absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 rounded-tr-sm ${
                        metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
                      }`}
                    />
                    <div
                      className={`absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 rounded-bl-sm ${
                        metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
                      }`}
                    />
                    <div
                      className={`absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 rounded-br-sm ${
                        metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
                      }`}
                    />

                    {/* Subtle Vascular ROI & Optional Thermal Wash */}
                    {metrics.faceDetected && heatmapEnabled && (
                      <>
                        <div className="absolute inset-0 rounded-lg bg-gradient-to-b from-cyan-400/10 via-transparent to-rose-400/10" />
                        <div className="absolute top-[15%] left-[30%] w-[40%] h-[25%] border border-dashed border-cyan-300/70 bg-cyan-400/15 rounded-sm">
                          <span className="absolute -top-4 left-0 font-mono text-[9px] uppercase tracking-widest text-cyan-300 bg-slate-950/85 px-1 rounded">
                            CHROM ROI
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Thermal Perfusion Spectrum Legend (Outside Video Frame) */}
              {thermalOverlayEnabled && (
                <div className="px-4 py-2 bg-slate-950/60 border-t border-cyan-500/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center space-x-2 text-slate-300">
                    <Flame className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="font-medium">Facial Blood Flow Thermal Map</span>
                    <span className="text-slate-500 font-mono">
                      · Forehead + Malar Perfusion
                    </span>
                  </div>
                  <div className="flex items-center space-x-2 font-mono text-[10px] text-slate-400">
                    <span>Diastole</span>
                    <div className="w-24 h-2 rounded-full bg-gradient-to-r from-sky-500 via-amber-400 to-rose-500 border border-slate-700" />
                    <span className="text-rose-300">Systole ({Math.round(instantNormPulse * 100)}%)</span>
                  </div>
                </div>
              )}

              {/* Alignment Warning (Outside Video Frame) */}
              {(!metrics.faceDetected || metrics.signalQuality < 50) && (
                <div className="px-4 py-2 bg-amber-500/10 border-t border-amber-500/25 text-amber-300 flex items-center space-x-2 text-xs">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Keep your face centered with steady front illumination for clean BVP lock.</span>
                </div>
              )}

              {/* Calibration Warmup Progress Banner */}
              {isCameraActive && metrics.faceDetected && !hasValidHr && (
                <div className="px-4 py-2 bg-cyan-500/10 border-t border-cyan-500/25 text-cyan-200 flex items-center justify-between gap-3 text-xs font-mono">
                  <span>Buffering 5.5s POS optical pulse window for accurate BPM lock...</span>
                  <span className="font-bold text-cyan-300 shrink-0">
                    {metrics.calibrationProgress ?? 0}%
                  </span>
                </div>
              )}

              {/* External Telemetry Strip Below Video */}
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-cyan-500/10 border-t border-cyan-500/15 bg-slate-950/60">
                <div className="px-4 py-3">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Optical Pulse
                  </span>
                  <div className="mt-0.5 flex items-baseline space-x-1">
                    <HeartPulse className="w-3.5 h-3.5 text-cyan-400 self-center shrink-0" />
                    <span className="font-mono text-lg font-bold text-white">
                      {hasValidHr ? metrics.heartRate : '--'}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">BPM</span>
                  </div>
                </div>

                <div className="px-4 py-3">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Signal SNR
                  </span>
                  <span
                    className={`mt-0.5 block font-mono text-lg font-bold ${
                      metrics.signalQuality >= 50 ? 'text-emerald-400' : 'text-amber-400'
                    }`}
                  >
                    {metrics.signalQuality}%
                  </span>
                </div>

                <div className="px-4 py-3">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    Respiration
                  </span>
                  <div className="mt-0.5 flex items-baseline space-x-1">
                    <span className="font-mono text-lg font-bold text-slate-100">{metrics.respirationRate}</span>
                    <span className="font-mono text-[11px] text-slate-400">Br/m</span>
                  </div>
                </div>

                <div className="px-4 py-3">
                  <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
                    HRV (RMSSD)
                  </span>
                  <div className="mt-0.5 flex items-baseline space-x-1">
                    <span className="font-mono text-lg font-bold text-indigo-300">{metrics.hrv}</span>
                    <span className="font-mono text-[11px] text-slate-400">ms</span>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 py-16 space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-400">
                <Camera className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-white">Camera Studio Inactive</h3>
                <p className="text-slate-400 text-sm max-w-sm mx-auto">
                  Start the camera feed to initialize MediaPipe face landmark tracking and green-channel rPPG analysis.
                </p>
              </div>
              <button
                onClick={toggleCamera}
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                Start Camera Feed
              </button>
            </div>
          )}
        </div>

        {/* Live Telemetry Readout Panel */}
        <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-white flex items-center space-x-2">
                <Activity className="w-4 h-4 text-cyan-400" />
                <span>Real-Time Biometrics</span>
              </h3>
              <span className="font-mono text-[11px] text-slate-500">POS 0.7–3.3Hz</span>
            </div>

            <div className="divide-y divide-cyan-500/10 rounded-xl glass-subpanel px-4">
              <div className="py-3.5 flex items-center justify-between">
                <span className="text-xs text-slate-400">Heart Rate (rPPG)</span>
                <span className="font-mono text-base font-bold text-cyan-400">
                  {hasValidHr ? `${metrics.heartRate} BPM` : `Calibrating (${metrics.calibrationProgress ?? 0}%)`}
                </span>
              </div>

              <div className="py-3.5 flex items-center justify-between">
                <span className="text-xs text-slate-400">Stress Index</span>
                <span
                  className={`font-mono text-base font-bold ${
                    metrics.stressIndex > 60 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                >
                  {metrics.stressIndex}%
                </span>
              </div>

              <div className="py-3.5 flex items-center justify-between">
                <span className="text-xs text-slate-400">Respiration Rate</span>
                <span className="font-mono text-base font-bold text-indigo-300">{metrics.respirationRate} Br/m</span>
              </div>

              <div className="py-3.5 flex items-center justify-between">
                <span className="text-xs text-slate-400">Posture Alignment</span>
                <span className="font-mono text-sm font-semibold text-slate-200">{metrics.postureStatus}</span>
              </div>

              <div className="py-3.5 flex items-center justify-between">
                <span className="text-xs text-slate-400">Signal Quality (SNR)</span>
                <span
                  className={`font-mono text-base font-bold ${
                    metrics.signalQuality >= 50 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {metrics.signalQuality}%
                </span>
              </div>
            </div>

            {/* Enhanced Live rPPG Oscilloscope Trace with Animated Glow & Peak Pulse Markers */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-400 font-medium">BVP Optical Pulse Trace</span>
                <div className="flex items-center space-x-2.5 font-mono">
                  <button
                    type="button"
                    onClick={togglePulseTick}
                    aria-pressed={pulseTickEnabled}
                    title={pulseTickEnabled ? 'Mute synchronized pulse tick' : 'Enable synchronized pulse tick'}
                    className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md border transition-colors whitespace-nowrap ${
                      pulseTickEnabled
                        ? pulseTickFlash
                          ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200'
                          : 'bg-emerald-500/10 border-emerald-500/35 text-emerald-300'
                        : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {pulseTickEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                    <span>{pulseTickEnabled ? 'Audio Tick' : 'Muted'}</span>
                  </button>
                  <span className={zoneOutOfRange && hrZoneConfig.visualEnabled ? 'text-rose-400' : 'text-emerald-400'}>
                    {isCameraActive ? `${peakMarkers.length} systolic peaks` : 'standby'}
                  </span>
                  <span className="text-slate-500">{waveSamples.length}pts</span>
                </div>
              </div>

              <div
                ref={waveContainerRef}
                className="relative h-32 glass-subpanel rounded-xl overflow-hidden"
              >
                <svg
                  viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                  className="w-full h-full block"
                >
                  <defs>
                    {/* Animated Traveling Glow Stroke Gradient */}
                    <linearGradient id="rppgAnimatedStroke" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor={zoneOutOfRange && hrZoneConfig.visualEnabled ? '#fb7185' : '#0891b2'} stopOpacity="0.55" />
                      <stop offset="35%" stopColor={zoneOutOfRange && hrZoneConfig.visualEnabled ? '#f43f5e' : '#22d3ee'} stopOpacity="1" />
                      <stop offset="55%" stopColor="#6ee7b7" stopOpacity="1" />
                      <stop offset="75%" stopColor={zoneOutOfRange && hrZoneConfig.visualEnabled ? '#f43f5e' : '#22d3ee'} stopOpacity="0.95" />
                      <stop offset="100%" stopColor="#34d399" stopOpacity="0.85" />
                      {isCameraActive && (
                        <>
                          <animate attributeName="x1" values="-60%;40%;-60%" dur="3.2s" repeatCount="indefinite" />
                          <animate attributeName="x2" values="40%;140%;40%" dur="3.2s" repeatCount="indefinite" />
                        </>
                      )}
                    </linearGradient>

                    <linearGradient id="rppgAreaGrad" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor={zoneOutOfRange && hrZoneConfig.visualEnabled ? '#f43f5e' : '#22d3ee'} stopOpacity="0.34" />
                      <stop offset="65%" stopColor="#06b6d4" stopOpacity="0.09" />
                      <stop offset="100%" stopColor="#080b11" stopOpacity="0" />
                    </linearGradient>

                    <linearGradient id="rppgSweepGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#22d3ee" stopOpacity="0" />
                      <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.14" />
                      <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
                    </linearGradient>

                    <filter id="rppgGlow" x="-15%" y="-35%" width="130%" height="170%">
                      <feGaussianBlur stdDeviation="2.5" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>

                    <filter id="rppgOuterBloom" x="-20%" y="-45%" width="140%" height="190%">
                      <feGaussianBlur stdDeviation="4.8" result="wideBlur" />
                    </filter>
                  </defs>

                  {/* Precision Oscilloscope Grid Lines */}
                  <line x1="0" y1={svgHeight * 0.25} x2={svgWidth} y2={svgHeight * 0.25} stroke="#1e293b" strokeWidth="0.6" strokeDasharray="3 3" />
                  <line x1="0" y1={svgHeight * 0.5} x2={svgWidth} y2={svgHeight * 0.5} stroke="#1e293b" strokeWidth="0.8" />
                  <line x1="0" y1={svgHeight * 0.75} x2={svgWidth} y2={svgHeight * 0.75} stroke="#1e293b" strokeWidth="0.6" strokeDasharray="3 3" />

                  {/* Animated Oscilloscope Sweep Shimmer */}
                  {isCameraActive && (
                    <rect x="-56" y="0" width="56" height={svgHeight} fill="url(#rppgSweepGrad)">
                      <animate attributeName="x" from="-56" to={String(svgWidth)} dur="2.6s" repeatCount="indefinite" />
                    </rect>
                  )}

                  {/* Gradient Fill Under Smooth Curve */}
                  {areaPath && <path d={areaPath} fill="url(#rppgAreaGrad)" />}

                  {/* Heart-Rate-Paced Animated Outer Glow Layer */}
                  {linePath && isCameraActive && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke={zoneOutOfRange && hrZoneConfig.visualEnabled ? '#fb7185' : '#22d3ee'}
                      strokeWidth="5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#rppgOuterBloom)"
                      strokeOpacity="0.45"
                    >
                      <animate
                        attributeName="stroke-opacity"
                        values="0.22;0.74;0.22"
                        dur={`${Math.max(0.5, 60 / Math.max(45, metrics.heartRate)).toFixed(2)}s`}
                        repeatCount="indefinite"
                      />
                    </path>
                  )}

                  {/* Glowing Smooth Waveform Path */}
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="url(#rppgAnimatedStroke)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      filter="url(#rppgGlow)"
                    />
                  )}

                  {/* Animated Systolic Pulse Peak Markers */}
                  {peakMarkers.map((pk, idx) => {
                    const labelY = Math.max(10, pk.y - 8);
                    return (
                      <g key={pk.idx}>
                        <line
                          x1={pk.x}
                          y1={pk.y}
                          x2={pk.x}
                          y2={svgHeight}
                          stroke="#34d399"
                          strokeOpacity="0.3"
                          strokeWidth="0.9"
                          strokeDasharray="2 2"
                        />
                        {/* Animated Expanding Pulse Halo */}
                        <circle cx={pk.x} cy={pk.y} r="3.5" fill="none" stroke="#34d399" strokeWidth="1.2">
                          <animate
                            attributeName="r"
                            values="3.5;11"
                            dur="1.4s"
                            begin={`${(idx * 0.22).toFixed(2)}s`}
                            repeatCount="indefinite"
                          />
                          <animate
                            attributeName="stroke-opacity"
                            values="0.85;0"
                            dur="1.4s"
                            begin={`${(idx * 0.22).toFixed(2)}s`}
                            repeatCount="indefinite"
                          />
                        </circle>
                        <circle cx={pk.x} cy={pk.y} r="5" fill="#34d399" fillOpacity="0.22" />
                        <circle cx={pk.x} cy={pk.y} r="2.8" fill="#a7f3d0" stroke="#080b11" strokeWidth="0.9" />
                        <text
                          x={Math.min(svgWidth - 14, Math.max(10, pk.x))}
                          y={labelY}
                          textAnchor="middle"
                          fill="#6ee7b7"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                          fontWeight="600"
                        >
                          P{idx + 1}
                        </text>
                      </g>
                    );
                  })}

                  {/* Animated Leading-Edge Live Sample Beacon */}
                  {isCameraActive && latestPoint && (
                    <g>
                      <circle cx={latestPoint.x} cy={latestPoint.y} r="4.5" fill="#22d3ee" fillOpacity="0.35">
                        <animate attributeName="r" values="4;8.5;4" dur="1.1s" repeatCount="indefinite" />
                        <animate attributeName="fill-opacity" values="0.5;0.1;0.5" dur="1.1s" repeatCount="indefinite" />
                      </circle>
                      <circle cx={latestPoint.x} cy={latestPoint.y} r="2.5" fill="#ecfeff" />
                    </g>
                  )}
                </svg>

                {/* GPU-accelerated Particle Burst Overlay for Detected Systolic Peaks */}
                <canvas
                  ref={particleCanvasRef}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-400 border-t border-cyan-500/15 pt-4 leading-relaxed space-y-1">
            <p>Video frames are analyzed strictly in client-side volatile memory with zero server recording.</p>
            <p className="text-slate-500">{clinicalNotice}</p>
          </div>
        </div>
      </div>
    </div>
  );
};
