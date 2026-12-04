import React, { useState, useEffect } from 'react';
import './game-theme.css';
import RankUpModal from './components/RankUpModal';
import SeasonSetupModal from './components/SeasonSetupModal';
import FrontPage from './components/FrontPage';
import DashboardOverview from './components/DashboardOverview';
import BattleStatsReport from './components/BattleStatsReport';
import QuestionGenerator from './components/QuestionGenerator';
import AcademicRecords from './components/AcademicRecords';
import SettingsTab from './components/SettingsTab';
import Registration from './components/Registration';
import GameShell from './components/GameShell';
import AdminPanel from './components/AdminPanel';
import {
  getMe,
  getConfig,
  getCurrentSeason,
  getArchivedSeasons,
  getSubjects,
  getDrills,
  getWeaknesses,
  createSeason,
  updateSeason,
  deleteSeason,
  createSubject,
  updateSubject,
  deleteSubject,
  deleteDrill,
  logout as apiLogout,
} from './api/endpoints';
import { mapSeason, mapSubject, mapArchivedSeason, mapDrill } from './api/mappers';
import { decorateTiers } from './api/tiers';
import { DEMO_SUBJECT_FOLDERS, DEMO_DRILL_FILES } from './api/demoData';
import { getToken, clearToken, setUnauthorizedHandler } from './api/session';
import {
  LayoutDashboard,
  Database,
  Swords,
  Trophy,
  Settings,
  FolderPlus
} from 'lucide-react';

export function OfficialLogo({
  variant = 'full',
  size = 'md',
  className = '',
  imgClassName = ''
}) {
  const logoSrc = '/logo.png'; // Place your renamed logo inside public/logo.png

  const sizeClasses = {
    sm: 'h-9',
    md: 'h-11 md:h-12',         // Compact size for GameShell & AdminPanel HUD
    lg: 'h-24 sm:h-28 md:h-32', // Large size for Front Page
    xl: 'h-44 sm:h-52 md:h-56'  // Extra-large centerpiece for Loading Screen
  };

  if (variant === 'icon-only') {
    return (
      <div className={`relative overflow-hidden w-10 h-10 ${className}`}>
        <img
          src={logoSrc}
          alt="ClutchUp Arena Icon"
          className="w-full h-full object-contain"
          style={{ imageRendering: '-webkit-optimize-contrast' }}
        />
      </div>
    );
  }

  return (
    <div className={`flex items-center justify-center ${className}`}>
      <img
        src={logoSrc}
        alt="ClutchUp Arena Logo"
        className={`${sizeClasses[size] || sizeClasses.md} w-auto object-contain drop-shadow-[0_8px_20px_rgba(216,184,120,0.3)] ${imgClassName}`}
        style={{ imageRendering: '-webkit-optimize-contrast' }}
      />
    </div>
  );
}

export function RankCrest({ tierName = 'Warrior', size = 'md' }) {
  const [imgError, setImgError] = useState(false);

  const sizes = {
    sm: 'w-12 h-12',
    md: 'w-16 h-16',
    lg: 'w-24 h-24',
    xl: 'w-32 h-32 md:w-36 md:h-36'
  };

  const rankImages = {
    Warrior: '/ranks/warrior.png',
    Elite: '/ranks/elite.png',
    Master: '/ranks/master.png',
    Grandmaster: '/ranks/grandmaster.png',
    Epic: '/ranks/epic.png',
    Legend: '/ranks/legend.png',
    Mythic: '/ranks/mythic.png',
  };

  useEffect(() => {
    setImgError(false);
  }, [tierName]);

  const imgSrc = rankImages[tierName] || rankImages.Warrior;

  return (
    <div
      className={`${sizes[size]} flex items-center justify-center shrink-0 select-none relative`}
      title={`${tierName} Rank`}
    >
      {!imgError ? (
        <img
          src={imgSrc}
          alt={`${tierName} Rank Crest`}
          onError={() => setImgError(true)}
          draggable={false}
          decoding="async"
          style={{
            imageRendering: '-webkit-optimize-contrast',
            WebkitBackfaceVisibility: 'hidden',
            backfaceVisibility: 'hidden',
            transform: 'translateZ(0)'
          }}
          className="w-full h-full object-contain drop-shadow-[0_6px_12px_rgba(15,23,42,0.18)] transition-transform duration-300 hover:scale-105"
        />
      ) : (
        <div className="w-full h-full rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white font-black text-base flex items-center justify-center shadow-md border border-blue-400/40">
          {tierName.slice(0, 2).toUpperCase()}
        </div>
      )}
    </div>
  );
}

// Default system rules. The server config replaces these after login; this stays only as the
// pre-login fallback (marketing cards) and as the documented defaults for "Reset Defaults" (F-D9).
export const DEFAULT_SYSTEM_CONFIG = {  tiers: [
    { name: 'Warrior', accent: 'text-amber-800', badgeBg: 'bg-amber-100 border-amber-300', min: 0 },
    { name: 'Elite', accent: 'text-slate-700', badgeBg: 'bg-slate-100 border-slate-300', min: 15 },
    { name: 'Master', accent: 'text-amber-700', badgeBg: 'bg-amber-50 border-amber-300', min: 30 },
    { name: 'Grandmaster', accent: 'text-sky-700', badgeBg: 'bg-sky-50 border-sky-300', min: 45 },
    { name: 'Epic', accent: 'text-emerald-700', badgeBg: 'bg-emerald-50 border-emerald-300', min: 60 },
    { name: 'Legend', accent: 'text-orange-700', badgeBg: 'bg-orange-50 border-orange-300', min: 75 },
    { name: 'Mythic', accent: 'text-purple-700', badgeBg: 'bg-purple-50 border-purple-300', min: 100 }
  ],
  passTarget: 60,
  winStreakTrigger: 5,
  lossStreakTrigger: 2,
  minQuestions: 10,
  countdownMinutes: 5,
  announcement: '',
  maintenanceMode: false
};

const getRankInfo = (stars, tiers = DEFAULT_SYSTEM_CONFIG.tiers) => {
  let currentTier = tiers[0];
  let nextTier = tiers[1];
  for (let i = 0; i < tiers.length; i++) {
    if (stars >= tiers[i].min) {
      currentTier = tiers[i];
      nextTier = tiers[i + 1] || null;
    }
  }

  const starsInTier = stars - currentTier.min;
  const starsNeeded = nextTier ? nextTier.min - currentTier.min : 0;
  const progressPct = nextTier
    ? Math.min(100, Math.round((starsInTier / starsNeeded) * 100))
    : 100;

  return {
    currentTier,
    nextTier,
    starsInTier,
    starsNeeded,
    progressPct,
    totalStars: stars,
    allTiers: tiers
  };
};

export const getSeasonDurationParts = (season) => {
  if (!season) return { years: 0, months: 0 };
  if (season.durationYears !== undefined || season.durationMonths !== undefined) {
    return {
      years: Number(season.durationYears) || 0,
      months: Number(season.durationMonths) || 0
    };
  }
  const val = Number(season.durationValue) || 0;
  if (season.durationUnit === 'Years') return { years: val, months: 0 };
  return { years: 0, months: val };
};

export const formatSeasonDuration = (season) => {
  const { years, months } = getSeasonDurationParts(season);
  const parts = [];
  if (years > 0) parts.push(`${years} ${years === 1 ? 'Year' : 'Years'}`);
  if (months > 0) parts.push(`${months} ${months === 1 ? 'Month' : 'Months'}`);
  return parts.length > 0 ? parts.join(' ') : '0 Months';
};

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [sessionChecking, setSessionChecking] = useState(false);
  const [dashboardReady, setDashboardReady] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [preferences, setPreferences] = useState({
    defaultFormat: 'MCQ', defaultTimer: true, dailyReminder: true,
  });
  const [activeTab, setActiveTab] = useState('dashboard');
  const [tabHistory, setTabHistory] = useState([]);

  // Admin System Config & Mode
  const [systemConfig, setSystemConfig] = useState(DEFAULT_SYSTEM_CONFIG);
  const [adminViewMode, setAdminViewMode] = useState('admin'); // 'admin' | 'student'

  // Core Data + Season System
  const [currentSeason, setCurrentSeason] = useState(null);
  const [archivedSeasons, setArchivedSeasons] = useState([]);
  const [showNewSeasonModal, setShowNewSeasonModal] = useState(false);

  const [registeredSubjects, setRegisteredSubjects] = useState([]);
  const [matchHistory, setMatchHistory] = useState([]);
  const [weaknesses, setWeaknesses] = useState([]);
  const [totalStars, setTotalStars] = useState(0);
  const [winStreak, setWinStreak] = useState(0);   // Consecutive 3-star (100%) drills
  const [lossStreak, setLossStreak] = useState(0); // Consecutive 0-star (<passTarget) drills

  const [replayDrillFile, setReplayDrillFile] = useState(null);
  const [rankUpData, setRankUpData] = useState(null);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setIsAuthenticated(false);
      setCurrentUser(null);
      setDashboardReady(false);
    });

    if (!getToken()) return undefined;

    let cancelled = false;
    setSessionChecking(true);
    loadRemoteProgress()
      .then((me) => {
        if (cancelled) return;
        if (me.user.isGuest) {
          applyGuestDemo(me.user);
        } else {
          setCurrentUser(me.user);
        }
        setIsAuthenticated(true);
        setDashboardReady(true);
      })
      .catch(() => {
        if (!cancelled) clearToken();
      })
      .finally(() => {
        if (!cancelled) setSessionChecking(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateSystemConfig = (nextConfig) => {
    setSystemConfig(nextConfig);
  };

  // Rebuilds the whole progress object from the API in the shapes the components already use.
  // getMe is critical (throws -> session invalid); the rest degrade to empty defaults.
  const loadRemoteProgress = async () => {
    const me = await getMe();
    const [config, season, subjects, archived] = await Promise.all([
      getConfig().catch(() => null),
      getCurrentSeason().catch(() => null),
      getSubjects().catch(() => []),
      getArchivedSeasons().catch(() => []),
    ]);

    setTotalStars(me.totalStars ?? 0);
    setWinStreak(me.winStreak ?? 0);
    setLossStreak(me.lossStreak ?? 0);
    setPreferences({
      defaultFormat: me.defaultFormat === 'FILL_BLANK' ? 'Fill-in-the-Blank' : 'MCQ',
      defaultTimer: me.defaultTimer !== false,
      dailyReminder: me.dailyReminder !== false,
    });

    if (config) {
      setSystemConfig({ ...config, tiers: decorateTiers(config.tiers || []) });
    }

    const mappedSeason = mapSeason(season);
    setCurrentSeason(mappedSeason);
    setRegisteredSubjects((subjects || []).map(mapSubject));
    setArchivedSeasons((archived || []).map(mapArchivedSeason));

    if (mappedSeason) {
      const [drills, weak] = await Promise.all([
        getDrills({ seasonId: mappedSeason.id }).catch(() => []),
        getWeaknesses(mappedSeason.id).catch(() => []),
      ]);
      setMatchHistory(drills.map(mapDrill));
      setWeaknesses(weak);
    } else {
      setMatchHistory([]);
      setWeaknesses([]);
    }

    return me;
  };

  const rankInfo = getRankInfo(totalStars, systemConfig.tiers);

  const menuItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'registration', label: 'Subject Folders', icon: FolderPlus },
    { id: 'generator', label: 'Question Generator', icon: Swords },
    { id: 'records', label: 'Academic Records', icon: Database },
    { id: 'stats', label: 'Progress & Rank Report', icon: Trophy },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const applyGuestDemo = (userData) => {
    const today = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
    setCurrentUser(userData);
    setTotalStars(14);
    setWinStreak(0);
    setLossStreak(0);
    setMatchHistory(DEMO_DRILL_FILES);
    setRegisteredSubjects(DEMO_SUBJECT_FOLDERS);
    setArchivedSeasons([]);
    // Guests get a temporary season with the read-only sample dataset (F-D1).
    setCurrentSeason({
      id: 'SEASON-GUEST',
      name: 'Guest Session',
      durationYears: 0,
      durationMonths: 1,
      createdAt: today
    });
  };

  const handleEnterApp = async (userData) => {
    if (systemConfig.maintenanceMode && userData.role !== 'admin') {
      return;
    }

    setAdminViewMode('admin');
    setTabHistory([]);
    setDashboardReady(false);

    if (userData.isGuest) {
      applyGuestDemo(userData);
      setActiveTab('dashboard');
      setIsAuthenticated(true);
      setDashboardReady(true);
      return;
    }

    setIsAuthenticating(true);
    try {
      const me = await loadRemoteProgress();
      setCurrentUser(me.user);
      setActiveTab('dashboard');
      setIsAuthenticated(true);
      setDashboardReady(true);
    } catch {
      clearToken();
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleLogout = () => {
    apiLogout().catch(() => {});
    clearToken();
    setDashboardReady(false);
    setIsAuthenticated(false);
    setCurrentUser(null);
    setAdminViewMode('admin');
    setTotalStars(0);
    setWinStreak(0);
    setLossStreak(0);
    setMatchHistory([]);
    setRegisteredSubjects([]);
    setCurrentSeason(null);
    setArchivedSeasons([]);
    setShowNewSeasonModal(false);
    setReplayDrillFile(null);
    setTabHistory([]);
    setActiveTab('dashboard');
  };

  // Create initial season OR archive current season & reset everything for a new one (server-side).
  const handleCreateSeason = async ({ name, durationYears, durationMonths }) => {
    const created = await createSeason({ name, durationYears, durationMonths });
    setCurrentSeason(mapSeason(created));
    setTotalStars(0);
    setWinStreak(0);
    setLossStreak(0);
    setRegisteredSubjects([]);
    setMatchHistory([]);
    setWeaknesses([]);
    setReplayDrillFile(null);
    setTabHistory([]);
    setShowNewSeasonModal(false);
    const archived = await getArchivedSeasons().catch(() => []);
    setArchivedSeasons(archived.map(mapArchivedSeason));
  };

  const handleUpdateSeason = async ({ name, durationYears, durationMonths }) => {
    const trimmed = name.trim();
    const years = Math.max(0, Number(durationYears) || 0);
    const months = Math.max(0, Number(durationMonths) || 0);
    if (!trimmed || (years === 0 && months === 0) || !currentSeason) return;

    const updated = await updateSeason(currentSeason.id, {
      name: trimmed,
      durationYears: years,
      durationMonths: months
    });
    setCurrentSeason(mapSeason(updated));
  };

  const handleDeleteArchivedSeason = async (seasonId) => {
    await deleteSeason(seasonId);
    setArchivedSeasons((prev) => prev.filter((s) => s.id !== seasonId));
  };

  const handleAddSubjectFolder = async (name, creditHours) => {
    const created = await createSubject({ name, creditHours: creditHours ?? null });
    setRegisteredSubjects((prev) => [...prev, mapSubject(created)]);
  };

  const handleDeleteSubjectFolder = async (id) => {
    const targetFolder = registeredSubjects.find((s) => s.id === id);
    await deleteSubject(id);
    setRegisteredSubjects((prev) => prev.filter((s) => s.id !== id));
    if (targetFolder) {
      setMatchHistory((prev) =>
        prev.filter((m) => m.topic.trim().toLowerCase() !== targetFolder.name.trim().toLowerCase())
      );
    }
    if (currentSeason) {
      const weak = await getWeaknesses(currentSeason.id).catch(() => []);
      setWeaknesses(weak);
    }
  };

  const handleRenameSubjectFolder = async (id, newName) => {
    const trimmedName = newName.trim();
    if (!trimmedName) return;

    const updated = await updateSubject(id, { name: trimmedName });
    setRegisteredSubjects((prev) =>
      prev.map((s) => (s.id === id ? mapSubject(updated) : s))
    );
    // Drills link by subject id on the server; refetch so `topic` stays correct.
    if (currentSeason) {
      const drills = await getDrills({ seasonId: currentSeason.id }).catch(() => null);
      if (drills) setMatchHistory(drills.map(mapDrill));
    }
  };

  const handleCompleteDrill = ({ result }) => {
    if (result.tierChanged) {
      setRankUpData({
        oldTier: result.oldTier,
        newTier: result.newTier,
        starsEarned: result.starDelta,
        totalStars: result.totalStars
      });
    }

    // The server is the source of truth: refresh stars, streaks, history and weaknesses.
    Promise.all([
      getMe().catch(() => null),
      currentSeason ? getDrills({ seasonId: currentSeason.id }).catch(() => null) : Promise.resolve(null),
      currentSeason ? getWeaknesses(currentSeason.id).catch(() => null) : Promise.resolve(null)
    ]).then(([me, drills, weak]) => {
      if (me) {
        setTotalStars(me.totalStars ?? 0);
        setWinStreak(me.winStreak ?? 0);
        setLossStreak(me.lossStreak ?? 0);
      }
      if (drills) setMatchHistory(drills.map(mapDrill));
      if (weak) setWeaknesses(weak);
    });
  };

  const handleDeleteDrillFile = async (drillId) => {
    await deleteDrill(drillId);
    setMatchHistory((prev) => prev.filter((m) => m.id !== drillId));
    if (currentSeason) {
      const weak = await getWeaknesses(currentSeason.id).catch(() => []);
      setWeaknesses(weak);
    }
  };

  // Navigation History Controls
  const navigateToTab = (nextTab, { clearReplay = false } = {}) => {
    if (nextTab === activeTab) return;
    setTabHistory((prev) => [...prev, activeTab]);
    if (clearReplay) setReplayDrillFile(null);
    setActiveTab(nextTab);
  };

  const handleGoBack = () => {
    if (tabHistory.length > 0) {
      const previousTab = tabHistory[tabHistory.length - 1];
      setTabHistory((prev) => prev.slice(0, -1));
      setReplayDrillFile(null);
      setActiveTab(previousTab);
    } else if (activeTab !== 'dashboard') {
      setReplayDrillFile(null);
      setActiveTab('dashboard');
    }
  };

  const handleReplaySavedFile = (drillFile) => {
    setReplayDrillFile(drillFile);
    navigateToTab('generator');
  };

  const handleSelectTab = (id) => {
    navigateToTab(id, { clearReplay: id === 'generator' });
  };

  if (!isAuthenticated) {
    return (
      <div className="relative min-h-screen bg-[#09152E] overflow-hidden">
        <FrontPage onEnterApp={handleEnterApp} systemConfig={systemConfig} />

        {(isAuthenticating || sessionChecking) && (
          <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#09152E]/95 backdrop-blur-md p-4">
            <div className="rounded-3xl bg-[#0D1F44]/90 border border-[#D8B878]/30 shadow-2xl flex flex-col items-center px-10 py-10 max-w-md w-full text-center">
              <div className="animate-pulse mb-3">
                <OfficialLogo variant="full" size="xl" />
              </div>
              <div className="mt-2 text-lg font-black text-[#FAF6EE] tracking-wide">
                Welcome, {currentUser?.name || 'Student'}
              </div>
              <div className="text-xs text-[#A9B8D6] mt-1 px-4 leading-relaxed">
                {currentUser?.role === 'admin'
                  ? 'Loading Admin Control Plane...'
                  : currentUser?.isGuest
                    ? 'Preparing your temporary arena...'
                    : `Loading your ${rankInfo.currentTier.name} rank & files...`}
              </div>

              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D8B878] mt-4 block animate-pulse">
                Connecting to the Arena...
              </span>
            </div>
          </div>
        )}
      </div>
    );
  }

  const isGuest = Boolean(currentUser?.isGuest);
  const isAdmin = currentUser?.role === 'admin';

  // Admin Control Plane View
  if (isAdmin && adminViewMode === 'admin') {
    return (
      <AdminPanel
        currentUser={currentUser}
        systemConfig={systemConfig}
        onUpdateConfig={handleUpdateSystemConfig}
        onSwitchToStudent={() => {
          // F-D7: the preview is a read-only demo, like Guest mode; no student API calls.
          applyGuestDemo({ ...currentUser, isGuest: true });
          setAdminViewMode('student');
        }}
        onLogout={handleLogout}
      />
    );
  }

  // Dedicated Season Setup step right after Sign In / Sign Up
  if (!isGuest && !currentSeason) {
    return (
      <div className="min-h-screen bg-[#09152E]">
        <SeasonSetupModal
          mode="onboarding"
          onCreateSeason={handleCreateSeason}
        />
      </div>
    );
  }

  return (
    <>
      <GameShell
        menuItems={menuItems}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        canGoBack={tabHistory.length > 0 || activeTab !== 'dashboard'}
        onGoBack={handleGoBack}
        currentUser={currentUser}
        isGuest={isGuest}
        dashboardReady={dashboardReady}
        onLogout={handleLogout}
        systemConfig={systemConfig}
        isAdminPreview={isAdmin}
        onReturnToAdmin={() => setAdminViewMode('admin')}
      >
        {activeTab === 'dashboard' && (
          <DashboardOverview
            user={currentUser}
            rankInfo={rankInfo}
            matchHistory={matchHistory}
            currentSeason={currentSeason}
            passTarget={systemConfig.passTarget}
            weakTopics={weaknesses.map((w) => w.topic).filter((t, i, arr) => arr.indexOf(t) === i)}
            onUpdateSeason={handleUpdateSeason}
            onStartNewSeason={() => setShowNewSeasonModal(true)}
            onNavigate={(tab) => navigateToTab(tab)}
          />
        )}

        {activeTab === 'registration' && (
          <Registration
            registeredSubjects={registeredSubjects}
            matchHistory={matchHistory}
            passTarget={systemConfig.passTarget}
            onAddSubject={handleAddSubjectFolder}
            onDeleteSubject={handleDeleteSubjectFolder}
            onNavigate={(tab) => navigateToTab(tab)}
          />
        )}

        {activeTab === 'generator' && (
          <QuestionGenerator
            rankInfo={rankInfo}
            registeredSubjects={registeredSubjects}
            replayDrillFile={replayDrillFile}
            onClearReplay={() => setReplayDrillFile(null)}
            onCompleteDrill={handleCompleteDrill}
            onNavigate={(tab) => navigateToTab(tab)}
            isGuest={isGuest}
            defaultFormat={preferences.defaultFormat}
            defaultTimer={preferences.defaultTimer}
            countdownMinutes={systemConfig.countdownMinutes}
            passTarget={systemConfig.passTarget}
          />
        )}

        {activeTab === 'records' && (
          <AcademicRecords
            registeredSubjects={registeredSubjects}
            matchHistory={matchHistory}
            passTarget={systemConfig.passTarget}
            onReplayDrillFile={handleReplaySavedFile}
            onDeleteDrillFile={handleDeleteDrillFile}
            onDeleteSubjectFolder={handleDeleteSubjectFolder}
            onRenameSubjectFolder={handleRenameSubjectFolder}
            onNavigate={(tab) => navigateToTab(tab)}
          />
        )}

        {activeTab === 'stats' && (
          <BattleStatsReport
            rankInfo={rankInfo}
            matchHistory={matchHistory}
            currentSeason={currentSeason}
            archivedSeasons={archivedSeasons}
            passTarget={systemConfig.passTarget}
            onDeleteArchivedSeason={handleDeleteArchivedSeason}
            onNavigate={(tab) => navigateToTab(tab)}
            onReplayDrillFile={handleReplaySavedFile}
            onDeleteDrillFile={handleDeleteDrillFile}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsTab
            user={currentUser}
            isGuest={isGuest}
            preferences={preferences}
            onPreferencesSaved={setPreferences}
            onRequireSignIn={handleLogout}
            onNavigate={(tab) => navigateToTab(tab)}
            onProfileUpdated={(user) =>
              setCurrentUser((prev) => ({ ...prev, name: user.name, email: user.email }))
            }
          />
        )}
      </GameShell>

      {/* Start New Season Modal (triggered from Dashboard) */}
      {currentSeason && showNewSeasonModal && (
        <SeasonSetupModal
          mode="new-season"
          currentSeason={currentSeason}
          onCreateSeason={handleCreateSeason}
          onClose={() => setShowNewSeasonModal(false)}
        />
      )}

      <RankUpModal
        rankUpData={rankUpData}
        onClose={() => setRankUpData(null)}
      />
    </>
  );
}