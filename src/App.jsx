import React, { useState, useEffect } from 'react';
import './game-theme.css';
import RankUpModal from './components/RankUpModal';
import SeasonSetupModal from './components/SeasonSetupModal';
import FrontPage from './components/FrontPage';
import DashboardOverview from './components/DashboardOverview';
import BattleStatsReport from './components/BattleStatsReport';
import QuestionGenerator from './components/QuestionGenerator';
import ArenaModeSelect from './components/ArenaModeSelect';
import BossFight from './components/BossFight';
import DailyQuests from './components/DailyQuests';
import AcademicRecords from './components/AcademicRecords';
import LeaderboardTab from './components/LeaderboardTab';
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
  createDrill,
  deleteDrill,
  claimDailyQuest,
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
  Flame,
  Trophy,
  Crown,
  Settings,
  FolderPlus
} from 'lucide-react';

export function OfficialLogo({
  variant = 'full',
  size = 'md',
  className = '',
  imgClassName = ''
}) {
  const logoSrc = '/logo.png';

  const sizeClasses = {
    sm: 'h-9',
    md: 'h-11 md:h-12',
    lg: 'h-24 sm:h-28 md:h-32',
    xl: 'h-44 sm:h-52 md:h-56'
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

export const DEFAULT_SYSTEM_CONFIG = {
  tiers: [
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

const normalizeSubtopicBucketKey = (subtopic) => {
  const cleaned = String(subtopic ?? '').trim().toLowerCase();
  return cleaned || '__default__';
};

const cloneMaterialsArray = (items) => {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (item && typeof item === 'object' && !(item instanceof File)) {
      try {
        return structuredClone(item);
      } catch {
        return { ...item };
      }
    }
    return item;
  });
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

  const [systemConfig, setSystemConfig] = useState(DEFAULT_SYSTEM_CONFIG);
  const [adminViewMode, setAdminViewMode] = useState('admin');

  const [currentSeason, setCurrentSeason] = useState(null);
  const [archivedSeasons, setArchivedSeasons] = useState([]);
  const [showNewSeasonModal, setShowNewSeasonModal] = useState(false);

  const [registeredSubjects, setRegisteredSubjects] = useState([]);
  const [matchHistory, setMatchHistory] = useState([]);
  const [weaknesses, setWeaknesses] = useState([]);
  const [totalStars, setTotalStars] = useState(0);
  const [winStreak, setWinStreak] = useState(0);
  const [lossStreak, setLossStreak] = useState(0);

  const [preselectedSubject, setPreselectedSubject] = useState(null);
  const [replayDrillFile, setReplayDrillFile] = useState(null);
  const [rankUpData, setRankUpData] = useState(null);

  const [bossSession, setBossSession] = useState(null);
  const [selectedArenaMode, setSelectedArenaMode] = useState('classic');

  // Subject- and subtopic-keyed material cache preserved across Change Mode, Redo, and fresh raids
  const [materialsBySubject, setMaterialsBySubject] = useState({});

  const handleSaveSubjectMaterials = (subjectId, patch) => {
    if (!subjectId || !patch) return;

    setMaterialsBySubject((prev) => {
      const existingSubject = prev[subjectId] || {
        files: [],
        subtopics: [],
        selectedSubtopic: '',
        format: null,
        timerOn: null,
        savedFileNames: [],
        bySubtopic: {},
      };

      const targetSubtopic =
        patch.selectedSubtopic !== undefined
          ? patch.selectedSubtopic
          : patch.subtopic !== undefined
            ? patch.subtopic
            : existingSubject.selectedSubtopic;

      const bucketKey = normalizeSubtopicBucketKey(targetSubtopic);
      const existingBySubtopic = existingSubject.bySubtopic || {};
      const existingBucket = existingBySubtopic[bucketKey] || {
        files: [],
        savedFileNames: [],
        format: null,
        timerOn: null,
      };

      const nextBucketFiles =
        patch.files !== undefined
          ? cloneMaterialsArray(patch.files)
          : cloneMaterialsArray(existingBucket.files);

      const nextBucketSavedNames =
        patch.savedFileNames !== undefined
          ? [...patch.savedFileNames]
          : [...(existingBucket.savedFileNames || [])];

      const nextBySubtopic = {
        ...existingBySubtopic,
        [bucketKey]: {
          ...existingBucket,
          files: nextBucketFiles,
          savedFileNames: nextBucketSavedNames,
          format: patch.format !== undefined ? patch.format : existingBucket.format,
          timerOn: patch.timerOn !== undefined ? patch.timerOn : existingBucket.timerOn,
        },
      };

      return {
        ...prev,
        [subjectId]: {
          ...existingSubject,
          ...patch,
          selectedSubtopic: targetSubtopic,
          files: nextBucketFiles,
          savedFileNames: nextBucketSavedNames,
          bySubtopic: nextBySubtopic,
        },
      };
    });
  };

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
    { id: 'quests', label: 'Daily Quests', icon: Flame },
    { id: 'registration', label: 'Subject Folders', icon: FolderPlus },
    { id: 'generator', label: 'Question Generator', icon: Swords },
    { id: 'records', label: 'Academic Records', icon: Database },
    { id: 'leaderboard', label: 'Leaderboard', icon: Crown },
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
    apiLogout().catch(() => { });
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
    setPreselectedSubject(null);
    setReplayDrillFile(null);
    setBossSession(null);
    setSelectedArenaMode('classic');
    setMaterialsBySubject({});
    setTabHistory([]);
    setActiveTab('dashboard');
  };

  const handleCreateSeason = async ({ name, durationYears, durationMonths }) => {
    const created = await createSeason({ name, durationYears, durationMonths });
    setCurrentSeason(mapSeason(created));
    setTotalStars(0);
    setWinStreak(0);
    setLossStreak(0);
    setRegisteredSubjects([]);
    setMatchHistory([]);
    setWeaknesses([]);
    setPreselectedSubject(null);
    setReplayDrillFile(null);
    setBossSession(null);
    setSelectedArenaMode('classic');
    setMaterialsBySubject({});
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
    setMaterialsBySubject((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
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
    if (currentSeason) {
      const drills = await getDrills({ seasonId: currentSeason.id }).catch(() => null);
      if (drills) setMatchHistory(drills.map(mapDrill));
    }
  };

  const handleCompleteDrill = ({ result } = {}) => {
    if (result?.tierChanged) {
      setRankUpData({
        oldTier: result.oldTier,
        newTier: result.newTier,
        starsEarned: result.starDelta,
        totalStars: result.totalStars
      });
    }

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

  const handleAwardQuestStars = (rewardStars) => {
    const amount = Number(rewardStars || 0);
    if (!amount) return;
    setTotalStars((prev) => {
      const current = Number(prev || 0);
      const nextStars = Math.max(0, current + amount);
      const prevTier = getRankInfo(current, systemConfig.tiers).currentTier;
      const nextTier = getRankInfo(nextStars, systemConfig.tiers).currentTier;
      if (nextTier.name !== prevTier.name) {
        setRankUpData({
          oldTier: prevTier,
          newTier: nextTier,
          starsEarned: amount,
          totalStars: nextStars
        });
      }
      return nextStars;
    });
  };

  const handleClaimQuestRemote = async ({ questKey, questDate }) => {
    const res = await claimDailyQuest({ questKey, questDate });
    const prevStars = Number(totalStars || 0);
    const nextStars =
      typeof res?.totalStars === 'number'
        ? res.totalStars
        : Math.max(0, prevStars + Number(res?.starsAwarded || 0));

    setTotalStars(nextStars);

    const prevTier = getRankInfo(prevStars, systemConfig.tiers).currentTier;
    const nextTier = getRankInfo(nextStars, systemConfig.tiers).currentTier;
    if (res?.tierChanged || nextTier.name !== prevTier.name) {
      setRankUpData({
        oldTier: res?.oldTier || prevTier,
        newTier: res?.newTier || nextTier,
        starsEarned: res?.starsAwarded ?? Math.max(0, nextStars - prevStars),
        totalStars: nextStars
      });
    }
    return res;
  };

  const handleLaunchBossFight = (session) => {
    setBossSession(session);
    navigateToTab('boss-fight');
  };

  const handleGenerateNextBossDrill = async (prevSetup) => {
    const subjectId = prevSetup?.subjectId || bossSession?.subjectId;
    const subtopicValue = prevSetup?.subtopic || bossSession?.subtopic || 'Full Material Overview';
    const formatValue = prevSetup?.format || bossSession?.format || 'MCQ';
    const cachedEntry = materialsBySubject?.[subjectId];
    const bucketKey = normalizeSubtopicBucketKey(subtopicValue);
    const bucket = cachedEntry?.bySubtopic?.[bucketKey];
    const cachedFiles = Array.isArray(bucket?.files) && bucket.files.length > 0
      ? bucket.files
      : (Array.isArray(cachedEntry?.files) ? cachedEntry.files : []);
    const fileNames = cachedFiles.length > 0
      ? cachedFiles.map((f) => f.name)
      : (bucket?.savedFileNames || prevSetup?.fileNames || bossSession?.fileNames || []);

    const data = await createDrill({
      subjectId,
      subtopic: subtopicValue,
      format: formatValue,
      timerOn: true,
      mode: 'boss_fight',
      files: cachedFiles,
      redoDrillId: prevSetup?.drillId || bossSession?.drillId,
      keptPreviousFiles: cachedFiles.length === 0 ? fileNames : []
    });

    const resolvedDrillId = data?.drillId || data?.id;
    const nextSession = {
      drillId: resolvedDrillId,
      subjectId,
      subjectName: prevSetup?.subjectName || bossSession?.subjectName || 'Subject',
      subtopic: subtopicValue,
      fileName: fileNames.join(', '),
      fileNames,
      format: formatValue,
      mode: 'boss_fight',
      timerOn: true,
      countdownMinutes: prevSetup?.countdownMinutes ?? bossSession?.countdownMinutes ?? Math.max(1, Number(systemConfig.countdownMinutes) || 10),
      passTarget: prevSetup?.passTarget ?? bossSession?.passTarget ?? systemConfig.passTarget,
      bossStages: prevSetup?.bossStages ?? bossSession?.bossStages,
      questions: Array.isArray(data?.questions) ? data.questions : [],
      startedAt: Date.now()
    };

    setBossSession(nextSession);
  };

  const handleDeleteDrillFile = async (drillId) => {
    await deleteDrill(drillId);
    setMatchHistory((prev) => prev.filter((m) => m.id !== drillId));
    if (currentSeason) {
      const weak = await getWeaknesses(currentSeason.id).catch(() => []);
      setWeaknesses(weak);
    }
  };

  const navigateToTab = (nextTab, { clearReplay = false, clearPreselected = false } = {}) => {
    if (nextTab === activeTab) return;
    setTabHistory((prev) => [...prev, activeTab]);
    if (clearReplay) setReplayDrillFile(null);
    if (clearPreselected) setPreselectedSubject(null);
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

  const handleSelectBookForGenerator = (subjectFolder) => {
    setReplayDrillFile(null);
    setPreselectedSubject(subjectFolder);
    navigateToTab('mode-select');
  };

  const handleReplaySavedFile = (drillFile) => {
    setPreselectedSubject(null);
    const clonedDrill = drillFile
      ? {
        ...drillFile,
        id: drillFile.id,
        topic: drillFile.topic,
        subtopic: drillFile.subtopic,
        materialFiles: cloneMaterialsArray(drillFile.materialFiles || drillFile.materials || []),
      }
      : null;
    setReplayDrillFile(clonedDrill);
    navigateToTab('generator');
  };

  const handleSelectTab = (id) => {
    if (id === 'generator') {
      navigateToTab('mode-select', { clearReplay: true, clearPreselected: true });
      return;
    }
    navigateToTab(id, {
      clearReplay: id === 'generator',
      clearPreselected: id === 'generator'
    });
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

  if (isAdmin && adminViewMode === 'admin') {
    return (
      <AdminPanel
        currentUser={currentUser}
        systemConfig={systemConfig}
        onUpdateConfig={handleUpdateSystemConfig}
        onSwitchToStudent={() => {
          applyGuestDemo({ ...currentUser, isGuest: true });
          setAdminViewMode('student');
        }}
        onLogout={handleLogout}
      />
    );
  }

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
        activeTab={activeTab === 'mode-select' || activeTab === 'boss-fight' ? 'generator' : activeTab}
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
            onNavigate={(tab) => navigateToTab(tab === 'generator' ? 'mode-select' : tab)}
          />
        )}

        {activeTab === 'quests' && (
          <DailyQuests
            userId={currentUser?.id || 'default'}
            matchHistory={matchHistory}
            winStreak={winStreak}
            passTarget={systemConfig.passTarget}
            onAwardStars={handleAwardQuestStars}
            onClaimQuestRemote={isGuest ? undefined : handleClaimQuestRemote}
            onNavigate={(tab) => navigateToTab(tab === 'generator' ? 'mode-select' : tab)}
            isGuest={isGuest}
          />
        )}

        {activeTab === 'registration' && (
          <Registration
            registeredSubjects={registeredSubjects}
            matchHistory={matchHistory}
            passTarget={systemConfig.passTarget}
            onAddSubject={handleAddSubjectFolder}
            onDeleteSubject={handleDeleteSubjectFolder}
            onSelectBookForGenerator={handleSelectBookForGenerator}
            onNavigate={(tab) => navigateToTab(tab)}
          />
        )}

        {activeTab === 'mode-select' && (
          <ArenaModeSelect
            initialMode={selectedArenaMode}
            selectedSubject={preselectedSubject}
            onConfirm={(mode) => {
              setSelectedArenaMode(mode);
              navigateToTab('generator');
            }}
          />
        )}

        {activeTab === 'generator' && (
          <QuestionGenerator
            arenaMode={selectedArenaMode}
            rankInfo={rankInfo}
            registeredSubjects={registeredSubjects}
            preselectedSubject={preselectedSubject}
            onClearPreselectedSubject={() => setPreselectedSubject(null)}
            replayDrillFile={replayDrillFile}
            onClearReplay={() => setReplayDrillFile(null)}
            materialsBySubject={materialsBySubject}
            onSaveSubjectMaterials={handleSaveSubjectMaterials}
            onCompleteDrill={handleCompleteDrill}
            onLaunchBossFight={handleLaunchBossFight}
            onNavigate={(tab) => navigateToTab(tab)}
            isGuest={isGuest}
            defaultFormat={preferences.defaultFormat}
            defaultTimer={preferences.defaultTimer}
            countdownMinutes={systemConfig.countdownMinutes}
            passTarget={systemConfig.passTarget}
          />
        )}

        {activeTab === 'boss-fight' && (
          <BossFight
            session={bossSession}
            rankInfo={rankInfo}
            passTarget={systemConfig.passTarget}
            onCompleteDrill={handleCompleteDrill}
            onGenerateNextDrill={handleGenerateNextBossDrill}
            onRequestFreshQuestions={() => {
              setBossSession(null);
              navigateToTab('mode-select');
            }}
            onNavigate={(tab) => navigateToTab(tab)}
            onExit={() => handleGoBack()}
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

        {activeTab === 'leaderboard' && (
          <LeaderboardTab
            isGuest={isGuest}
            registeredSubjects={registeredSubjects}
            matchHistory={matchHistory}
            passTarget={systemConfig.passTarget}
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