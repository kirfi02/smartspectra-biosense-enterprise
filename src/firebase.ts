import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  getFirestore,
  collection,
  addDoc,
  getDocs,
  getDoc,
  setDoc,
  query,
  orderBy,
  limit,
  where,
  doc,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export const PRIMARY_ADMIN_EMAIL = 'ukashamusakirfi@gmail.com';

export function isVerifiedAdminUser(user: User | null): boolean {
  if (!user || !user.emailVerified || !user.email) return false;
  return user.email.toLowerCase() === PRIMARY_ADMIN_EMAIL;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write'
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map(provider => ({
          providerId: provider.providerId,
          email: provider.email
        })) || []
    },
    operationType,
    path
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface BiometricSessionRecord {
  id?: string;
  userId: string;
  heartRate: number;
  hrv?: number;
  stressIndex: number;
  respirationRate: number;
  focusScore: number;
  blinkRate?: number;
  signalQuality?: number;
  postureStatus?: string;
  mode: string;
  rppgWaveform?: number[];
  sampleRateHz?: number;
  timestamp: string;
}

export interface UserSettingsRecord {
  userId: string;
  email?: string;
  displayName?: string;
  hrZoneEnabled: boolean;
  hrMinBpm: number;
  hrMaxBpm: number;
  hrAudioEnabled: boolean;
  hrVisualEnabled: boolean;
  hrPresetName: string;
  stressThreshold?: number;
  retentionDays?: number;
  webhookUrl?: string;
  updatedAt: string;
}

export interface GovernanceConfigRecord {
  defaultMinBpm: number;
  defaultMaxBpm: number;
  defaultStressThreshold: number;
  defaultRetentionDays: number;
  clinicalNotice: string;
  updatedBy: string;
  updatedAt: string;
}

export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    console.error('Google Sign-In Error:', error);
    throw error;
  }
}

export async function logoutUser() {
  try {
    await signOut(auth);
  } catch (error) {
    console.error('Sign-Out Error:', error);
  }
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    } else {
      console.warn('Firestore connection test warning:', error);
    }
    return false;
  }
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export async function saveBiometricSession(metrics: {
  userId: string;
  heartRate: number;
  hrv?: number;
  stressIndex: number;
  respirationRate: number;
  focusScore: number;
  blinkRate?: number;
  signalQuality?: number;
  postureStatus?: string;
  mode: string;
  rppgWaveform?: number[];
  sampleRateHz?: number;
}): Promise<BiometricSessionRecord> {
  const path = 'biometricSessions';
  const payload: Omit<BiometricSessionRecord, 'id'> = {
    userId: metrics.userId.slice(0, 128),
    heartRate: clamp(Math.round(metrics.heartRate), 30, 240),
    hrv: clamp(Math.round(metrics.hrv ?? 48), 0, 300),
    stressIndex: clamp(Math.round(metrics.stressIndex), 0, 100),
    respirationRate: clamp(Math.round(metrics.respirationRate), 4, 60),
    focusScore: clamp(Math.round(metrics.focusScore), 0, 100),
    blinkRate: clamp(Math.round(metrics.blinkRate ?? 14), 0, 100),
    signalQuality: clamp(Math.round(metrics.signalQuality ?? 0), 0, 100),
    postureStatus: (metrics.postureStatus || 'Optimal').slice(0, 32),
    mode: (metrics.mode || 'dashboard').slice(0, 64),
    rppgWaveform: (metrics.rppgWaveform || [])
      .slice(-120)
      .map(v => Number((Number.isFinite(v) ? v : 0).toFixed(5))),
    sampleRateHz: clamp(Math.round(metrics.sampleRateHz ?? 30), 1, 120),
    timestamp: new Date().toISOString()
  };

  try {
    const docRef = await addDoc(collection(db, path), payload);
    return { id: docRef.id, ...payload };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchBiometricSessions(userId: string): Promise<BiometricSessionRecord[]> {
  const path = 'biometricSessions';
  try {
    const q = query(collection(db, path), where('userId', '==', userId), limit(200));
    const snapshot = await getDocs(q);
    const items = snapshot.docs.map(d => ({
      id: d.id,
      ...(d.data() as Omit<BiometricSessionRecord, 'id'>)
    }));
    // Sort newest first client-side to avoid requiring a Firestore composite index
    return items.sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadUserSettings(userId: string): Promise<UserSettingsRecord | null> {
  const path = `users/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) return null;
    return snap.data() as UserSettingsRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettings(
  userId: string,
  settings: Omit<UserSettingsRecord, 'userId' | 'updatedAt'>
): Promise<UserSettingsRecord> {
  const path = `users/${userId}`;
  const minBpm = clamp(Math.round(settings.hrMinBpm), 40, 180);
  const maxBpm = clamp(Math.round(settings.hrMaxBpm), minBpm + 5, 200);
  const payload: UserSettingsRecord = {
    userId: userId.slice(0, 128),
    email: (settings.email || '').slice(0, 128),
    displayName: (settings.displayName || '').slice(0, 128),
    hrZoneEnabled: Boolean(settings.hrZoneEnabled),
    hrMinBpm: minBpm,
    hrMaxBpm: maxBpm,
    hrAudioEnabled: Boolean(settings.hrAudioEnabled),
    hrVisualEnabled: Boolean(settings.hrVisualEnabled),
    hrPresetName: (settings.hrPresetName || 'custom').slice(0, 32),
    stressThreshold: clamp(Math.round(settings.stressThreshold ?? 75), 40, 99),
    retentionDays: clamp(Math.round(settings.retentionDays ?? 90), 7, 3650),
    webhookUrl: (settings.webhookUrl || '').slice(0, 256),
    updatedAt: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, 'users', userId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function checkAdminDocAccess(userId: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', userId));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function loadGovernanceConfig(): Promise<GovernanceConfigRecord | null> {
  const path = 'appConfig/governance';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'governance'));
    if (!snap.exists()) return null;
    return snap.data() as GovernanceConfigRecord;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveGovernanceConfig(
  config: Omit<GovernanceConfigRecord, 'updatedAt'>
): Promise<GovernanceConfigRecord> {
  const path = 'appConfig/governance';
  const defaultMinBpm = clamp(Math.round(config.defaultMinBpm), 40, 180);
  const defaultMaxBpm = clamp(Math.round(config.defaultMaxBpm), defaultMinBpm + 5, 200);
  const payload: GovernanceConfigRecord = {
    defaultMinBpm,
    defaultMaxBpm,
    defaultStressThreshold: clamp(Math.round(config.defaultStressThreshold), 40, 99),
    defaultRetentionDays: clamp(Math.round(config.defaultRetentionDays), 7, 3650),
    clinicalNotice: (
      config.clinicalNotice ||
      'Optical webcam rPPG estimates wellness trends only and is not a diagnostic medical device.'
    ).slice(0, 300),
    updatedBy: (config.updatedBy || PRIMARY_ADMIN_EMAIL).slice(0, 128),
    updatedAt: new Date().toISOString()
  };

  try {
    await setDoc(doc(db, 'appConfig', 'governance'), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitGameScore(scoreData: {
  userId: string;
  userName: string;
  score: number;
  level: number;
  crystals: number;
}) {
  const path = 'gameScores';
  try {
    await addDoc(collection(db, path), {
      userId: scoreData.userId.slice(0, 128),
      userName: (scoreData.userName || 'Bio-Pilot').slice(0, 64),
      score: clamp(Math.round(scoreData.score), 0, 1000000),
      level: clamp(Math.round(scoreData.level), 1, 100),
      crystals: clamp(Math.round(scoreData.crystals), 0, 10000),
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchLeaderboard() {
  const path = 'gameScores';
  try {
    const q = query(collection(db, path), orderBy('score', 'desc'), limit(10));
    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch (error) {
    console.error('Failed to fetch leaderboard:', error);
    return [];
  }
}
