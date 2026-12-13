import React, { useState, useEffect, useRef } from 'react';
import { HeartPulse, Shield, RefreshCw, Trophy, Skull, Eye, Camera, AlertTriangle } from 'lucide-react';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import { submitGameScore, fetchLeaderboard } from '../firebase';
import { User } from 'firebase/auth';

interface BioGameProps {
  metrics: BiometricMetrics;
  currentUser: User | null;
  isCameraActive: boolean;
  toggleCamera: () => void;
}

const CALM_BPM_THRESHOLD = 76;
const ELEVATED_BPM_THRESHOLD = 85;
const CRYSTALS_PER_LEVEL = 5;
const TOTAL_LEVELS = 3;

export const BioGame: React.FC<BioGameProps> = ({
  metrics,
  currentUser,
  isCameraActive,
  toggleCamera
}) => {
  const [gameState, setGameState] = useState<'intro' | 'playing' | 'victory' | 'gameover'>('intro');
  const [score, setScore] = useState<number>(0);
  const [health, setHealth] = useState<number>(100);
  const [shieldPower, setShieldPower] = useState<number>(60);
  const [crystalCharge, setCrystalCharge] = useState<number>(0);
  const [monsterDistance, setMonsterDistance] = useState<number>(85);
  const [level, setLevel] = useState<number>(1);
  const [crystalsCollected, setCrystalsCollected] = useState<number>(0);
  const [message, setMessage] = useState<string>(
    'Keep your live rPPG heart rate under 76 BPM to charge your Stealth Shield and harvest crystals.'
  );
  const [leaderboard, setLeaderboard] = useState<any[]>([]);

  // Refs prevent 30 FPS metric updates from tearing down the 1-second biofeedback tick
  const metricsRef = useRef<BiometricMetrics>(metrics);
  metricsRef.current = metrics;

  const isCameraActiveRef = useRef<boolean>(isCameraActive);
  isCameraActiveRef.current = isCameraActive;

  const stateRef = useRef({
    score: 0,
    health: 100,
    shieldPower: 60,
    crystalCharge: 0,
    monsterDistance: 85,
    level: 1,
    crystalsCollected: 0,
    submitted: false
  });

  useEffect(() => {
    fetchLeaderboard().then(setLeaderboard);
  }, []);

  useEffect(() => {
    if (gameState !== 'playing') return;

    const interval = setInterval(() => {
      const m = metricsRef.current;
      const st = stateRef.current;

      if (!isCameraActiveRef.current || !m.isLive) {
        setMessage('Camera standby. Start your webcam to control Stealth Shield with your live heart rate.');
        return;
      }

      if (!m.faceDetected || m.signalQuality < 40) {
        setMessage('Face lock lost or low signal SNR. Center your face in even light to continue.');
        return;
      }

      if (m.heartRate < 35) {
        setMessage(`Calibrating optical pulse lock (${m.calibrationProgress ?? 0}%)... Hold steady in front lighting.`);
        return;
      }

      const hr = m.heartRate;

      if (hr < CALM_BPM_THRESHOLD) {
        // Calm zone: recharge stealth shield, push back Shadow Warden, and deterministically charge crystals
        const calmBonus = Math.max(1, (CALM_BPM_THRESHOLD - hr) * 0.25);
        st.shieldPower = Math.min(100, st.shieldPower + 3 + calmBonus);
        st.monsterDistance = Math.min(100, st.monsterDistance + 2);
        st.crystalCharge += 25; // 4 seconds under 76 BPM harvests 1 crystal

        if (st.crystalCharge >= 100) {
          st.crystalCharge = 0;
          st.crystalsCollected += 1;
          st.score += 50 + Math.round(st.shieldPower * 0.5);

          if (st.crystalsCollected >= CRYSTALS_PER_LEVEL * st.level) {
            if (st.level >= TOTAL_LEVELS) {
              st.score += 150;
              setScore(st.score);
              setCrystalsCollected(st.crystalsCollected);
              setCrystalCharge(0);
              setShieldPower(st.shieldPower);
              setMonsterDistance(st.monsterDistance);
              setGameState('victory');

              if (currentUser && !st.submitted) {
                st.submitted = true;
                submitGameScore({
                  userId: currentUser.uid,
                  userName: currentUser.displayName || currentUser.email || 'Bio-Pilot',
                  score: st.score,
                  level: TOTAL_LEVELS,
                  crystals: st.crystalsCollected
                }).then(() => fetchLeaderboard().then(setLeaderboard));
              }
              return;
            } else {
              st.level += 1;
              setLevel(st.level);
              setMessage(`Level ${st.level} reached! Keep pulse under ${CALM_BPM_THRESHOLD} BPM.`);
            }
          } else {
            setMessage(`Crystal harvested at ${hr} BPM! Stealth Shield at ${Math.round(st.shieldPower)}%.`);
          }
        } else {
          setMessage(`Calm zone (${hr} BPM < 76). Stealth Shield charging & harvesting crystal (${st.crystalCharge}%).`);
        }
      } else if (hr <= ELEVATED_BPM_THRESHOLD) {
        // Neutral zone: shield holds steady, crystal charge slowly cools
        st.crystalCharge = Math.max(0, st.crystalCharge - 5);
        st.monsterDistance = Math.max(10, st.monsterDistance - 0.5);
        setMessage(`Pulse at ${hr} BPM. Slow your exhale to drop below ${CALM_BPM_THRESHOLD} BPM and collect crystals.`);
      } else {
        // Elevated zone (> 85 BPM): shield drains, Warden closes in, health drops if shield breaks
        const overload = hr - ELEVATED_BPM_THRESHOLD;
        const drain = Math.min(14, 4 + overload * 0.5);
        st.shieldPower = Math.max(0, st.shieldPower - drain);
        st.crystalCharge = Math.max(0, st.crystalCharge - 15);
        st.monsterDistance = Math.max(0, st.monsterDistance - (2 + overload * 0.25));

        if (st.shieldPower <= 0) {
          st.health = Math.max(0, st.health - 12);
          setMessage(`Shield depleted at ${hr} BPM! Sanctuary Health taking damage.`);
        } else {
          setMessage(`Heart rate elevated (${hr} BPM > 85). Stealth Shield draining — breathe slowly!`);
        }

        if (st.health <= 0 || st.monsterDistance <= 5) {
          setScore(st.score);
          setHealth(st.health);
          setShieldPower(st.shieldPower);
          setCrystalCharge(st.crystalCharge);
          setMonsterDistance(st.monsterDistance);
          setGameState('gameover');
          return;
        }
      }

      setScore(st.score);
      setHealth(st.health);
      setShieldPower(st.shieldPower);
      setCrystalCharge(st.crystalCharge);
      setMonsterDistance(st.monsterDistance);
      setCrystalsCollected(st.crystalsCollected);
    }, 1000);

    return () => clearInterval(interval);
  }, [gameState, currentUser]);

  const startGame = () => {
    stateRef.current = {
      score: 0,
      health: 100,
      shieldPower: 60,
      crystalCharge: 0,
      monsterDistance: 85,
      level: 1,
      crystalsCollected: 0,
      submitted: false
    };
    setGameState('playing');
    setScore(0);
    setHealth(100);
    setShieldPower(60);
    setCrystalCharge(0);
    setMonsterDistance(85);
    setLevel(1);
    setCrystalsCollected(0);
    setMessage('Keep your live rPPG heart rate under 76 BPM to charge your Stealth Shield.');
  };

  const hasValidHr = isCameraActive && metrics.isLive && metrics.heartRate >= 35;

  const hrZone =
    !isCameraActive || !metrics.isLive
      ? { label: 'Camera Standby', color: 'text-slate-400' }
      : !hasValidHr
        ? { label: `Calibrating · ${metrics.calibrationProgress ?? 0}%`, color: 'text-cyan-400' }
        : metrics.heartRate < CALM_BPM_THRESHOLD
          ? { label: 'Calm Zone · Charging', color: 'text-emerald-400' }
          : metrics.heartRate <= ELEVATED_BPM_THRESHOLD
            ? { label: 'Neutral · Hold Steady', color: 'text-amber-400' }
            : { label: 'Elevated · Shield Draining', color: 'text-rose-400' };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header */}
      <div className="glass-panel rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] uppercase tracking-widest text-cyan-400">
            rPPG Biofeedback Training
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            BioPulse Quest: Sanctuary of Calm
          </h1>
          <p className="text-slate-400 text-sm max-w-xl">
            Your live rPPG heart rate controls stealth shield strength. Keep pulse under 76 BPM to collect sanctuary crystals.
          </p>
        </div>

        <div className="glass-subpanel px-4 py-3 rounded-xl flex sm:flex-col items-center sm:items-end justify-between sm:min-w-[185px] shrink-0">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">Live Pulse</span>
          <div className="text-right">
            <div className="flex items-baseline justify-end space-x-1.5 sm:mt-0.5">
              <HeartPulse className="w-4 h-4 text-cyan-400 self-center" />
              <span className="text-xl font-bold text-white font-mono">
                {hasValidHr ? metrics.heartRate : '--'}
              </span>
              <span className="text-xs text-cyan-400 font-mono">BPM</span>
            </div>
            <span className={`block text-[11px] font-mono mt-0.5 ${hrZone.color}`}>{hrZone.label}</span>
          </div>
        </div>
      </div>

      {!isCameraActive && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5 text-xs sm:text-sm text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Live camera rPPG is required so your real heart rate controls the Stealth Shield and crystals.</span>
          </div>
          <button
            onClick={toggleCamera}
            className="min-h-[40px] flex items-center justify-center space-x-1.5 px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs shrink-0 transition-colors"
          >
            <Camera className="w-4 h-4" />
            <span>Enable Camera</span>
          </button>
        </div>
      )}

      {/* Main Game Arena */}
      <div className="glass-panel rounded-2xl p-4 sm:p-6 min-h-[420px] flex flex-col justify-between space-y-6">
        {gameState === 'intro' && (
          <div className="my-auto text-center space-y-5 max-w-lg mx-auto py-8">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center">
              <Shield className="w-8 h-8 text-cyan-400" />
            </div>
            <h2 className="text-2xl font-bold text-white">Ready to Enter the Sanctuary?</h2>
            <p className="text-slate-400 text-sm leading-relaxed">
              Every 4 seconds your live rPPG pulse stays under <strong className="text-white">76 BPM</strong>, your Stealth Shield recharges and harvests 1 Sanctuary Crystal. If your heart rate rises above <strong className="text-white">85 BPM</strong>, the shield drains and the Shadow Warden advances.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {!isCameraActive && (
                <button
                  onClick={toggleCamera}
                  className="min-h-[44px] flex items-center space-x-2 px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm transition-colors"
                >
                  <Camera className="w-4 h-4 text-cyan-400" />
                  <span>Start Camera First</span>
                </button>
              )}
              <button
                onClick={startGame}
                className="min-h-[44px] px-7 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                Start BioPulse Quest
              </button>
            </div>
          </div>
        )}

        {gameState === 'playing' && (
          <>
            {/* Top HUD */}
            <div className="glass-subpanel p-4 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="grid grid-cols-3 gap-4 sm:flex sm:items-center sm:space-x-6">
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Level</span>
                  <p className="text-base sm:text-lg font-bold text-white font-mono">0{level} / 03</p>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Crystals</span>
                  <p className="text-base sm:text-lg font-bold text-cyan-400 font-mono">
                    {crystalsCollected} / {level * CRYSTALS_PER_LEVEL}
                  </p>
                </div>
                <div>
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 block">Score</span>
                  <p className="text-base sm:text-lg font-bold text-indigo-300 font-mono">{score}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 sm:flex sm:items-center sm:space-x-4">
                <div className="sm:w-28">
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Crystal</span>
                    <span className="text-emerald-400 font-mono">{crystalCharge}%</span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-emerald-400 h-full transition-all duration-300"
                      style={{ width: `${crystalCharge}%` }}
                    />
                  </div>
                </div>

                <div className="sm:w-28">
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Shield</span>
                    <span className="text-cyan-400 font-mono">{Math.round(shieldPower)}%</span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-cyan-500 h-full transition-all duration-300"
                      style={{ width: `${shieldPower}%` }}
                    />
                  </div>
                </div>

                <div className="sm:w-28">
                  <div className="flex justify-between text-[11px] mb-1">
                    <span className="text-slate-400">Health</span>
                    <span className="text-rose-300 font-mono">{health}%</span>
                  </div>
                  <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full transition-all duration-300"
                      style={{ width: `${health}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Central Visual Area */}
            <div className="glass-subpanel rounded-2xl p-5 sm:p-8 flex flex-col sm:flex-row items-center justify-between gap-6">
              <div className="flex flex-col items-center space-y-2.5 shrink-0">
                <div
                  className={`w-20 h-20 rounded-2xl flex items-center justify-center transition-colors border-2 ${
                    !hasValidHr
                      ? 'bg-slate-900 border-slate-700 text-slate-400'
                      : metrics.heartRate < CALM_BPM_THRESHOLD
                        ? 'bg-emerald-500/15 border-emerald-400 text-emerald-300'
                        : metrics.heartRate <= ELEVATED_BPM_THRESHOLD
                          ? 'bg-cyan-500/15 border-cyan-400 text-cyan-300'
                          : 'bg-rose-500/15 border-rose-400 text-rose-300'
                  }`}
                >
                  <Eye className="w-8 h-8" />
                </div>
                <div className="text-center">
                  <span className="text-xs font-semibold text-white block">Bio-Pilot (You)</span>
                  <p className="text-xs text-cyan-400 font-mono mt-0.5">
                    {hasValidHr ? `${metrics.heartRate} BPM` : isCameraActive ? 'Calibrating' : 'No Signal'} · {metrics.respirationRate} Br/m
                  </p>
                </div>
              </div>

              <div className="w-full sm:flex-1 sm:mx-4 space-y-2">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-400">Safe Zone</span>
                  <span className="text-amber-400 font-semibold">Warden Distance: {Math.round(monsterDistance)}%</span>
                  <span className="text-rose-400">Danger</span>
                </div>
                <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-500 to-rose-500 transition-all duration-500 rounded-full"
                    style={{ width: `${monsterDistance}%` }}
                  />
                </div>
                <p className="text-[11px] font-mono text-center text-slate-400 pt-1">
                  Target: &lt; {CALM_BPM_THRESHOLD} BPM to charge Stealth Shield &amp; harvest crystals
                </p>
              </div>

              <div className="flex flex-col items-center space-y-2.5 shrink-0">
                <div className="w-20 h-20 rounded-2xl bg-rose-500/10 border-2 border-rose-500/50 flex items-center justify-center">
                  <Skull className="w-8 h-8 text-rose-400" />
                </div>
                <div className="text-center">
                  <span className="text-xs font-semibold text-white block">Shadow Warden</span>
                  <p className="text-xs text-rose-400 font-mono mt-0.5">
                    {metrics.heartRate > ELEVATED_BPM_THRESHOLD && isCameraActive ? 'Advancing' : 'Holding'}
                  </p>
                </div>
              </div>
            </div>

            {/* Biofeedback Status Bar */}
            <div className="glass-subpanel p-4 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-200">{message}</p>
              <span className="text-xs text-slate-500 font-mono shrink-0">
                {isCameraActive && metrics.faceDetected ? `SNR ${metrics.signalQuality}%` : 'Awaiting Optical Lock'}
              </span>
            </div>
          </>
        )}

        {gameState === 'victory' && (
          <div className="my-auto text-center space-y-5 max-w-lg mx-auto py-8">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <Trophy className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-white">Sanctuary Mastered</h2>
            <p className="text-slate-400 text-sm">
              Final score: <span className="text-cyan-400 font-mono font-bold">{score}</span>.
              {currentUser ? ' Saved to your Firestore leaderboard.' : ' Sign in to save scores to the cloud leaderboard.'}
            </p>
            <button
              onClick={startGame}
              className="min-h-[44px] px-7 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition-colors"
            >
              Play Again
            </button>
          </div>
        )}

        {gameState === 'gameover' && (
          <div className="my-auto text-center space-y-5 max-w-lg mx-auto py-8">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/40 flex items-center justify-center text-rose-400">
              <Skull className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-white">Caught by the Warden</h2>
            <p className="text-slate-400 text-sm">
              Your heart rate rose above {ELEVATED_BPM_THRESHOLD} BPM, depleting your Stealth Shield. Take a few slow breaths and try again.
            </p>
            <button
              onClick={startGame}
              className="min-h-[44px] px-7 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors inline-flex items-center space-x-2"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Try Again</span>
            </button>
          </div>
        )}
      </div>

      {/* Leaderboard Section */}
      {leaderboard.length > 0 && (
        <div className="glass-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-white flex items-center space-x-2">
            <Trophy className="w-4 h-4 text-amber-400" />
            <span>Firestore Leaderboard</span>
          </h3>
          <div className="divide-y divide-cyan-500/10">
            {leaderboard.map((entry, idx) => (
              <div key={entry.id || idx} className="py-3 flex items-center justify-between text-sm gap-3">
                <div className="flex items-center space-x-3 min-w-0">
                  <span className="font-mono font-bold text-cyan-400 shrink-0">#0{idx + 1}</span>
                  <span className="text-slate-200 font-medium truncate">{entry.userName}</span>
                </div>
                <div className="flex items-center space-x-4 text-xs font-mono shrink-0">
                  <span className="text-slate-400">Lvl {entry.level}</span>
                  <span className="text-cyan-400 font-bold">{entry.score} pts</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
