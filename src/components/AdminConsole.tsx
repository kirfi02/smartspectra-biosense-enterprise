import React, { useState, useEffect } from 'react';
import {
  Bell,
  CheckCircle2,
  Save,
  UserCheck,
  AlertTriangle,
  HeartPulse,
  Volume2,
  VolumeX,
  Shield
} from 'lucide-react';
import { User } from 'firebase/auth';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import {
  HrZoneConfig,
  HR_ZONE_PRESETS,
  playHrZoneAlertTone
} from '../utils/hrZoneAlerts';
import {
  GovernanceConfigRecord,
  loadGovernanceConfig,
  saveGovernanceConfig,
  saveUserSettings
} from '../firebase';

interface AdminConsoleProps {
  currentUser: User;
  isAdmin: boolean;
  metrics: BiometricMetrics;
  hrZoneConfig: HrZoneConfig;
  onUpdateHrZoneConfig: (next: HrZoneConfig) => void;
  onGovernanceUpdated?: (cfg: GovernanceConfigRecord) => void;
}

export const AdminConsole: React.FC<AdminConsoleProps> = ({
  currentUser,
  isAdmin,
  metrics,
  hrZoneConfig,
  onUpdateHrZoneConfig,
  onGovernanceUpdated
}) => {
  const [webhookUrl, setWebhookUrl] = useState<string>(
    () => localStorage.getItem('smartspectra_webhook_url') || ''
  );
  const [stressThreshold, setStressThreshold] = useState<number>(() => {
    const saved = localStorage.getItem('smartspectra_stress_threshold');
    return saved ? Number(saved) : 75;
  });
  const [retentionDays, setRetentionDays] = useState<number>(() => {
    const saved = localStorage.getItem('smartspectra_retention_days');
    return saved ? Number(saved) : 90;
  });
  const [clinicalNotice, setClinicalNotice] = useState<string>(
    'Optical webcam rPPG estimates wellness trends only and is not a diagnostic medical device.'
  );
  const [saving, setSaving] = useState<boolean>(false);
  const [saved, setSaved] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    loadGovernanceConfig()
      .then((cfg) => {
        if (cfg) {
          setStressThreshold(cfg.defaultStressThreshold);
          setRetentionDays(cfg.defaultRetentionDays);
          setClinicalNotice(cfg.clinicalNotice);
        }
      })
      .catch(() => {
        // Keep defaults if governance document has not been initialized yet
      });
  }, []);

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto glass-panel rounded-2xl p-8 text-center space-y-3">
        <Shield className="w-8 h-8 text-amber-400 mx-auto" />
        <h2 className="text-xl font-bold text-white">Administrator Access Required</h2>
        <p className="text-sm text-slate-400">
          Governance defaults and organization policies can only be modified by an authorized administrator account.
        </p>
      </div>
    );
  }

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);

    localStorage.setItem('smartspectra_webhook_url', webhookUrl.trim());
    localStorage.setItem('smartspectra_stress_threshold', String(stressThreshold));
    localStorage.setItem('smartspectra_retention_days', String(retentionDays));

    try {
      await saveUserSettings(currentUser.uid, {
        email: currentUser.email || '',
        displayName: currentUser.displayName || '',
        hrZoneEnabled: hrZoneConfig.enabled,
        hrMinBpm: hrZoneConfig.minBpm,
        hrMaxBpm: hrZoneConfig.maxBpm,
        hrAudioEnabled: hrZoneConfig.audioEnabled,
        hrVisualEnabled: hrZoneConfig.visualEnabled,
        hrPresetName: hrZoneConfig.presetName,
        stressThreshold,
        retentionDays,
        webhookUrl: webhookUrl.trim()
      });

      const savedGov = await saveGovernanceConfig({
        defaultMinBpm: hrZoneConfig.minBpm,
        defaultMaxBpm: hrZoneConfig.maxBpm,
        defaultStressThreshold: stressThreshold,
        defaultRetentionDays: retentionDays,
        clinicalNotice: clinicalNotice.trim(),
        updatedBy: currentUser.email || currentUser.uid
      });
      onGovernanceUpdated?.(savedGov);

      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      console.error('Failed to persist governance settings:', err);
      setErrorMsg('Unable to save organization governance rules to Firestore.');
    } finally {
      setSaving(false);
    }
  };

  const alertTriggered = metrics.isLive && metrics.heartRate >= 35 && metrics.stressIndex >= stressThreshold;
  const hrZoneViolation =
    hrZoneConfig.enabled &&
    metrics.isLive &&
    metrics.faceDetected &&
    metrics.heartRate >= 35 &&
    (metrics.heartRate > hrZoneConfig.maxBpm || metrics.heartRate < hrZoneConfig.minBpm);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-1.5">
        <p className="font-mono text-[11px] uppercase tracking-widest text-indigo-400">
          Verified Admin Governance &amp; Defaults
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Administration &amp; Alert Thresholds
        </h1>
        <p className="text-slate-400 text-sm max-w-xl">
          Manage organization-wide default heart rate zones, wellness disclosure copy, stress thresholds, and session retention governance.
        </p>
      </div>

      {alertTriggered && (
        <div className="bg-rose-500/10 border border-rose-500/35 text-rose-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            Live Stress Index ({metrics.stressIndex}%) has reached your configured alert threshold ({stressThreshold}%).
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/35 text-rose-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {saved && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl flex items-center space-x-2.5 text-xs sm:text-sm">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Global governance defaults and personal alert thresholds synced to Firestore.</span>
        </div>
      )}

      {/* Customizable Heart Rate Zone Alert Settings */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <HeartPulse className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="text-base font-semibold text-white">Heart Rate Zone Threshold Alerts</h2>
              <p className="text-xs text-slate-400">
                Visual and audio notifications trigger when live rPPG pulse leaves your target BPM window.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateHrZoneConfig({ ...hrZoneConfig, enabled: !hrZoneConfig.enabled })}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                hrZoneConfig.enabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                  : 'glass-subpanel text-slate-400'
              }`}
            >
              {hrZoneConfig.enabled ? 'Zone Alerts Enabled' : 'Zone Alerts Paused'}
            </button>

            <button
              type="button"
              onClick={() => playHrZoneAlertTone('high')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl glass-subpanel hover:border-cyan-400/35 text-xs font-semibold text-slate-200 transition-colors"
            >
              Test Alert Audio
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-3 border-t border-cyan-500/15">
          <div className="space-y-2">
            <span className="text-xs font-medium text-slate-300 uppercase tracking-wider block">
              Zone Presets
            </span>
            <div className="grid grid-cols-1 gap-2">
              {HR_ZONE_PRESETS.map(preset => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateHrZoneConfig({
                      ...hrZoneConfig,
                      minBpm: preset.minBpm,
                      maxBpm: preset.maxBpm,
                      presetName: preset.id
                    })
                  }
                  className={`min-h-[38px] text-left px-3 py-2 rounded-xl text-xs font-medium border transition-colors ${
                    hrZoneConfig.presetName === preset.id
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                      : 'glass-subpanel text-slate-300 hover:border-cyan-400/35'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 uppercase tracking-wider font-medium">Minimum BPM</span>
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

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300 uppercase tracking-wider font-medium">Maximum BPM</span>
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

          <div className="space-y-3 glass-subpanel rounded-xl p-4 flex flex-col justify-between">
            <div className="space-y-2.5">
              <span className="text-xs font-medium text-slate-300 uppercase tracking-wider block">
                Notification Channels
              </span>

              <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer py-1">
                <span>Visual Banner &amp; Studio Frame</span>
                <input
                  type="checkbox"
                  checked={hrZoneConfig.visualEnabled}
                  onChange={e =>
                    onUpdateHrZoneConfig({ ...hrZoneConfig, visualEnabled: e.target.checked })
                  }
                  className="accent-cyan-500 w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer py-1">
                <span className="inline-flex items-center space-x-1.5">
                  {hrZoneConfig.audioEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5 text-slate-500" />
                  )}
                  <span>Audio Chime (6s Cooldown)</span>
                </span>
                <input
                  type="checkbox"
                  checked={hrZoneConfig.audioEnabled}
                  onChange={e =>
                    onUpdateHrZoneConfig({ ...hrZoneConfig, audioEnabled: e.target.checked })
                  }
                  className="accent-cyan-500 w-4 h-4"
                />
              </label>
            </div>

            <div className="pt-3 border-t border-cyan-500/15 flex items-center justify-between text-xs">
              <span className="text-slate-400">Live Status</span>
              <span
                className={`font-mono font-semibold ${
                  !metrics.isLive
                    ? 'text-slate-400'
                    : metrics.heartRate < 35
                      ? 'text-amber-400'
                      : hrZoneViolation
                        ? 'text-rose-400'
                        : 'text-emerald-400'
                }`}
              >
                {!metrics.isLive
                  ? 'Camera Standby'
                  : metrics.heartRate < 35
                    ? `Calibrating (${metrics.calibrationProgress ?? 0}%)`
                    : hrZoneViolation
                      ? `Out of Zone (${metrics.heartRate} BPM)`
                      : `In Zone (${metrics.heartRate} BPM)`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Governance Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center space-x-2.5">
            <UserCheck className="w-4 h-4 text-cyan-400" />
            <h3 className="text-base font-semibold text-white">Active Governance</h3>
          </div>

          <div className="glass-subpanel rounded-xl divide-y divide-cyan-500/10 px-4 text-xs">
            <div className="py-3 flex items-center justify-between gap-2">
              <span className="text-slate-400">Administrator</span>
              <span className="font-medium text-white truncate max-w-[160px]">
                {currentUser.email || currentUser.displayName}
              </span>
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <span className="text-slate-400">Role Enforcement</span>
              <span className="font-mono font-semibold text-emerald-400">Verified Admin</span>
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <span className="text-slate-400">User Data Scope</span>
              <span className="font-mono font-semibold text-cyan-400">Owner UID Locked</span>
            </div>
            <div className="py-3 flex items-center justify-between gap-2">
              <span className="text-slate-400">Video Storage</span>
              <span className="font-mono font-semibold text-emerald-400">Zero-Trust Local</span>
            </div>
          </div>

          <p className="text-xs text-slate-400 leading-relaxed">
            Each Google user owns their personal biometric session logs exclusively; organization defaults apply to new sign-ins.
          </p>
        </div>

        <div className="md:col-span-2 glass-panel rounded-2xl p-5 sm:p-6">
          <form onSubmit={saveSettings} className="space-y-5">
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300 uppercase tracking-wider flex items-center space-x-2">
                <Bell className="w-3.5 h-3.5 text-cyan-400" />
                <span>Stress Alert Webhook Endpoint (Optional)</span>
              </label>
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://your-webhook-endpoint.example/alerts"
                className="w-full min-h-[44px] glass-subpanel rounded-xl px-4 py-2.5 text-sm text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300 uppercase tracking-wider block">
                Global Wellness &amp; Non-Diagnostic Notice
              </label>
              <input
                type="text"
                maxLength={280}
                value={clinicalNotice}
                onChange={(e) => setClinicalNotice(e.target.value)}
                className="w-full min-h-[44px] glass-subpanel rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <label className="font-medium text-slate-300 uppercase tracking-wider">
                    Default Stress Threshold
                  </label>
                  <span className="font-mono font-bold text-cyan-400">{stressThreshold}%</span>
                </div>
                <input
                  type="range"
                  min="50"
                  max="95"
                  value={stressThreshold}
                  onChange={(e) => setStressThreshold(Number(e.target.value))}
                  className="w-full accent-cyan-500 cursor-pointer pt-2"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-slate-300 uppercase tracking-wider block">
                  Default Retention Policy
                </label>
                <select
                  value={retentionDays}
                  onChange={(e) => setRetentionDays(Number(e.target.value))}
                  className="w-full min-h-[44px] glass-subpanel rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value={30}>30 Days</option>
                  <option value={90}>90 Days (Default)</option>
                  <option value={365}>1 Year</option>
                </select>
              </div>
            </div>

            <div className="pt-4 border-t border-cyan-500/15 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Syncing...' : 'Save Global Policies'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
