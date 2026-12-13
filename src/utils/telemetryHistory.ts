import { BiometricSessionRecord } from '../firebase';

export interface TelemetryTrendPoint {
  id: string;
  timestampMs: number;
  timestampIso: string;
  heartRate: number;
  hrv: number;
  stressIndex: number;
  signalQuality: number;
  source: 'cloud' | 'live';
  mode: string;
}

const STORAGE_KEY_PREFIX = 'smartspectra_telemetry_24h_';
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const MAX_LOCAL_POINTS = 360;

function getStorageKey(userId?: string | null): string {
  return `${STORAGE_KEY_PREFIX}${userId || 'guest'}`;
}

export function loadLocalTelemetry24h(userId?: string | null): TelemetryTrendPoint[] {
  if (!userId) return [];
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - TWENTY_FOUR_HOURS_MS;
    return parsed
      .filter(
        (item): item is TelemetryTrendPoint =>
          Boolean(item) &&
          typeof item.timestampMs === 'number' &&
          Number.isFinite(item.timestampMs) &&
          item.timestampMs >= cutoff &&
          typeof item.heartRate === 'number' &&
          item.heartRate >= 30 &&
          typeof item.hrv === 'number'
      )
      .sort((a, b) => a.timestampMs - b.timestampMs);
  } catch {
    return [];
  }
}

export function appendLocalTelemetryPoint(input: {
  userId?: string | null;
  heartRate: number;
  hrv: number;
  stressIndex: number;
  signalQuality: number;
  mode: string;
  minSpacingMs?: number;
}): TelemetryTrendPoint[] {
  if (!input.userId || input.heartRate < 30) {
    return loadLocalTelemetry24h(input.userId);
  }
  const now = Date.now();
  const existing = loadLocalTelemetry24h(input.userId);
  const minSpacing = input.minSpacingMs ?? 8000;
  const last = existing[existing.length - 1];

  if (last && now - last.timestampMs < minSpacing) {
    return existing;
  }

  const nextPoint: TelemetryTrendPoint = {
    id: `live_${now}`,
    timestampMs: now,
    timestampIso: new Date(now).toISOString(),
    heartRate: Math.round(input.heartRate),
    hrv: Math.round(input.hrv),
    stressIndex: Math.round(input.stressIndex),
    signalQuality: Math.round(input.signalQuality),
    source: 'live',
    mode: input.mode || 'dashboard'
  };

  const cutoff = now - TWENTY_FOUR_HOURS_MS;
  const updated = [...existing.filter(p => p.timestampMs >= cutoff), nextPoint].slice(-MAX_LOCAL_POINTS);

  try {
    localStorage.setItem(getStorageKey(input.userId), JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors cleanly
  }

  return updated;
}

export function mergeTelemetry24h(
  cloudSessions: BiometricSessionRecord[],
  localPoints: TelemetryTrendPoint[]
): TelemetryTrendPoint[] {
  const now = Date.now();
  const cutoff = now - TWENTY_FOUR_HOURS_MS;

  const cloudPoints: TelemetryTrendPoint[] = [];
  for (const s of cloudSessions) {
    const ts = s.timestamp ? new Date(s.timestamp).getTime() : NaN;
    const hr = Math.round(Number(s.heartRate) || 0);
    if (!Number.isFinite(ts) || ts < cutoff || ts > now + 60000 || hr < 30) continue;
    cloudPoints.push({
      id: s.id || `cloud_${ts}`,
      timestampMs: ts,
      timestampIso: s.timestamp,
      heartRate: hr,
      hrv: Math.round(Number(s.hrv ?? 48)),
      stressIndex: Math.round(Number(s.stressIndex) || 0),
      signalQuality: Math.round(Number(s.signalQuality ?? 0)),
      source: 'cloud',
      mode: s.mode || 'session'
    });
  }

  const validLocal = localPoints.filter(
    p => p.timestampMs >= cutoff && p.timestampMs <= now + 60000 && p.heartRate >= 30
  );

  // Deduplicate live points that overlap with a persisted cloud reading within 15s
  const merged: TelemetryTrendPoint[] = [...cloudPoints];
  for (const lp of validLocal) {
    const hasNearbyCloud = cloudPoints.some(cp => Math.abs(cp.timestampMs - lp.timestampMs) <= 15000);
    if (!hasNearbyCloud) {
      merged.push(lp);
    }
  }

  return merged.sort((a, b) => a.timestampMs - b.timestampMs);
}
