// src/utils/cosmetics.js

export const COSMETIC_REWARDS = [
    {
        id: 'default',
        title: 'Challenger',
        milestone: 'Starting Rank',
        borderClass: 'border-[#D8B878]/60 shadow-[0_0_12px_rgba(216,184,120,0.2)]',
        badgeClass: 'bg-[#09152E] text-[#D8B878] border-[#D8B878]/40',
        glowColor: 'rgba(216,184,120,0.25)',
        checkUnlocked: () => true,
    },
    {
        id: 'night_owl',
        title: 'NIGHT OWL',
        milestone: 'Complete a drill after 11 PM',
        borderClass: 'border-indigo-400 shadow-[0_0_18px_rgba(129,140,248,0.55)] ring-2 ring-indigo-400/35',
        badgeClass: 'bg-indigo-950/90 text-indigo-200 border-indigo-400/60',
        glowColor: 'rgba(129,140,248,0.45)',
        checkUnlocked: (history = []) =>
            history.some((m) => {
                const raw = m.createdAt || m.created_at || m.timestamp || m.date;
                if (!raw) return false;
                const hour = new Date(raw).getHours();
                return !Number.isNaN(hour) && (hour >= 23 || hour < 4);
            }),
    },
    {
        id: 'perfectionist',
        title: 'PERFECTIONIST',
        milestone: '5x 100% Drills',
        borderClass: 'border-[#F5D78E] shadow-[0_0_22px_rgba(245,215,142,0.65)] ring-2 ring-[#F5D78E]/50',
        badgeClass: 'bg-gradient-to-r from-[#3b2f16] via-[#5c471d] to-[#3b2f16] text-[#F5D78E] border-[#F5D78E]/75',
        glowColor: 'rgba(245,215,142,0.5)',
        checkUnlocked: (history = []) =>
            history.filter((m) => Number(m.score) === 100).length >= 5,
    },
    {
        id: 'comeback_king',
        title: 'COMEBACK KING',
        milestone: 'Weak Topic to 80%+',
        borderClass: 'border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.55)] ring-2 ring-orange-400/40',
        badgeClass: 'bg-gradient-to-r from-[#3f1d14] via-[#5e2919] to-[#3f1d14] text-amber-200 border-amber-400/70',
        glowColor: 'rgba(245,158,11,0.45)',
        checkUnlocked: (history = [], passTarget = 60) => {
            const hadWeakByTopic = new Set();
            // Sort oldest -> newest so we detect a weak score followed by an 80%+ comeback
            const ordered = [...history].reverse();
            for (const m of ordered) {
                const topic = (m.topic || '').trim().toLowerCase();
                if (!topic) continue;
                const score = Number(m.score ?? 0);
                if (score < passTarget) {
                    hadWeakByTopic.add(topic);
                } else if (score >= 80 && hadWeakByTopic.has(topic)) {
                    return true;
                }
            }
            return false;
        },
    },
    {
        id: 'arena_veteran',
        title: 'ARENA VETERAN',
        milestone: 'Complete 20+ Drills',
        borderClass: 'border-emerald-400 shadow-[0_0_18px_rgba(52,211,153,0.45)] ring-2 ring-emerald-400/35',
        badgeClass: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/60',
        glowColor: 'rgba(52,211,153,0.4)',
        checkUnlocked: (history = []) => history.length >= 20,
    },
];

export function getUnlockedCosmetics(matchHistory = [], passTarget = 60) {
    return COSMETIC_REWARDS.filter((item) => item.checkUnlocked(matchHistory, passTarget));
}

export function getActiveCosmetic(cosmeticId, matchHistory = [], passTarget = 60) {
    if (cosmeticId) {
        const found = COSMETIC_REWARDS.find((c) => c.id === cosmeticId);
        if (found) return found;
    }
    const unlocked = getUnlockedCosmetics(matchHistory, passTarget);
    return unlocked[unlocked.length - 1] || COSMETIC_REWARDS[0];
}

// Book Mastery Rule: 10+ drills AND average score >= 80%
export function isBookMastered(drillCount, avgScore) {
    return drillCount >= 10 && avgScore !== null && avgScore >= 80;
}