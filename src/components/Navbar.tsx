import React, { useState } from 'react';
import {
  Activity,
  Camera,
  Gamepad2,
  HeartPulse,
  Sliders,
  BarChart3,
  Shield,
  HelpCircle,
  VideoOff,
  LogOut,
  User as UserIcon,
  LayoutGrid,
  Menu,
  X
} from 'lucide-react';
import { BiometricMetrics } from '../sdk/SmartSpectraSDK';
import { User } from 'firebase/auth';

interface NavbarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  metrics: BiometricMetrics;
  isCameraActive: boolean;
  toggleCamera: () => void;
  currentUser: User;
  isAdmin: boolean;
  onSignOut: () => void;
  openTour: () => void;
}

const BASE_TABS = [
  { id: 'dashboard', label: 'Overview' },
  { id: 'studio', label: 'Studio' },
  { id: 'wellbeing', label: 'Wellbeing' },
  { id: 'game', label: 'Game' },
  { id: 'focus', label: 'Focus' },
  { id: 'analytics', label: 'History' }
];

const ADMIN_TABS = [
  { id: 'inspector', label: 'Inspector' },
  { id: 'admin', label: 'Admin' }
];

const BASE_MORE_TABS = [
  { id: 'focus', label: 'Focus Flow', desc: 'Posture & deep work timer', icon: Activity },
  { id: 'analytics', label: 'Biometric History', desc: 'Saved sessions, CSV & PDF reports', icon: BarChart3 }
];

const ADMIN_MORE_TABS = [
  { id: 'inspector', label: 'SDK Inspector', desc: 'Waveform, BLE & CSV export', icon: Sliders },
  { id: 'admin', label: 'Admin Governance', desc: 'Organization defaults & policies', icon: Shield }
];

export const Navbar: React.FC<NavbarProps> = ({
  currentTab,
  setCurrentTab,
  metrics,
  isCameraActive,
  toggleCamera,
  currentUser,
  isAdmin,
  onSignOut,
  openTour
}) => {
  const [moreOpen, setMoreOpen] = useState<boolean>(false);

  const desktopTabs = isAdmin ? [...BASE_TABS, ...ADMIN_TABS] : BASE_TABS;
  const moreTabs = isAdmin ? [...BASE_MORE_TABS, ...ADMIN_MORE_TABS] : BASE_MORE_TABS;
  const isMoreActive = ['focus', 'inspector', 'analytics', 'admin'].includes(currentTab);

  const handleSelectTab = (tabId: string) => {
    setCurrentTab(tabId);
    setMoreOpen(false);
  };

  return (
    <>
      {/* Top Bar: Relative on mobile (keeps sticky < 10%), Sticky on desktop */}
      <header className="relative md:sticky md:top-0 z-40 glass-nav border-b text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-3">
          {/* Brand Wordmark */}
          <button
            type="button"
            onClick={() => handleSelectTab('dashboard')}
            className="group flex items-center space-x-2.5 text-left shrink-0 focus:outline-none cursor-pointer"
          >
            <div className="w-8 h-8 md:w-9 md:h-9 rounded-xl bg-gradient-to-br from-cyan-500/25 to-cyan-500/10 border border-cyan-400/40 shadow-[0_0_16px_rgba(34,211,238,0.28)] flex items-center justify-center transition-all duration-300 group-hover:shadow-[0_0_24px_rgba(34,211,238,0.55)] group-hover:border-cyan-400/75 group-hover:scale-105">
              <HeartPulse className="w-4 h-4 md:w-5 md:h-5 text-cyan-300 transition-transform duration-300 group-hover:scale-110" />
            </div>
            <div className="flex flex-col">
              <div className="flex items-center space-x-1.5">
                <span className="font-bold text-base md:text-lg tracking-tight text-white group-hover:text-cyan-200 transition-colors duration-250">
                  SmartSpectra
                </span>
                <span className="inline-block w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse" />
              </div>
            </div>
          </button>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center space-x-1">
            {desktopTabs.map((tab) => {
              const active = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-sm font-medium transition-all duration-250 whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-cyan-500/20 to-cyan-500/10 text-cyan-200 border border-cyan-400/45 shadow-[0_0_16px_rgba(34,211,238,0.24),inset_0_1px_0_rgba(165,243,252,0.2)] font-semibold'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/60 hover:border-cyan-500/30 hover:shadow-[0_0_12px_rgba(34,211,238,0.12)] border border-transparent'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Guide, Camera Toggle, Auth */}
          <div className="flex items-center space-x-2 shrink-0">
            <button
              onClick={openTour}
              className="hidden sm:flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900/80 hover:bg-slate-800/90 border border-cyan-500/20 hover:border-cyan-400/50 hover:shadow-[0_0_16px_rgba(34,211,238,0.22)] text-slate-200 transition-all duration-250 cursor-pointer"
              title="Platform Guide"
            >
              <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden xl:inline">Guide</span>
            </button>

            <button
              onClick={toggleCamera}
              className={`min-h-[40px] flex items-center space-x-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-300 border cursor-pointer ${
                isCameraActive
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/50 shadow-[0_0_18px_rgba(16,185,129,0.25)] hover:shadow-[0_0_28px_rgba(16,185,129,0.45)] hover:bg-emerald-500/25'
                  : 'bg-gradient-to-r from-cyan-400 to-cyan-500 hover:from-cyan-300 hover:to-cyan-400 text-slate-950 border-cyan-300/80 shadow-[0_0_22px_rgba(34,211,238,0.48)] hover:shadow-[0_0_32px_rgba(34,211,238,0.75)] transform hover:-translate-y-0.5'
              }`}
            >
              {isCameraActive ? (
                <>
                  <Camera className="w-3.5 h-3.5 text-emerald-400 animate-pulse" />
                  <span className="font-mono">
                    {metrics.heartRate >= 35
                      ? `${metrics.heartRate} BPM`
                      : `Lock ${metrics.calibrationProgress ?? 0}%`}
                  </span>
                </>
              ) : (
                <>
                  <VideoOff className="w-3.5 h-3.5" />
                  <span>Camera</span>
                </>
              )}
            </button>

            <div className="flex items-center space-x-1.5 bg-slate-900/80 border border-cyan-500/20 hover:border-cyan-400/40 hover:shadow-[0_0_16px_rgba(34,211,238,0.18)] px-2.5 py-2 rounded-xl text-xs min-h-[40px] transition-all duration-250">
              <UserIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="hidden sm:inline font-medium text-slate-200 truncate max-w-[108px]">
                {currentUser.displayName || currentUser.email}
              </span>
              <button
                onClick={onSignOut}
                title="Sign Out"
                className="text-slate-400 hover:text-rose-300 pl-1 transition-colors duration-200 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Tablet Secondary Row (md only, hidden on mobile & lg+) */}
        <div className="hidden md:flex lg:hidden border-t border-cyan-500/15 px-4 py-2 overflow-x-auto scrollbar-none space-x-1.5">
          {desktopTabs.map((tab) => {
            const active = currentTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => handleSelectTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap transition-all duration-200 cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/45 shadow-[0_0_12px_rgba(34,211,238,0.2)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 hover:border-cyan-500/20 border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 glass-nav border-t grid grid-cols-5"
      >
        <button
          onClick={() => handleSelectTab('dashboard')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-all duration-200 ${
            currentTab === 'dashboard'
              ? 'text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)] font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span>Overview</span>
        </button>

        <button
          onClick={() => handleSelectTab('studio')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-all duration-200 ${
            currentTab === 'studio'
              ? 'text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)] font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Camera className="w-5 h-5" />
          <span>Studio</span>
        </button>

        <button
          onClick={() => handleSelectTab('wellbeing')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-all duration-200 ${
            currentTab === 'wellbeing'
              ? 'text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)] font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <HeartPulse className="w-5 h-5" />
          <span>Wellbeing</span>
        </button>

        <button
          onClick={() => handleSelectTab('game')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-all duration-200 ${
            currentTab === 'game'
              ? 'text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)] font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Gamepad2 className="w-5 h-5" />
          <span>Game</span>
        </button>

        <button
          onClick={() => setMoreOpen(!moreOpen)}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-all duration-200 ${
            moreOpen || isMoreActive
              ? 'text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.7)] font-semibold'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile "More" Bottom Sheet Drawer */}
      {moreOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full glass-panel rounded-t-2xl p-5 pb-8 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-widest text-slate-400">
                Workspaces & Tools
              </span>
              <button
                onClick={() => setMoreOpen(false)}
                className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {moreTabs.map((item) => {
                const Icon = item.icon;
                const active = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full min-h-[52px] flex items-center space-x-3.5 px-4 py-3 rounded-xl border text-left transition-colors ${
                      active
                        ? 'bg-cyan-500/10 border-cyan-500/40 text-white'
                        : 'bg-[#080B11] border-slate-800 text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <Icon className={`w-5 h-5 shrink-0 ${active ? 'text-cyan-400' : 'text-slate-400'}`} />
                    <div>
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block text-xs text-slate-400">{item.desc}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-3">
              <button
                onClick={() => {
                  setMoreOpen(false);
                  openTour();
                }}
                className="flex-1 min-h-[44px] flex items-center justify-center space-x-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-slate-200"
              >
                <HelpCircle className="w-4 h-4 text-cyan-400" />
                <span>Platform Guide</span>
              </button>

              <button
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                className="flex-1 min-h-[44px] flex items-center justify-center space-x-2 rounded-xl bg-slate-900 border border-slate-800 text-xs font-semibold text-rose-300"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
