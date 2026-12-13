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
            className="flex items-center space-x-2.5 text-left shrink-0 focus:outline-none"
          >
            <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center">
              <HeartPulse className="w-4 h-4 md:w-5 md:h-5 text-cyan-400" />
            </div>
            <span className="font-bold text-base md:text-lg tracking-tight text-white">
              SmartSpectra
            </span>
          </button>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center space-x-1">
            {desktopTabs.map((tab) => {
              const active = currentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-slate-800 text-white border border-slate-700'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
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
              className="hidden sm:flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 transition-colors"
              title="Platform Guide"
            >
              <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
              <span className="hidden xl:inline">Guide</span>
            </button>

            <button
              onClick={toggleCamera}
              className={`min-h-[40px] flex items-center space-x-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors border ${
                isCameraActive
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/25'
                  : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 border-cyan-400'
              }`}
            >
              {isCameraActive ? (
                <>
                  <Camera className="w-3.5 h-3.5 text-emerald-400" />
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

            <div className="flex items-center space-x-1.5 bg-slate-900 border border-slate-800 px-2.5 py-2 rounded-xl text-xs min-h-[40px]">
              <UserIcon className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span className="hidden sm:inline font-medium text-slate-200 truncate max-w-[108px]">
                {currentUser.displayName || currentUser.email}
              </span>
              <button
                onClick={onSignOut}
                title="Sign Out"
                className="text-slate-400 hover:text-white pl-1"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Tablet Secondary Row (md only, hidden on mobile & lg+) */}
        <div className="hidden md:flex lg:hidden border-t border-slate-800/80 px-4 py-1.5 overflow-x-auto scrollbar-none space-x-1">
          {desktopTabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => handleSelectTab(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap ${
                currentTab === tab.id
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (< md) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 glass-nav border-t grid grid-cols-5"
      >
        <button
          onClick={() => handleSelectTab('dashboard')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-colors ${
            currentTab === 'dashboard' ? 'text-cyan-400' : 'text-slate-400'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span>Overview</span>
        </button>

        <button
          onClick={() => handleSelectTab('studio')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-colors ${
            currentTab === 'studio' ? 'text-cyan-400' : 'text-slate-400'
          }`}
        >
          <Camera className="w-5 h-5" />
          <span>Studio</span>
        </button>

        <button
          onClick={() => handleSelectTab('wellbeing')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-colors ${
            currentTab === 'wellbeing' ? 'text-cyan-400' : 'text-slate-400'
          }`}
        >
          <HeartPulse className="w-5 h-5" />
          <span>Wellbeing</span>
        </button>

        <button
          onClick={() => handleSelectTab('game')}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-colors ${
            currentTab === 'game' ? 'text-cyan-400' : 'text-slate-400'
          }`}
        >
          <Gamepad2 className="w-5 h-5" />
          <span>Game</span>
        </button>

        <button
          onClick={() => setMoreOpen(!moreOpen)}
          className={`flex flex-col items-center justify-center space-y-1 text-[11px] font-medium transition-colors ${
            moreOpen || isMoreActive ? 'text-cyan-400' : 'text-slate-400'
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
