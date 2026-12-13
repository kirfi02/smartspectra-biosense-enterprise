/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AlertTriangle, Volume2, VolumeX, BellOff, Sliders, Loader2 } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { WebcamStudio } from './components/WebcamStudio';
import { BioGame } from './components/BioGame';
import { WellbeingView } from './components/WellbeingView';
import { FocusView } from './components/FocusView';
import { SDKInspector } from './components/SDKInspector';
import { EnterpriseReports } from './components/EnterpriseReports';
import { AdminConsole } from './components/AdminConsole';
import { OnboardingTour } from './components/OnboardingTour';
import { AuthGate } from './components/AuthGate';
import { smartSpectraSDK, BiometricMetrics } from './sdk/SmartSpectraSDK';
import {
  auth,
  saveBiometricSession,
  testFirestoreConnection,
  logoutUser,
  isVerifiedAdminUser,
  checkAdminDocAccess,
  loadUserSettings,
  saveUserSettings,
  loadGovernanceConfig
} from './firebase';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  HrZoneConfig,
  loadHrZoneConfig,
  saveHrZoneConfig,
  playHrZoneAlertTone
} from './utils/hrZoneAlerts';
import { appendLocalTelemetryPoint } from './utils/telemetryHistory';

const INITIAL_METRICS: BiometricMetrics = {
  heartRate: 0,
  hrv: 48,
  respirationRate: 15,
  stressIndex: 25,
  focusScore: 85,
  blinkRate: 12,
  postureStatus: 'Optimal',
  signalQuality: 0,
  rppgWaveform: new Array(120).fill(0),
  isLive: false,
  faceDetected: false,
  faceBox: { x: 40, y: 30, width: 80, height: 70 },
  mlModelLoaded: false,
  isCalibrating: false,
  calibrationProgress: 0
};

const DEFAULT_NOTICE =
  'Optical webcam rPPG estimates wellness trends only and is not a diagnostic medical device.';

export default function App() {
  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [isCameraActive, setIsCameraActive] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [clinicalNotice, setClinicalNotice] = useState<string>(DEFAULT_NOTICE);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [hrZoneConfig, setHrZoneConfig] = useState<HrZoneConfig>(() => loadHrZoneConfig());
  const [snoozedUntil, setSnoozedUntil] = useState<number>(0);
  const [metrics, setMetrics] = useState<BiometricMetrics>(INITIAL_METRICS);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const latestMetricsRef = useRef<BiometricMetrics>(metrics);
  latestMetricsRef.current = metrics;
  const lastAudioAlertRef = useRef<number>(0);
  const lastSavedSessionAtRef = useRef<number>(0);
  const currentUserRef = useRef<User | null>(null);
  currentUserRef.current = currentUser;

  const persistCurrentReadingIfValid = useCallback(
    async (user: User | null, mode: string, minIntervalMs: number) => {
      if (!user) return;
      const m = latestMetricsRef.current;
      if (!m.isLive || !m.faceDetected || m.heartRate < 35 || m.signalQuality < 40) return;

      const now = Date.now();
      if (now - lastSavedSessionAtRef.current < minIntervalMs) return;
      lastSavedSessionAtRef.current = now;

      appendLocalTelemetryPoint({
        userId: user.uid,
        heartRate: m.heartRate,
        hrv: m.hrv,
        stressIndex: m.stressIndex,
        signalQuality: m.signalQuality,
        mode,
        minSpacingMs: 5000
      });

      try {
        await saveBiometricSession({
          userId: user.uid,
          heartRate: m.heartRate,
          hrv: m.hrv,
          stressIndex: m.stressIndex,
          respirationRate: m.respirationRate,
          focusScore: m.focusScore,
          blinkRate: m.blinkRate,
          signalQuality: m.signalQuality,
          postureStatus: m.postureStatus,
          mode,
          rppgWaveform: m.rppgWaveform,
          sampleRateHz: 30
        });
      } catch (err) {
        console.error('Auto-save biometric session error:', err);
      }
    },
    []
  );

  const updateHrZoneConfig = (next: HrZoneConfig) => {
    const safeMin = Math.max(40, Math.min(next.minBpm, next.maxBpm - 5));
    const safeMax = Math.min(200, Math.max(next.maxBpm, safeMin + 5));
    const normalized: HrZoneConfig = {
      ...next,
      minBpm: safeMin,
      maxBpm: safeMax
    };
    setHrZoneConfig(normalized);
    saveHrZoneConfig(normalized);

    if (currentUser) {
      saveUserSettings(currentUser.uid, {
        email: currentUser.email || '',
        displayName: currentUser.displayName || '',
        hrZoneEnabled: normalized.enabled,
        hrMinBpm: normalized.minBpm,
        hrMaxBpm: normalized.maxBpm,
        hrAudioEnabled: normalized.audioEnabled,
        hrVisualEnabled: normalized.visualEnabled,
        hrPresetName: normalized.presetName
      }).catch(err => console.warn('Could not sync user zone settings:', err));
    }
  };

  useEffect(() => {
    testFirestoreConnection();

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthReady(true);

      if (!user) {
        setIsAdmin(false);
        smartSpectraSDK.stop();
        setIsCameraActive(false);
        setMetrics(INITIAL_METRICS);
        setCurrentTab('dashboard');
        return;
      }

      const hasSeenTour = localStorage.getItem(`smartspectra_tour_seen_${user.uid}`);
      if (!hasSeenTour) {
        setIsTourOpen(true);
        localStorage.setItem(`smartspectra_tour_seen_${user.uid}`, 'true');
      }

      // Verify Admin privileges strictly via verified email or /admins/{uid}
      let adminAllowed = isVerifiedAdminUser(user);
      if (!adminAllowed) {
        adminAllowed = await checkAdminDocAccess(user.uid);
      }
      setIsAdmin(adminAllowed);

      // Load global governance defaults + user's persisted zone settings
      try {
        const [govCfg, userSettings] = await Promise.all([
          loadGovernanceConfig().catch(() => null),
          loadUserSettings(user.uid).catch(() => null)
        ]);

        if (govCfg?.clinicalNotice) {
          setClinicalNotice(govCfg.clinicalNotice);
        }

        if (userSettings) {
          const restored: HrZoneConfig = {
            enabled: userSettings.hrZoneEnabled,
            minBpm: userSettings.hrMinBpm,
            maxBpm: userSettings.hrMaxBpm,
            audioEnabled: userSettings.hrAudioEnabled,
            visualEnabled: userSettings.hrVisualEnabled,
            presetName: userSettings.hrPresetName || 'custom'
          };
          setHrZoneConfig(restored);
          saveHrZoneConfig(restored);
        } else if (govCfg) {
          const seeded: HrZoneConfig = {
            enabled: true,
            minBpm: govCfg.defaultMinBpm,
            maxBpm: govCfg.defaultMaxBpm,
            audioEnabled: true,
            visualEnabled: true,
            presetName: 'custom'
          };
          setHrZoneConfig(seeded);
          saveHrZoneConfig(seeded);
        }
      } catch (err) {
        console.warn('Settings sync fallback to local cache:', err);
      }
    });

    const unsubscribeSDK = smartSpectraSDK.subscribe((newMetrics) => {
      setMetrics(newMetrics);
    });

    return () => {
      unsubscribeAuth();
      unsubscribeSDK();
      smartSpectraSDK.stop();
    };
  }, []);

  // Ensure non-admin users cannot stay on restricted admin/inspector tabs
  useEffect(() => {
    if (!isAdmin && (currentTab === 'admin' || currentTab === 'inspector')) {
      setCurrentTab('dashboard');
    }
  }, [isAdmin, currentTab]);

  // Auto-save initial reading right after calibration lock, then every 45s to Firestore
  useEffect(() => {
    if (!currentUser || !isCameraActive) return;
    if (metrics.heartRate >= 35 && !metrics.isCalibrating && metrics.signalQuality >= 40) {
      if (lastSavedSessionAtRef.current === 0) {
        persistCurrentReadingIfValid(currentUser, currentTab, 0);
      }
    }
  }, [
    currentUser,
    isCameraActive,
    metrics.heartRate,
    metrics.isCalibrating,
    metrics.signalQuality,
    currentTab,
    persistCurrentReadingIfValid
  ]);

  useEffect(() => {
    if (!currentUser || !isCameraActive) return;
    const interval = setInterval(() => {
      persistCurrentReadingIfValid(currentUser, currentTab, 40000);
    }, 45000);
    return () => clearInterval(interval);
  }, [currentUser, isCameraActive, currentTab, persistCurrentReadingIfValid]);

  // Continuously capture local 24h HR & HRV trend points every 20s while live sensing is locked
  useEffect(() => {
    if (!currentUser || !isCameraActive) return;
    const interval = setInterval(() => {
      const m = latestMetricsRef.current;
      if (!m.isLive || !m.faceDetected || m.heartRate < 35 || m.signalQuality < 40) return;
      appendLocalTelemetryPoint({
        userId: currentUser.uid,
        heartRate: m.heartRate,
        hrv: m.hrv,
        stressIndex: m.stressIndex,
        signalQuality: m.signalQuality,
        mode: currentTab,
        minSpacingMs: 18000
      });
    }, 20000);
    return () => clearInterval(interval);
  }, [currentUser, isCameraActive, currentTab]);

  // Evaluate live HR zone threshold excursions (only after calibration lock)
  const nowMs = Date.now();
  const isMonitoringReady =
    isCameraActive &&
    metrics.isLive &&
    metrics.faceDetected &&
    !metrics.isCalibrating &&
    metrics.heartRate >= 35 &&
    metrics.signalQuality >= 40;

  const zoneViolation: 'high' | 'low' | null =
    hrZoneConfig.enabled && isMonitoringReady
      ? metrics.heartRate > hrZoneConfig.maxBpm
        ? 'high'
        : metrics.heartRate < hrZoneConfig.minBpm
          ? 'low'
          : null
      : null;

  const isSnoozed = nowMs < snoozedUntil;

  useEffect(() => {
    if (!zoneViolation || !hrZoneConfig.audioEnabled || Date.now() < snoozedUntil) return;
    const now = Date.now();
    if (now - lastAudioAlertRef.current >= 6000) {
      lastAudioAlertRef.current = now;
      playHrZoneAlertTone(zoneViolation);
    }
  }, [zoneViolation, hrZoneConfig.audioEnabled, snoozedUntil, metrics.heartRate]);

  const toggleCamera = async () => {
    setCameraError(null);
    if (isCameraActive) {
      await persistCurrentReadingIfValid(currentUser, currentTab, 12000);
      smartSpectraSDK.stop();
      lastSavedSessionAtRef.current = 0;
      setIsCameraActive(false);
      setMetrics(INITIAL_METRICS);
    } else {
      if (!videoRef.current) {
        videoRef.current = document.createElement('video');
      }
      try {
        lastSavedSessionAtRef.current = 0;
        await smartSpectraSDK.initialize(videoRef.current);
        setIsCameraActive(true);
      } catch (err: unknown) {
        console.error('Camera activation error:', err);
        const msg = err instanceof Error ? err.message : 'Camera permission is required to start live rPPG sensing.';
        setCameraError(msg);
      }
    }
  };

  const handleSignOut = async () => {
    if (isCameraActive) {
      await persistCurrentReadingIfValid(currentUser, currentTab, 5000);
      smartSpectraSDK.stop();
      setIsCameraActive(false);
    }
    lastSavedSessionAtRef.current = 0;
    await logoutUser();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="glass-panel rounded-2xl px-6 py-5 flex items-center space-x-3 text-sm text-slate-300">
          <Loader2 className="w-5 h-5 text-cyan-400 animate-spin" />
          <span className="font-mono">Verifying Google session...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return <AuthGate clinicalNotice={clinicalNotice} />;
  }

  return (
    <div className="min-h-screen bg-transparent text-slate-100 font-sans selection:bg-cyan-500 selection:text-slate-950">
      <Navbar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        metrics={metrics}
        isCameraActive={isCameraActive}
        toggleCamera={toggleCamera}
        currentUser={currentUser}
        isAdmin={isAdmin}
        onSignOut={handleSignOut}
        openTour={() => setIsTourOpen(true)}
      />

      <OnboardingTour
        isOpen={isTourOpen}
        onClose={() => setIsTourOpen(false)}
        onEnableCamera={toggleCamera}
      />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-7 pb-24 md:pb-12">
        {cameraError && (
          <div className="mb-5 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-xs sm:text-sm flex items-center justify-between gap-3">
            <span>{cameraError}</span>
            <button
              onClick={() => setCameraError(null)}
              className="text-xs font-semibold text-rose-200 hover:text-white shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Global HR Zone Threshold Visual Alert Banner */}
        {zoneViolation && hrZoneConfig.visualEnabled && !isSnoozed && (
          <div
            role="alert"
            className={`mb-5 rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              zoneViolation === 'high'
                ? 'bg-rose-500/12 border-rose-500/45 text-rose-200'
                : 'bg-amber-500/12 border-amber-500/45 text-amber-200'
            }`}
          >
            <div className="flex items-start sm:items-center space-x-2.5 text-xs sm:text-sm">
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                  zoneViolation === 'high' ? 'text-rose-400' : 'text-amber-400'
                }`}
              />
              <div>
                <span className="font-semibold">
                  {zoneViolation === 'high' ? 'Heart Rate Above Target Range:' : 'Heart Rate Below Target Range:'}
                </span>{' '}
                <span className="font-mono font-bold text-white">{metrics.heartRate} BPM</span>{' '}
                <span className="text-slate-300 font-mono text-xs">
                  (Target {hrZoneConfig.minBpm}–{hrZoneConfig.maxBpm} BPM)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() =>
                  updateHrZoneConfig({ ...hrZoneConfig, audioEnabled: !hrZoneConfig.audioEnabled })
                }
                className="min-h-[34px] inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#080B11]/80 border border-slate-700 text-xs font-medium text-slate-200 hover:text-white"
              >
                {hrZoneConfig.audioEnabled ? (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Mute Audio</span>
                  </>
                ) : (
                  <>
                    <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                    <span>Audio Muted</span>
                  </>
                )}
              </button>

              <button
                onClick={() => setSnoozedUntil(Date.now() + 30000)}
                className="min-h-[34px] inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#080B11]/80 border border-slate-700 text-xs font-medium text-slate-200 hover:text-white"
              >
                <BellOff className="w-3.5 h-3.5 text-amber-400" />
                <span>Snooze 30s</span>
              </button>

              <button
                onClick={() => setCurrentTab(isAdmin ? 'admin' : 'studio')}
                className="min-h-[34px] inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-[#080B11]/80 border border-slate-700 text-xs font-medium text-cyan-300 hover:text-white"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Zones</span>
              </button>
            </div>
          </div>
        )}

        {currentTab === 'dashboard' && (
          <Dashboard
            setCurrentTab={setCurrentTab}
            metrics={metrics}
            isCameraActive={isCameraActive}
            toggleCamera={toggleCamera}
            currentUser={currentUser}
            hrZoneConfig={hrZoneConfig}
            isAdmin={isAdmin}
            clinicalNotice={clinicalNotice}
          />
        )}
        {currentTab === 'studio' && (
          <WebcamStudio
            metrics={metrics}
            isCameraActive={isCameraActive}
            toggleCamera={toggleCamera}
            hrZoneConfig={hrZoneConfig}
            onUpdateHrZoneConfig={updateHrZoneConfig}
            clinicalNotice={clinicalNotice}
          />
        )}
        {currentTab === 'game' && (
          <BioGame
            metrics={metrics}
            currentUser={currentUser}
            isCameraActive={isCameraActive}
            toggleCamera={toggleCamera}
          />
        )}
        {currentTab === 'wellbeing' && <WellbeingView metrics={metrics} />}
        {currentTab === 'focus' && <FocusView metrics={metrics} />}
        {currentTab === 'inspector' && isAdmin && <SDKInspector metrics={metrics} />}
        {currentTab === 'analytics' && (
          <EnterpriseReports
            currentUser={currentUser}
            metrics={metrics}
            isCameraActive={isCameraActive}
            toggleCamera={toggleCamera}
          />
        )}
        {currentTab === 'admin' && isAdmin && (
          <AdminConsole
            currentUser={currentUser}
            isAdmin={isAdmin}
            metrics={metrics}
            hrZoneConfig={hrZoneConfig}
            onUpdateHrZoneConfig={updateHrZoneConfig}
            onGovernanceUpdated={(cfg) => setClinicalNotice(cfg.clinicalNotice)}
          />
        )}
      </main>
    </div>
  );
}
