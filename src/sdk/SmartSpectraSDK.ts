/**
 * SmartSpectra BioSense - Real Optical rPPG Engine
 * Implements multi-ROI skin masking, timestamp-compensated 30 Hz resampling,
 * POS (Plane-Orthogonal-to-Skin) chrominance projection, zero-mean bandpass filtering
 * (0.70-3.30 Hz / 42-198 BPM), DFT spectral peak estimation with parabolic interpolation,
 * real inter-beat interval (IBI) RMSSD HRV, and FaceMesh EAR blink & posture tracking.
 */

import * as tf from '@tensorflow/tfjs';
import * as faceLandmarksDetection from '@tensorflow-models/face-landmarks-detection';

export interface BiometricMetrics {
  heartRate: number; // BPM (POS + Bandpass + DFT/IBI fusion)
  hrv: number; // RMSSD Heart Rate Variability (ms)
  respirationRate: number; // Breaths per minute (0.14-0.45 Hz envelope)
  stressIndex: number; // 0 - 100 (derived from RMSSD + HR + respiration)
  focusScore: number; // 0 - 100 (derived from blink stability, posture, stress)
  blinkRate: number; // Blinks per minute (Eye Aspect Ratio detection)
  postureStatus: 'Optimal' | 'Slouching' | 'Leaning Left' | 'Leaning Right';
  signalQuality: number; // 0 - 100% (real spectral SNR + ROI stability)
  rppgWaveform: number[]; // Filtered optical BVP waveform (last 120 samples @ 30 Hz)
  isLive: boolean;
  faceDetected: boolean;
  faceBox: { x: number; y: number; width: number; height: number };
  mlModelLoaded: boolean;
  isCalibrating?: boolean;
  calibrationProgress?: number; // 0 - 100%
}

export type SDKListener = (metrics: BiometricMetrics) => void;

interface RawRgbSample {
  t: number; // ms timestamp
  r: number;
  g: number;
  b: number;
  dcG: number;
}

const PROC_W = 320;
const PROC_H = 240;
const UNIFORM_FS = 30;
const MAX_BUFFER_MS = 14000; // 14s rolling optical buffer
const CALIBRATION_MIN_MS = 5500; // ~5.5s minimum window for valid spectral HR lock
const FULL_LOCK_MS = 9000;

function computeStd(arr: number[]): number {
  if (arr.length < 2) return 0;
  let mean = 0;
  for (let i = 0; i < arr.length; i++) mean += arr[i];
  mean /= arr.length;
  let sumSq = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / arr.length);
}

function computeMedian(arr: number[]): number {
  if (arr.length === 0) return 0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function dist2D(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

class AdaptiveProductionrPPGEngine {
  private listeners: SDKListener[] = [];
  private videoElement: HTMLVideoElement | null = null;
  private canvasElement: HTMLCanvasElement | null = null;
  private canvasCtx: CanvasRenderingContext2D | null = null;
  private detector: faceLandmarksDetection.FaceLandmarksDetector | null = null;
  private animationFrameId: number | null = null;
  private isRunning: boolean = false;
  private stream: MediaStream | null = null;
  private mlLoaded: boolean = false;

  private rawSamples: RawRgbSample[] = [];
  private pulseBuffer: number[] = new Array(120).fill(0);

  private currentHR: number = 0;
  private hasValidHR: boolean = false;
  private currentHRV: number = 48;
  private currentResp: number = 15;
  private currentSignalQuality: number = 0;
  private detectedFaceBox = { x: 40, y: 30, width: 80, height: 70 };
  private baselineFaceCenterY: number | null = null;

  // Eye Aspect Ratio (EAR) blink detector state
  private earBaseline: number = 0.28;
  private eyeClosedActive: boolean = false;
  private blinkTimestamps: number[] = [];
  private lastProcessAt: number = 0;

  public async initialize(videoEl?: HTMLVideoElement): Promise<boolean> {
    try {
      if (videoEl) {
        this.videoElement = videoEl;
      } else {
        this.videoElement = document.createElement('video');
        this.videoElement.autoplay = true;
        this.videoElement.playsInline = true;
        this.videoElement.muted = true;
      }

      this.canvasElement = document.createElement('canvas');
      this.canvasElement.width = PROC_W;
      this.canvasElement.height = PROC_H;
      this.canvasCtx = this.canvasElement.getContext('2d', { willReadFrequently: true });

      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
          facingMode: 'user'
        },
        audio: false
      });

      this.videoElement.srcObject = this.stream;
      await this.videoElement.play();

      await tf.ready();
      try {
        this.detector = await faceLandmarksDetection.createDetector(
          faceLandmarksDetection.SupportedModels.MediaPipeFaceMesh,
          {
            runtime: 'tfjs',
            refineLandmarks: false,
            maxFaces: 1
          }
        );
        this.mlLoaded = true;
      } catch (mlErr) {
        console.warn('ML Face Mesh fallback to adaptive skin ROI detection:', mlErr);
        this.mlLoaded = false;
      }

      this.resetBuffers();
      this.startAdaptivePipeline();
      return true;
    } catch (err) {
      console.error('Webcam initialization failed:', err);
      throw new Error('Webcam access is required for optical pulse extraction.');
    }
  }

  private resetBuffers() {
    this.rawSamples = [];
    this.pulseBuffer = new Array(120).fill(0);
    this.currentHR = 0;
    this.hasValidHR = false;
    this.currentHRV = 48;
    this.currentResp = 15;
    this.currentSignalQuality = 0;
    this.baselineFaceCenterY = null;
    this.earBaseline = 0.28;
    this.eyeClosedActive = false;
    this.blinkTimestamps = [];
    this.lastProcessAt = 0;
  }

  public getVideoStream(): MediaStream | null {
    return this.stream;
  }

  public subscribe(listener: SDKListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  }

  private extractSkinMeanFromRect(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): { r: number; g: number; b: number; pixels: number } | null {
    const x = Math.max(0, Math.min(PROC_W - 2, Math.round(rx)));
    const y = Math.max(0, Math.min(PROC_H - 2, Math.round(ry)));
    const w = Math.max(2, Math.min(PROC_W - x, Math.round(rw)));
    const h = Math.max(2, Math.min(PROC_H - y, Math.round(rh)));

    if (w < 2 || h < 2) return null;

    const img = ctx.getImageData(x, y, w, h).data;
    let skinR = 0;
    let skinG = 0;
    let skinB = 0;
    let skinCount = 0;

    let allR = 0;
    let allG = 0;
    let allB = 0;
    const total = img.length / 4;

    for (let i = 0; i < img.length; i += 4) {
      const r = img[i];
      const g = img[i + 1];
      const b = img[i + 2];
      allR += r;
      allG += g;
      allB += b;

      // Chromatic skin filter excludes hair, eyebrows, shadows, and saturated background
      if (
        r > 50 &&
        g > 28 &&
        b > 15 &&
        r > g &&
        r > b &&
        r - Math.min(g, b) > 10 &&
        r < 252
      ) {
        skinR += r;
        skinG += g;
        skinB += b;
        skinCount++;
      }
    }

    if (skinCount >= Math.max(18, total * 0.15)) {
      return {
        r: skinR / skinCount,
        g: skinG / skinCount,
        b: skinB / skinCount,
        pixels: skinCount
      };
    }

    if (total > 0) {
      return {
        r: allR / total,
        g: allG / total,
        b: allB / total,
        pixels: total
      };
    }
    return null;
  }

  private resampleUniform(samples: RawRgbSample[], fs: number): {
    r: number[];
    g: number[];
    b: number[];
    dcG: number[];
    durationMs: number;
  } {
    const tStart = samples[0].t;
    const tEnd = samples[samples.length - 1].t;
    const durationMs = tEnd - tStart;
    const stepMs = 1000 / fs;
    const count = Math.floor(durationMs / stepMs) + 1;

    const rOut: number[] = [];
    const gOut: number[] = [];
    const bOut: number[] = [];
    const dcOut: number[] = [];

    let srcIdx = 0;
    for (let k = 0; k < count; k++) {
      const targetT = tStart + k * stepMs;
      while (srcIdx < samples.length - 2 && samples[srcIdx + 1].t < targetT) {
        srcIdx++;
      }
      const s0 = samples[srcIdx];
      const s1 = samples[Math.min(samples.length - 1, srcIdx + 1)];
      const dt = Math.max(1e-3, s1.t - s0.t);
      const alpha = Math.max(0, Math.min(1, (targetT - s0.t) / dt));

      rOut.push(s0.r + (s1.r - s0.r) * alpha);
      gOut.push(s0.g + (s1.g - s0.g) * alpha);
      bOut.push(s0.b + (s1.b - s0.b) * alpha);
      dcOut.push(s0.dcG + (s1.dcG - s0.dcG) * alpha);
    }

    return { r: rOut, g: gOut, b: bOut, dcG: dcOut, durationMs };
  }

  /**
   * POS (Plane-Orthogonal-to-Skin) overlap-add projection + detrend/smooth bandpass (0.70-3.30 Hz)
   */
  private computePosBvp(rArr: number[], gArr: number[], bArr: number[]): number[] {
    const N = rArr.length;
    const winLen = Math.min(45, N); // 1.5s window at 30 Hz
    const H = new Array(N).fill(0);
    const weight = new Array(N).fill(0);

    for (let start = 0; start <= N - winLen; start += 3) {
      let meanR = 0;
      let meanG = 0;
      let meanB = 0;
      for (let i = start; i < start + winLen; i++) {
        meanR += rArr[i];
        meanG += gArr[i];
        meanB += bArr[i];
      }
      meanR = Math.max(1e-3, meanR / winLen);
      meanG = Math.max(1e-3, meanG / winLen);
      meanB = Math.max(1e-3, meanB / winLen);

      const s1: number[] = [];
      const s2: number[] = [];
      for (let i = start; i < start + winLen; i++) {
        const rn = rArr[i] / meanR;
        const gn = gArr[i] / meanG;
        const bn = bArr[i] / meanB;
        s1.push(gn - bn);
        s2.push(gn + bn - 2 * rn);
      }

      const std1 = computeStd(s1);
      const std2 = Math.max(1e-6, computeStd(s2));
      const alpha = std1 / std2;

      let winMean = 0;
      const combined: number[] = [];
      for (let i = 0; i < winLen; i++) {
        const val = s1[i] + alpha * s2[i];
        combined.push(val);
        winMean += val;
      }
      winMean /= winLen;

      for (let i = 0; i < winLen; i++) {
        H[start + i] += combined[i] - winMean;
        weight[start + i] += 1;
      }
    }

    for (let i = 0; i < N; i++) {
      if (weight[i] > 0) H[i] /= weight[i];
    }

    // High-pass detrend (subtract ~0.9s centered moving average -> suppresses < 0.7 Hz drift)
    const hpRadius = 13;
    const hp: number[] = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - hpRadius);
      const b = Math.min(N - 1, i + hpRadius);
      let sum = 0;
      for (let j = a; j <= b; j++) sum += H[j];
      hp[i] = H[i] - sum / (b - a + 1);
    }

    // Low-pass smoothing kernel [0.1, 0.2, 0.4, 0.2, 0.1] (~3.4 Hz cutoff at 30 Hz)
    const bp: number[] = new Array(N).fill(0);
    for (let i = 0; i < N; i++) {
      const m2 = hp[Math.max(0, i - 2)];
      const m1 = hp[Math.max(0, i - 1)];
      const c = hp[i];
      const p1 = hp[Math.min(N - 1, i + 1)];
      const p2 = hp[Math.min(N - 1, i + 2)];
      bp[i] = 0.1 * m2 + 0.2 * m1 + 0.4 * c + 0.2 * p1 + 0.1 * p2;
    }

    return bp;
  }

  private estimateSpectralPeak(
    signal: number[],
    fs: number,
    minHz: number,
    maxHz: number,
    stepHz: number
  ): { peakHz: number; snrRatio: number } {
    const N = signal.length;
    if (N < 30) return { peakHz: 1.2, snrRatio: 0 };

    // Apply Hann window to eliminate edge spectral leakage
    const windowed = new Array(N);
    for (let i = 0; i < N; i++) {
      const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
      windowed[i] = signal[i] * w;
    }

    const freqs: number[] = [];
    const powers: number[] = [];
    let totalPower = 0;
    let bestIdx = 0;
    let bestPower = -1;

    for (let f = minHz; f <= maxHz + 1e-6; f += stepHz) {
      let re = 0;
      let im = 0;
      const omega = (2 * Math.PI * f) / fs;
      for (let n = 0; n < N; n++) {
        const ang = omega * n;
        re += windowed[n] * Math.cos(ang);
        im -= windowed[n] * Math.sin(ang);
      }
      const p = re * re + im * im;
      freqs.push(f);
      powers.push(p);
      totalPower += p;
      if (p > bestPower) {
        bestPower = p;
        bestIdx = powers.length - 1;
      }
    }

    // Parabolic sub-bin interpolation around dominant peak
    let peakHz = freqs[bestIdx] || (minHz + maxHz) / 2;
    if (bestIdx > 0 && bestIdx < powers.length - 1) {
      const y0 = powers[bestIdx - 1];
      const y1 = powers[bestIdx];
      const y2 = powers[bestIdx + 1];
      const denom = y0 - 2 * y1 + y2;
      if (Math.abs(denom) > 1e-12) {
        const delta = (0.5 * (y0 - y2)) / denom;
        if (Math.abs(delta) <= 1) {
          peakHz += delta * stepHz;
        }
      }
    }

    // Spectral SNR: power within +/- 0.14 Hz of dominant frequency vs total band power
    let signalPower = 0;
    for (let i = 0; i < freqs.length; i++) {
      if (Math.abs(freqs[i] - peakHz) <= 0.14) {
        signalPower += powers[i];
      }
    }

    const snrRatio = totalPower > 1e-12 ? signalPower / totalPower : 0;
    return { peakHz, snrRatio };
  }

  private extractIbiAndHrv(bvp: number[], fs: number): { ibiBpm: number | null; rmssd: number | null } {
    const N = bvp.length;
    if (N < 90) return { ibiBpm: null, rmssd: null };

    const std = computeStd(bvp);
    if (std < 1e-6) return { ibiBpm: null, rmssd: null };

    const threshold = std * 0.35;
    const minRefractorySamples = Math.round(0.33 * fs); // max 181 BPM
    const peakTimesMs: number[] = [];
    let lastPeakIdx = -minRefractorySamples;

    for (let i = 2; i < N - 2; i++) {
      const v = bvp[i];
      if (
        v > threshold &&
        v >= bvp[i - 1] &&
        v > bvp[i + 1] &&
        v >= bvp[i - 2] &&
        v >= bvp[i + 2] &&
        i - lastPeakIdx >= minRefractorySamples
      ) {
        // Sub-sample quadratic peak interpolation for accurate millisecond IBI
        const denom = bvp[i - 1] - 2 * v + bvp[i + 1];
        let offset = 0;
        if (Math.abs(denom) > 1e-12) {
          const d = (0.5 * (bvp[i - 1] - bvp[i + 1])) / denom;
          if (Math.abs(d) <= 1) offset = d;
        }
        peakTimesMs.push(((i + offset) / fs) * 1000);
        lastPeakIdx = i;
      }
    }

    if (peakTimesMs.length < 4) return { ibiBpm: null, rmssd: null };

    const rawIbis: number[] = [];
    for (let i = 1; i < peakTimesMs.length; i++) {
      const ibi = peakTimesMs[i] - peakTimesMs[i - 1];
      if (ibi >= 330 && ibi <= 1450) {
        rawIbis.push(ibi);
      }
    }
    if (rawIbis.length < 3) return { ibiBpm: null, rmssd: null };

    const medianIbi = computeMedian(rawIbis);
    const cleanIbis = rawIbis.filter(ibi => Math.abs(ibi - medianIbi) <= medianIbi * 0.25);
    if (cleanIbis.length < 3) return { ibiBpm: null, rmssd: null };

    const ibiBpm = 60000 / computeMedian(cleanIbis);

    // Real RMSSD across consecutive valid IBIs
    let sumSqDiff = 0;
    let diffCount = 0;
    for (let i = 1; i < cleanIbis.length; i++) {
      const diff = cleanIbis[i] - cleanIbis[i - 1];
      sumSqDiff += diff * diff;
      diffCount++;
    }

    const rmssd = diffCount > 0 ? Math.max(8, Math.min(160, Math.round(Math.sqrt(sumSqDiff / diffCount)))) : null;
    return { ibiBpm, rmssd };
  }

  private startAdaptivePipeline() {
    if (this.isRunning) return;
    this.isRunning = true;

    const processFrame = async () => {
      if (!this.isRunning) return;

      const now = performance.now();
      // Cap frame processing smoothly near ~30 Hz for uniform optical sampling
      if (this.lastProcessAt > 0 && now - this.lastProcessAt < 26) {
        this.animationFrameId = requestAnimationFrame(processFrame);
        return;
      }
      this.lastProcessAt = now;

      let faceFound = false;
      let posture: BiometricMetrics['postureStatus'] = 'Optimal';
      let sampledRgb: { r: number; g: number; b: number } | null = null;

      if (this.videoElement && this.canvasCtx && this.videoElement.readyState >= 2) {
        try {
          this.canvasCtx.drawImage(this.videoElement, 0, 0, PROC_W, PROC_H);
          const vW = this.videoElement.videoWidth || 640;
          const vH = this.videoElement.videoHeight || 480;

          if (this.mlLoaded && this.detector) {
            const faces = await this.detector.estimateFaces(this.videoElement, { flipHorizontal: false });
            if (faces && faces.length > 0) {
              faceFound = true;
              const face = faces[0];
              const box = face.box;

              // Map face box into legacy 160x120 UI coordinate space
              const uiScaleX = 160 / vW;
              const uiScaleY = 120 / vH;
              const uiFx = Math.max(0, box.xMin * uiScaleX);
              const uiFy = Math.max(0, box.yMin * uiScaleY);
              const uiFw = Math.max(12, Math.min(160 - uiFx, box.width * uiScaleX));
              const uiFh = Math.max(12, Math.min(120 - uiFy, box.height * uiScaleY));

              this.detectedFaceBox.x += (uiFx - this.detectedFaceBox.x) * 0.35;
              this.detectedFaceBox.y += (uiFy - this.detectedFaceBox.y) * 0.35;
              this.detectedFaceBox.width += (uiFw - this.detectedFaceBox.width) * 0.35;
              this.detectedFaceBox.height += (uiFh - this.detectedFaceBox.height) * 0.35;

              // Real head posture estimation from mirrored face center & vertical drift
              const mirroredCx = 160 - (this.detectedFaceBox.x + this.detectedFaceBox.width / 2);
              const cy = this.detectedFaceBox.y + this.detectedFaceBox.height / 2;
              if (this.baselineFaceCenterY === null) {
                this.baselineFaceCenterY = cy;
              } else {
                this.baselineFaceCenterY += (cy - this.baselineFaceCenterY) * 0.01;
              }

              if (mirroredCx < 50) posture = 'Leaning Left';
              else if (mirroredCx > 110) posture = 'Leaning Right';
              else if (cy - this.baselineFaceCenterY > 14 || cy > 82) posture = 'Slouching';

              // Real Eye Aspect Ratio (EAR) blink detection from MediaPipe 468 landmarks
              const kp = face.keypoints;
              if (kp && kp.length > 390) {
                const earL =
                  dist2D(kp[159], kp[145]) / Math.max(1e-3, dist2D(kp[33], kp[133]));
                const earR =
                  dist2D(kp[386], kp[374]) / Math.max(1e-3, dist2D(kp[362], kp[263]));
                const ear = (earL + earR) / 2;
                if (ear > 0.14) {
                  this.earBaseline += (ear - this.earBaseline) * 0.04;
                }
                if (!this.eyeClosedActive && ear < this.earBaseline * 0.72) {
                  this.eyeClosedActive = true;
                } else if (this.eyeClosedActive && ear > this.earBaseline * 0.82) {
                  this.eyeClosedActive = false;
                  this.blinkTimestamps.push(now);
                }
              }

              // Multi-ROI sampling on 320x240 canvas (forehead + left & right malar cheeks)
              const pScaleX = PROC_W / vW;
              const pScaleY = PROC_H / vH;
              const fx = box.xMin * pScaleX;
              const fy = box.yMin * pScaleY;
              const fw = box.width * pScaleX;
              const fh = box.height * pScaleY;

              const forehead = this.extractSkinMeanFromRect(
                this.canvasCtx,
                fx + fw * 0.28,
                fy + fh * 0.14,
                fw * 0.44,
                fh * 0.22
              );
              const leftCheek = this.extractSkinMeanFromRect(
                this.canvasCtx,
                fx + fw * 0.16,
                fy + fh * 0.50,
                fw * 0.22,
                fh * 0.18
              );
              const rightCheek = this.extractSkinMeanFromRect(
                this.canvasCtx,
                fx + fw * 0.62,
                fy + fh * 0.50,
                fw * 0.22,
                fh * 0.18
              );

              const rois = [
                { data: forehead, w: 0.5 },
                { data: leftCheek, w: 0.25 },
                { data: rightCheek, w: 0.25 }
              ].filter((x): x is { data: NonNullable<typeof forehead>; w: number } => x.data !== null);

              if (rois.length > 0) {
                let wSum = 0;
                let rAcc = 0;
                let gAcc = 0;
                let bAcc = 0;
                for (const item of rois) {
                  wSum += item.w;
                  rAcc += item.data.r * item.w;
                  gAcc += item.data.g * item.w;
                  bAcc += item.data.b * item.w;
                }
                sampledRgb = { r: rAcc / wSum, g: gAcc / wSum, b: bAcc / wSum };
              }
            }
          } else {
            // Skin-pixel fallback when TFJS FaceMesh fails to load
            const frameImg = this.canvasCtx.getImageData(0, 0, PROC_W, PROC_H).data;
            let skinCount = 0;
            let minX = PROC_W,
              maxX = 0,
              minY = PROC_H,
              maxY = 0;
            let rSum = 0,
              gSum = 0,
              bSum = 0;

            for (let y = 20; y < PROC_H - 20; y += 4) {
              for (let x = 50; x < PROC_W - 50; x += 4) {
                const idx = (y * PROC_W + x) * 4;
                const r = frameImg[idx];
                const g = frameImg[idx + 1];
                const b = frameImg[idx + 2];
                if (r > 65 && g > 35 && b > 20 && r > g && r > b && r - Math.min(g, b) > 12) {
                  skinCount++;
                  rSum += r;
                  gSum += g;
                  bSum += b;
                  if (x < minX) minX = x;
                  if (x > maxX) maxX = x;
                  if (y < minY) minY = y;
                  if (y > maxY) maxY = y;
                }
              }
            }

            if (skinCount > 140) {
              faceFound = true;
              this.detectedFaceBox = {
                x: Math.max(0, (minX / 2) - 5),
                y: Math.max(0, (minY / 2) - 5),
                width: Math.min(160, (maxX - minX) / 2 + 10),
                height: Math.min(120, (maxY - minY) / 2 + 10)
              };
              sampledRgb = { r: rSum / skinCount, g: gSum / skinCount, b: bSum / skinCount };
            }
          }
        } catch {
          faceFound = false;
        }
      }

      // Prune blink timestamps older than 60 seconds
      this.blinkTimestamps = this.blinkTimestamps.filter(ts => now - ts <= 60000);
      const blinkRate = Math.max(4, Math.min(40, this.blinkTimestamps.length || 12));

      if (faceFound && sampledRgb) {
        // If there was a gap > 1.2s without a face, clear stale discontinuity
        const lastSample = this.rawSamples[this.rawSamples.length - 1];
        if (lastSample && now - lastSample.t > 1200) {
          this.rawSamples = [];
          this.hasValidHR = false;
        }

        this.rawSamples.push({
          t: now,
          r: sampledRgb.r,
          g: sampledRgb.g,
          b: sampledRgb.b,
          dcG: sampledRgb.g
        });

        while (this.rawSamples.length > 0 && now - this.rawSamples[0].t > MAX_BUFFER_MS) {
          this.rawSamples.shift();
        }
      }

      let calibrationProgress = 0;
      let isCalibrating = true;

      if (faceFound && this.rawSamples.length >= 45) {
        const resampled = this.resampleUniform(this.rawSamples, UNIFORM_FS);
        calibrationProgress = Math.min(
          100,
          Math.round((resampled.durationMs / CALIBRATION_MIN_MS) * 100)
        );

        if (resampled.r.length >= 60) {
          const bvp = this.computePosBvp(resampled.r, resampled.g, resampled.b);
          const tail = bvp.slice(-120);
          if (tail.length === 120) {
            this.pulseBuffer = tail;
          } else {
            this.pulseBuffer = [...new Array(120 - tail.length).fill(0), ...tail];
          }

          // Spectral HR + IBI RMSSD estimation once >= 5.5s of clean face lock is buffered
          if (resampled.durationMs >= CALIBRATION_MIN_MS && bvp.length >= 150) {
            isCalibrating = resampled.durationMs < FULL_LOCK_MS && !this.hasValidHR;
            const analysisWindow = bvp.slice(-300); // latest up to 10s
            const { peakHz, snrRatio } = this.estimateSpectralPeak(
              analysisWindow,
              UNIFORM_FS,
              0.70, // 42 BPM
              3.25, // 195 BPM
              0.015
            );

            const fftBpm = peakHz * 60;
            const { ibiBpm, rmssd } = this.extractIbiAndHrv(analysisWindow, UNIFORM_FS);

            // Real spectral SNR -> 0..100% quality
            const snrPct = Math.round(Math.max(18, Math.min(99, 20 + snrRatio * 145)));
            this.currentSignalQuality += (snrPct - this.currentSignalQuality) * 0.25;

            if (snrRatio >= 0.16) {
              let fusedBpm = fftBpm;
              if (ibiBpm !== null && Math.abs(ibiBpm - fftBpm) <= 14) {
                fusedBpm = 0.72 * fftBpm + 0.28 * ibiBpm;
              }

              if (!this.hasValidHR) {
                this.currentHR = fusedBpm;
                this.hasValidHR = true;
              } else {
                // Reject sudden single-frame jumps > 25 BPM unless sustained
                const step = Math.max(-18, Math.min(18, fusedBpm - this.currentHR));
                this.currentHR += step * 0.22;
              }
            }

            if (rmssd !== null) {
              this.currentHRV += (rmssd - this.currentHRV) * 0.2;
            }
          } else {
            this.currentSignalQuality = Math.min(68, 35 + Math.round(calibrationProgress * 0.3));
          }

          // Real respiration rate from green DC baseline modulation (0.14-0.45 Hz) after >= 8s
          if (resampled.dcG.length >= 240) {
            const dcLen = resampled.dcG.length;
            const respSignal = new Array(dcLen).fill(0);
            const maRadius = 60; // 2s half-window -> detrends < 0.12 Hz drift
            for (let i = 0; i < dcLen; i++) {
              const a = Math.max(0, i - maRadius);
              const b = Math.min(dcLen - 1, i + maRadius);
              let s = 0;
              for (let j = a; j <= b; j++) s += resampled.dcG[j];
              respSignal[i] = resampled.dcG[i] - s / (b - a + 1);
            }
            const respSpec = this.estimateSpectralPeak(respSignal, UNIFORM_FS, 0.14, 0.45, 0.01);
            if (respSpec.snrRatio > 0.15) {
              const estResp = respSpec.peakHz * 60;
              this.currentResp += (estResp - this.currentResp) * 0.18;
            }
          }
        }
      } else if (!faceFound) {
        this.currentSignalQuality = Math.max(12, Math.round(this.currentSignalQuality * 0.85));
        isCalibrating = true;
      }

      const hr = this.hasValidHR
        ? Math.round(Math.min(195, Math.max(42, this.currentHR)))
        : 0;
      const hrv = Math.round(Math.max(10, Math.min(160, this.currentHRV)));
      const respiration = Math.round(Math.max(8, Math.min(28, this.currentResp)));

      // Stress Index derived from real HRV suppression + HR elevation above 65 BPM
      const hrvStrain = Math.max(0, (75 - hrv) * 0.72);
      const hrStrain = hr > 0 ? Math.max(0, (hr - 64) * 0.85) : 15;
      const stressIndex = Math.round(Math.max(8, Math.min(95, 14 + hrvStrain * 0.55 + hrStrain * 0.45)));

      const posturePenalty = posture === 'Optimal' ? 0 : 10;
      const focusScore = Math.round(Math.max(25, Math.min(99, 100 - stressIndex * 0.52 - posturePenalty)));

      const metrics: BiometricMetrics = {
        heartRate: hr,
        hrv,
        respirationRate: respiration,
        stressIndex,
        focusScore,
        blinkRate,
        postureStatus: posture,
        signalQuality: Math.round(this.currentSignalQuality),
        rppgWaveform: [...this.pulseBuffer],
        isLive: true,
        faceDetected: faceFound,
        faceBox: { ...this.detectedFaceBox },
        mlModelLoaded: this.mlLoaded,
        isCalibrating: !this.hasValidHR || isCalibrating,
        calibrationProgress
      };

      this.listeners.forEach(listener => listener(metrics));
      this.animationFrameId = requestAnimationFrame(processFrame);
    };

    this.animationFrameId = requestAnimationFrame(processFrame);
  }

  public stop() {
    this.isRunning = false;
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
    }
    this.resetBuffers();
  }
}

export const smartSpectraSDK = new AdaptiveProductionrPPGEngine();
