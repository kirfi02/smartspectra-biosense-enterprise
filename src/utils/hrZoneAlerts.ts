export interface HrZoneConfig {
  enabled: boolean;
  minBpm: number;
  maxBpm: number;
  audioEnabled: boolean;
  visualEnabled: boolean;
  presetName: string;
}

export const HR_ZONE_PRESETS: Array<{ id: string; label: string; minBpm: number; maxBpm: number }> = [
  { id: 'resting', label: 'Resting Calm (50–75)', minBpm: 50, maxBpm: 75 },
  { id: 'focus', label: 'Deep Focus (58–88)', minBpm: 58, maxBpm: 88 },
  { id: 'recovery', label: 'Active Recovery (70–110)', minBpm: 70, maxBpm: 110 },
  { id: 'cardio', label: 'Cardio Zone (100–145)', minBpm: 100, maxBpm: 145 }
];

const STORAGE_KEY = 'smartspectra_hr_zone_config';

export const DEFAULT_HR_ZONE_CONFIG: HrZoneConfig = {
  enabled: true,
  minBpm: 55,
  maxBpm: 95,
  audioEnabled: true,
  visualEnabled: true,
  presetName: 'custom'
};

export function loadHrZoneConfig(): HrZoneConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_HR_ZONE_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      minBpm: Number.isFinite(Number(parsed.minBpm)) ? Math.max(40, Math.min(180, Number(parsed.minBpm))) : 55,
      maxBpm: Number.isFinite(Number(parsed.maxBpm)) ? Math.max(50, Math.min(200, Number(parsed.maxBpm))) : 95,
      audioEnabled: typeof parsed.audioEnabled === 'boolean' ? parsed.audioEnabled : true,
      visualEnabled: typeof parsed.visualEnabled === 'boolean' ? parsed.visualEnabled : true,
      presetName: typeof parsed.presetName === 'string' ? parsed.presetName : 'custom'
    };
  } catch {
    return DEFAULT_HR_ZONE_CONFIG;
  }
}

export function saveHrZoneConfig(config: HrZoneConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function unlockSharedAudio(): void {
  getSharedAudioContext();
}

export function playHeartbeatPulseTick(outOfZone = false): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    // Soft clinical optical-oximeter pulse tick (slightly higher pitch if outside target HR zone)
    const startFreq = outOfZone ? 740 : 580;
    const endFreq = outOfZone ? 520 : 390;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.048);

    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.072);
  } catch {
    // Ignore audio errors if autoplay policy prevents playback before gesture
  }
}

export function playHrZoneAlertTone(direction: 'high' | 'low'): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freqs = direction === 'high' ? [784, 988] : [440, 349];

    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.14;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
  } catch {
    // Ignore audio context errors when browser blocks autoplay before user gesture
  }
}
