import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, HeartPulse } from 'lucide-react';
import { BiometricMetrics, smartSpectraSDK } from '../sdk/SmartSpectraSDK';

interface LiveCameraWidgetProps {
  isCameraActive: boolean;
  metrics: BiometricMetrics;
}

export const LiveCameraWidget: React.FC<LiveCameraWidgetProps> = ({ isCameraActive, metrics }) => {
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 640, h: 480 });

  useEffect(() => {
    if (isCameraActive && videoPreviewRef.current) {
      const stream = smartSpectraSDK.getVideoStream();
      if (stream) {
        videoPreviewRef.current.srcObject = stream;
        videoPreviewRef.current.play().catch(err => console.log('Video preview play error:', err));
      }
    }
  }, [isCameraActive]);

  if (!isCameraActive) return null;

  const updateVideoDimensions = () => {
    const el = videoPreviewRef.current;
    if (el && el.videoWidth > 0 && el.videoHeight > 0) {
      setVideoDims({ w: el.videoWidth, h: el.videoHeight });
    }
  };

  const box = metrics.faceBox || { x: 40, y: 30, width: 80, height: 70 };
  const widthPct = Math.max(8, Math.min(100, (box.width / 160) * 100));
  const heightPct = Math.max(8, Math.min(100, (box.height / 120) * 100));
  const mirroredLeftPct = Math.max(0, Math.min(100 - widthPct, 100 - ((box.x + box.width) / 160) * 100));
  const topPct = Math.max(0, Math.min(100 - heightPct, (box.y / 120) * 100));

  const isPortrait = videoDims.h > videoDims.w;
  const needsBetterLighting = metrics.signalQuality < 50 || !metrics.faceDetected;
  const hasValidHr = metrics.heartRate >= 35;

  return (
    <div className="w-full max-w-md mx-auto glass-panel rounded-2xl overflow-hidden">
      {/* Top Optical Instrument Header */}
      <div className="px-3.5 py-2.5 bg-slate-950/60 border-b border-cyan-500/15 flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2">
          <span className={`w-1.5 h-1.5 rounded-full ${metrics.faceDetected ? 'bg-emerald-400' : 'bg-amber-400'}`} />
          <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-slate-300">
            Optical rPPG · 30 FPS
          </span>
        </div>
        <span
          className={`font-mono text-[10px] uppercase tracking-wider ${
            metrics.faceDetected ? 'text-cyan-400' : 'text-amber-400'
          }`}
        >
          {metrics.faceDetected
            ? hasValidHr
              ? metrics.mlModelLoaded
                ? 'ML Mesh Lock'
                : 'Optical Lock'
              : `Calibrating · ${metrics.calibrationProgress ?? 0}%`
            : 'Align Face'}
        </span>
      </div>

      {/* Unobstructed Video Viewport */}
      <div className="bg-[#06090F] flex items-center justify-center p-2 sm:p-2.5">
        <div
          className={`relative w-full overflow-hidden rounded-xl bg-black border border-slate-800/90 ${
            isPortrait ? 'max-w-[260px] sm:max-w-[290px]' : ''
          }`}
          style={{ aspectRatio: `${videoDims.w} / ${videoDims.h}` }}
        >
          <video
            ref={videoPreviewRef}
            playsInline
            muted
            autoPlay
            onLoadedMetadata={updateVideoDimensions}
            onResize={updateVideoDimensions}
            className="w-full h-full object-cover transform -scale-x-100"
          />

          {/* Subtle Precision Viewfinder Frame Ticks */}
          <div className="absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-slate-400/50 pointer-events-none" />
          <div className="absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-slate-400/50 pointer-events-none" />
          <div className="absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-slate-400/50 pointer-events-none" />
          <div className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-slate-400/50 pointer-events-none" />

          {/* Mirrored Face Tracking Reticle + Forehead ROI Bracket */}
          <div
            className="absolute pointer-events-none transition-all duration-100 ease-out"
            style={{
              left: `${mirroredLeftPct}%`,
              top: `${topPct}%`,
              width: `${widthPct}%`,
              height: `${heightPct}%`
            }}
          >
            {/* 4-Corner Optical Reticle */}
            <div
              className={`absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 rounded-tl-sm ${
                metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
              }`}
            />
            <div
              className={`absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 rounded-tr-sm ${
                metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
              }`}
            />
            <div
              className={`absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 rounded-bl-sm ${
                metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
              }`}
            />
            <div
              className={`absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 rounded-br-sm ${
                metrics.faceDetected ? 'border-cyan-400' : 'border-amber-400'
              }`}
            />

            {/* Forehead CHROM Sampling ROI */}
            {metrics.faceDetected && (
              <div className="absolute top-[15%] left-[30%] w-[40%] h-[25%] border border-dashed border-cyan-300/60 bg-cyan-400/10 rounded-sm">
                <span className="absolute -top-4 left-0 font-mono text-[9px] uppercase tracking-widest text-cyan-300 bg-slate-950/80 px-1 rounded">
                  ROI
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lighting / Framing Guidance (External, Never Covers Face) */}
      {needsBetterLighting && (
        <div className="px-3.5 py-2 bg-amber-500/10 border-t border-amber-500/25 text-amber-300 flex items-center space-x-2 text-[11px]">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span>Center your face in even front lighting for optimal pulse SNR.</span>
        </div>
      )}

      {/* External Telemetry Instrument Strip */}
      <div className="grid grid-cols-3 divide-x divide-cyan-500/10 border-t border-cyan-500/15 bg-slate-950/60">
        <div className="px-3 py-2.5">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Pulse
          </span>
          <div className="mt-0.5 flex items-baseline space-x-1">
            <HeartPulse className="w-3.5 h-3.5 text-cyan-400 self-center shrink-0" />
            <span className="font-mono text-base font-bold text-white">
              {hasValidHr ? metrics.heartRate : '--'}
            </span>
            <span className="font-mono text-[10px] text-slate-400">BPM</span>
          </div>
        </div>

        <div className="px-3 py-2.5">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Signal SNR
          </span>
          <div className="mt-0.5 flex items-baseline space-x-1">
            <span
              className={`font-mono text-base font-bold ${
                metrics.signalQuality >= 50 ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {metrics.signalQuality}%
            </span>
          </div>
        </div>

        <div className="px-3 py-2.5">
          <span className="block text-[10px] font-medium uppercase tracking-wider text-slate-400">
            Resp Rate
          </span>
          <div className="mt-0.5 flex items-baseline space-x-1">
            <span className="font-mono text-base font-bold text-slate-100">{metrics.respirationRate}</span>
            <span className="font-mono text-[10px] text-slate-400">/min</span>
          </div>
        </div>
      </div>
    </div>
  );
};
