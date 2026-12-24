// src/utils/dailyRewards.js

const STORAGE_PREFIX = 'clutchup_daily_v1';

export function getTodayKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function getYesterdayKey() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}

const DAILY_QUEST_POOL = [
    {
        id: 'pass_any_drill',
        title: 'Arena Warm-Up',
        description: 'Complete 1 drill meeting the pass target',
        rewardLabel: '+1 Daily Bonus',
        check: (ctx) => ctx.passed,
    },
    {
        id: 'high_accuracy_80',
        title: 'Sharp Precision',
        description: 'Score 80% or higher on a drill',
        rewardLabel: '+1 Daily Bonus',
        check: (ctx) => Number(ctx.score) >= 80,
    },
    {
        id: 'full_clear_100',
        title: 'Flawless Run',
        description: 'Score 100% on any drill',
        rewardLabel: '+1 Daily Bonus',
        check: (ctx) => Number(ctx.score) === 100,
    },
    {
        id: 'speed_finish',
        title: 'Rapid Execution',
        description: 'Finish a drill in under 2 minutes',
        rewardLabel: '+1 Daily Bonus',
        check: (ctx) => ctx.passed && Number(ctx.timeSpentSeconds) > 0 && Number(ctx.timeSpentSeconds) <= 120,
    },
];

export function getDailyQuestForDate(dateKey = getTodayKey()) {
    let hash = 0;
    for (let i = 0; i < dateKey.length; i += 1) {
        hash = (hash * 31 + dateKey.charCodeAt(i)) % 100000;
    }
    return DAILY_QUEST_POOL[hash % DAILY_QUEST_POOL.length];
}

export function loadDailyState(userKey = 'default') {
    const storageKey = `${STORAGE_PREFIX}_${userKey}`;
    const today = getTodayKey();
    const yesterday = getYesterdayKey();
    const quest = getDailyQuestForDate(today);

    const fallback = {
        loginStreak: 1,
        lastLoginDate: today,
        claimedToday: false,
        questDate: today,
        questId: quest.id,
        questCompleted: false,
        questClaimed: false,
    };

    try {
        const raw = localStorage.getItem(storageKey);
        if (!raw) {
            localStorage.setItem(storageKey, JSON.stringify(fallback));
            return { state: fallback, quest, storageKey };
        }
        const parsed = JSON.parse(raw);

        let nextStreak = Number(parsed.loginStreak) || 1;
        if (parsed.lastLoginDate === today) {
            // Same day
        } else if (parsed.lastLoginDate === yesterday) {
            nextStreak += 1;
        } else {
            nextStreak = 1;
        }

        const isSameQuestDay = parsed.questDate === today && parsed.questId === quest.id;

        const normalized = {
            loginStreak: nextStreak,
            lastLoginDate: today,
            claimedToday: parsed.lastLoginDate === today ? Boolean(parsed.claimedToday) : false,
            questDate: today,
            questId: quest.id,
            questCompleted: isSameQuestDay ? Boolean(parsed.questCompleted) : false,
            questClaimed: isSameQuestDay ? Boolean(parsed.questClaimed) : false,
        };

        localStorage.setItem(storageKey, JSON.stringify(normalized));
        return { state: normalized, quest, storageKey };
    } catch {
        return { state: fallback, quest, storageKey };
    }
}

export function saveDailyState(storageKey, nextState) {
    try {
        localStorage.setItem(storageKey, JSON.stringify(nextState));
    } catch {
        // ignore storage quota errors
    }
}

export function evaluateClutchBadge({
    score = 0,
    passTarget = 60,
    timeSpentSeconds = 0,
    timerOn = false,
    countdownMinutes = 5,
}) {
    const numericScore = Number(score) || 0;
    const limitSeconds = Math.max(1, Number(countdownMinutes) || 5) * 60;
    const underTwoMins = timeSpentSeconds > 0 && timeSpentSeconds <= 120;
    const beatHalfClock = timerOn && timeSpentSeconds > 0 && timeSpentSeconds <= limitSeconds * 0.5;

    if (numericScore === 100 && underTwoMins) {
        return {
            id: 'apex_clutch',
            label: 'APEX CLUTCH',
            reason: '100% score in under 2 minutes',
            accent: 'from-[#F5D78E] via-[#E5C98F] to-[#D8B878] text-[#09152E] border-[#FFF1C2]',
        };
    }

    if (numericScore === 100) {
        return {
            id: 'flawless_clutch',
            label: 'FLAWLESS CLUTCH',
            reason: '100% clean sweep',
            accent: 'from-[#F5D78E] to-[#D8B878] text-[#09152E] border-[#FFF1C2]',
        };
    }

    if (numericScore >= Math.max(passTarget, 80) && (beatHalfClock || underTwoMins)) {
        return {
            id: 'speed_clutch',
            label: 'SPEED CLUTCH',
            reason: beatHalfClock ? 'Finished with 50%+ clock left' : 'High accuracy under 2m',
            accent: 'from-amber-400 to-orange-500 text-[#09152E] border-amber-200',
        };
    }

    if (numericScore >= passTarget) {
        return {
            id: 'arena_clutch',
            label: 'CLUTCH CLEAR',
            reason: `Cleared ${passTarget}% pass target`,
            accent: 'from-[#2D4B94] to-[#1A2F63] text-[#F5D78E] border-[#D8B878]',
        };
    }

    return null;
}