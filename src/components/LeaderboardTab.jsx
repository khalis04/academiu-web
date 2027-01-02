import React, { useEffect, useMemo, useState } from 'react';
import {
    Crown,
    Star,
    UserPlus,
    RefreshCw,
    Swords,
    Award,
    Check,
    Lock,
    X,
} from 'lucide-react';
import { RankCrest } from '../App';
import FriendsModal from './FriendsModal';
import {
    getGlobalLeaderboard,
    getFriendsLeaderboard,
    getFriends,
} from '../api/endpoints';
import {
    COSMETIC_REWARDS,
    getActiveCosmetic,
    getUnlockedCosmetics,
} from '../utils/cosmetics';

function getInitials(name = '') {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function PodiumColumn({ player, place, isCurrentUser, cosmetic }) {
    if (!player) return <div className="hidden md:block" />;

    const pedestalConfig = {
        1: {
            height: 'h-32 sm:h-36',
            topBar: 'bg-[#D8B878]',
            border: 'border-[#D8B878]/50',
            gradient: 'from-[#3a3632]/90 via-[#152447]/95 to-[#0D1F44]',
            starColor: 'text-[#D8B878]',
            tierColor: 'text-[#D8B878]',
            placeBadge: 'bg-[#D8B878] text-[#09152E]',
        },
        2: {
            height: 'h-24 sm:h-28',
            topBar: 'bg-slate-300',
            border: 'border-slate-300/40',
            gradient: 'from-[#283552]/90 via-[#132244]/95 to-[#0D1F44]',
            starColor: 'text-[#D8B878]',
            tierColor: 'text-[#A9B8D6]',
            placeBadge: 'bg-slate-300 text-[#09152E]',
        },
        3: {
            height: 'h-20 sm:h-24',
            topBar: 'bg-[#E08A4F]',
            border: 'border-[#E08A4F]/45',
            gradient: 'from-[#382b34]/90 via-[#132244]/95 to-[#0D1F44]',
            starColor: 'text-[#D8B878]',
            tierColor: 'text-[#E89B63]',
            placeBadge: 'bg-[#E08A4F] text-[#09152E]',
        },
    }[place];

    return (
        <div className="flex flex-col items-center w-full">
            {/* Crown for 1st Place */}
            <div className="h-7 flex items-end justify-center mb-1">
                {place === 1 && (
                    <Crown className="w-6 h-6 text-[#D8B878] fill-[#D8B878] drop-shadow-[0_0_12px_rgba(216,184,120,0.65)]" />
                )}
            </div>

            {/* RankCrest Framed with Equipped Cosmetic Border */}
            <div
                className={`relative p-2.5 max-md:p-2 rounded-2xl bg-[#09152E]/90 border-2 flex items-center justify-center transition-all ${cosmetic.borderClass}`}
            >
                <RankCrest tierName={player.rank_tier || 'Warrior'} size="md" />
                <span
                    className={`absolute -bottom-2 -right-2 w-6 h-6 rounded-full flex items-center justify-center text-xs font-black shadow-md border-2 border-[#09152E] ${pedestalConfig.placeBadge}`}
                >
                    {place}
                </span>
            </div>

            {/* Player Name, Equipped Title Badge & Rank Tier */}
            <div className="text-center mt-3 mb-2.5 px-2 w-full">
                <p className="font-extrabold text-[#FAF6EE] text-sm sm:text-base truncate">
                    {player.username}
                    {isCurrentUser && (
                        <span className="ml-1.5 text-xs font-semibold italic text-[#A9B8D6]">(You)</span>
                    )}
                </p>

                {/* Unlockable Milestone Title Plaque */}
                <div className="mt-1 flex justify-center">
                    <span
                        className={`inline-block px-2.5 py-0.5 rounded-md border text-[9px] sm:text-[10px] font-black uppercase tracking-[0.14em] truncate max-w-full ${cosmetic.badgeClass}`}
                    >
                        {cosmetic.title}
                    </span>
                </div>

                <p className={`text-[10px] font-bold uppercase tracking-[0.16em] mt-1 ${pedestalConfig.tierColor}`}>
                    {player.rank_tier || 'Warrior'}
                </p>
            </div>

            {/* Pedestal Block */}
            <div
                className={`relative w-full ${pedestalConfig.height} rounded-2xl bg-gradient-to-b ${pedestalConfig.gradient} border ${pedestalConfig.border} overflow-hidden flex flex-col items-center justify-center shadow-xl`}
            >
                <div className={`absolute top-0 inset-x-0 h-1.5 ${pedestalConfig.topBar}`} />
                <div className={`flex items-center gap-1.5 font-black text-xl sm:text-2xl ${pedestalConfig.starColor}`}>
                    <Star className="w-4 h-4 sm:w-5 sm:h-5 fill-[#D8B878] text-[#D8B878]" />
                    <span>{(player.stars ?? 0).toLocaleString()}</span>
                </div>
                <p className="text-[11px] font-semibold text-[#A9B8D6] mt-1">
                    Win streak {player.current_streak ?? 0}
                </p>
            </div>
        </div>
    );
}

export default function LeaderboardTab({
    isGuest = false,
    matchHistory = [],
    passTarget = 60,
    onNavigate,
}) {
    const [mode, setMode] = useState('global'); // 'global' | 'friends'
    const [data, setData] = useState({
        season_name: 'GLOBAL SEASON RANK',
        leaderboard: [],
        current_user: null,
        friend_count: 0,
    });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showFriendsModal, setShowFriendsModal] = useState(false);
    const [showTitlesModal, setShowTitlesModal] = useState(false);
    const [pendingRequestCount, setPendingRequestCount] = useState(0);

    // Persist user's chosen title/border in localStorage
    const [equippedId, setEquippedId] = useState(() => {
        try {
            return localStorage.getItem('clutchup_equipped_cosmetic') || '';
        } catch {
            return '';
        }
    });

    const unlockedCosmetics = useMemo(
        () => getUnlockedCosmetics(matchHistory, passTarget),
        [matchHistory, passTarget]
    );

    const myActiveCosmetic = useMemo(
        () => getActiveCosmetic(equippedId, matchHistory, passTarget),
        [equippedId, matchHistory, passTarget]
    );

    const handleEquipCosmetic = (id) => {
        setEquippedId(id);
        try {
            localStorage.setItem('clutchup_equipped_cosmetic', id);
        } catch {
            // ignore storage errors
        }
    };

    const refreshPendingCount = () => {
        if (isGuest) return;
        getFriends()
            .then((res) => setPendingRequestCount((res?.incoming_requests || []).length))
            .catch(() => { });
    };

    useEffect(() => {
        refreshPendingCount();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const loadLeaderboard = async () => {
        setLoading(true);
        setError('');
        try {
            const res =
                mode === 'friends'
                    ? await getFriendsLeaderboard()
                    : await getGlobalLeaderboard(20);

            setData({
                season_name: mode === 'friends' ? 'FRIENDS RANK' : 'GLOBAL SEASON RANK',
                leaderboard: res?.leaderboard || [],
                current_user: res?.current_user || null,
                friend_count: res?.friend_count ?? 0,
            });
        } catch (err) {
            setError(err?.message || 'Unable to load leaderboard rankings.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadLeaderboard();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode]);

    const topThree = data.leaderboard.slice(0, 3);
    const remainingPlayers = data.leaderboard.slice(3);
    const me = data.current_user;

    // Resolve cosmetic for any podium player (uses player.cosmetic_id from API if present, or current user's equipped cosmetic)
    const resolvePlayerCosmetic = (player) => {
        if (!player) return COSMETIC_REWARDS[0];
        if (me?.user_id === player.user_id) return myActiveCosmetic;
        if (player.cosmetic_id) {
            return COSMETIC_REWARDS.find((c) => c.id === player.cosmetic_id) || COSMETIC_REWARDS[0];
        }
        return COSMETIC_REWARDS[0];
    };

    const nextTargetInfo = useMemo(() => {
        if (!me || data.leaderboard.length === 0) return null;
        if (me.position <= 1) {
            return {
                label: 'CHAMPION STATUS: Holding #1 Spot',
                remainingText: 'Leading the Arena!',
                progressPct: 100,
            };
        }

        const abovePlayer = data.leaderboard.find((p) => p.position === me.position - 1);
        const starsNeeded =
            me.stars_to_next > 0
                ? me.stars_to_next
                : abovePlayer
                    ? Math.max(1, (abovePlayer.stars ?? 0) - (me.stars ?? 0) + 1)
                    : 0;

        if (starsNeeded <= 0) return null;

        const targetName = abovePlayer ? abovePlayer.username.split(' ')[0] : `Rank #${me.position - 1}`;
        const targetStars = (me.stars ?? 0) + starsNeeded;
        const pct =
            targetStars > 0
                ? Math.min(94, Math.max(12, Math.round(((me.stars ?? 0) / targetStars) * 100)))
                : 50;

        return {
            label: `NEXT TARGET: overtake ${targetName} for #${me.position - 1}`,
            remainingText: `Only ${starsNeeded} ${starsNeeded === 1 ? 'star' : 'stars'} to go!`,
            progressPct: pct,
        };
    }, [me, data.leaderboard]);

    return (
        <div className="max-h-[calc(100vh-96px)] overflow-y-auto pr-1 pb-32 max-lg:max-h-none max-lg:overflow-visible max-lg:pb-6">
            <div className="max-w-6xl mx-auto flex flex-col lg:flex-row items-start gap-6 lg:gap-8">
                {/* Left Vertical Pennant Banner ("YOUR RANK") */}
                <aside className="w-full lg:w-52 shrink-0">
                    <div
                        className="relative bg-gradient-to-b from-[#1e3a78] via-[#132959] to-[#0d1f46] border-x border-t border-[#D8B878]/35 shadow-2xl pt-6 pb-10 px-5 flex flex-col items-center text-center max-md:pt-4 max-md:pb-7 max-md:px-4"
                        style={{
                            clipPath: 'polygon(0 0, 100% 0, 100% 92%, 50% 100%, 0 92%)',
                        }}
                    >
                        <div className="absolute top-0 inset-x-0 h-1.5 bg-[#D8B878]" />

                        {/* Avatar Circle with Equipped Cosmetic Border */}
                        <div
                            className={`w-16 h-16 rounded-full bg-[#09152E] border-2 flex items-center justify-center text-lg font-black text-[#FAF6EE] shadow-inner max-md:w-12 max-md:h-12 max-md:text-base ${myActiveCosmetic.borderClass}`}
                        >
                            {me ? getInitials(me.username) : isGuest ? 'GU' : '--'}
                        </div>

                        <p className="font-extrabold text-[#FAF6EE] text-sm mt-3 truncate max-w-full">
                            {me ? me.username : isGuest ? 'Guest Challenger' : 'Unranked'}
                        </p>

                        {/* Equipped Title Badge */}
                        <span
                            className={`mt-1 px-2.5 py-0.5 rounded border text-[9px] font-black uppercase tracking-[0.14em] ${myActiveCosmetic.badgeClass}`}
                        >
                            {myActiveCosmetic.title}
                        </span>

                        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#D8B878] mt-1">
                            {me?.rank_tier || 'Warrior'}
                        </p>

                        <div className="w-full h-px bg-[#D8B878]/20 my-4 max-md:my-2.5" />

                        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#A9B8D6]">
                            YOUR RANK
                        </p>
                        <p className="text-4xl sm:text-5xl font-black text-[#D8B878] tracking-tight mt-1 drop-shadow-[0_4px_12px_rgba(216,184,120,0.3)]">
                            {me ? `#${me.position}` : '--'}
                        </p>

                        <div className="w-full grid grid-cols-2 gap-2 mt-5 pt-4 border-t border-[#D8B878]/15 max-md:mt-3 max-md:pt-3">
                            <div>
                                <div className="flex items-center justify-center gap-1 text-[#D8B878] font-black text-sm">
                                    <Star className="w-3.5 h-3.5 fill-[#D8B878]" />
                                    <span>{me?.stars ?? 0}</span>
                                </div>
                                <p className="text-[10px] text-[#A9B8D6] mt-0.5">Stars</p>
                            </div>
                            <div>
                                <p className="text-[#FAF6EE] font-black text-sm">
                                    {me?.current_streak ?? 0}
                                </p>
                                <p className="text-[10px] text-[#A9B8D6] mt-0.5">Win streak</p>
                            </div>
                        </div>
                    </div>
                </aside>

                {/* Right Main Leaderboard Area */}
                <div className="flex-1 w-full min-w-0">
                    {/* Header Row */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
                        <div>
                            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#D8B878]">
                                {data.season_name}
                            </p>
                            <h1 className="text-2xl sm:text-3xl font-black text-[#FAF6EE] tracking-tight mt-0.5">
                                Arena Leaderboard
                            </h1>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                            {!isGuest && (
                                <button
                                    onClick={() => setShowTitlesModal(true)}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D1F44] hover:bg-[#142b5c] border border-[#D8B878]/45 text-xs font-bold text-[#F5D78E] transition"
                                >
                                    <Award className="w-3.5 h-3.5 text-[#D8B878]" />
                                    Titles & Borders ({unlockedCosmetics.length}/{COSMETIC_REWARDS.length})
                                </button>
                            )}

                            {!isGuest && (
                                <button
                                    onClick={() => setShowFriendsModal(true)}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D1F44] hover:bg-[#142b5c] border border-[#D8B878]/35 text-xs font-bold text-[#FAF6EE] transition"
                                >
                                    <UserPlus className="w-3.5 h-3.5 text-[#D8B878]" />
                                    Add Friends
                                    {pendingRequestCount > 0 && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                                            {pendingRequestCount}
                                        </span>
                                    )}
                                </button>
                            )}

                            {onNavigate && (
                                <button
                                    onClick={() => onNavigate('generator')}
                                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D8B878] hover:bg-[#e5c98f] text-[#09152E] text-xs font-black transition shadow"
                                >
                                    <Swords className="w-3.5 h-3.5" />
                                    Play Drill
                                </button>
                            )}

                            <button
                                onClick={() => {
                                    loadLeaderboard();
                                    refreshPendingCount();
                                }}
                                disabled={loading}
                                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D1F44] hover:bg-[#142b5c] border border-[#D8B878]/35 text-xs font-bold text-[#FAF6EE] transition"
                            >
                                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#D8B878]' : ''}`} />
                                Refresh
                            </button>
                        </div>
                    </div>

                    {/* 2-Mode Pill Tabs: Global & Friends */}
                    <div className="mb-7">
                        <div className="inline-flex flex-wrap items-center gap-2">
                            <button
                                onClick={() => setMode('global')}
                                className={`px-5 py-2 rounded-xl text-xs font-black transition ${mode === 'global'
                                    ? 'bg-[#D8B878] text-[#09152E] shadow'
                                    : 'bg-[#0D1F44]/90 text-[#FAF6EE] border border-[#D8B878]/20 hover:border-[#D8B878]/50'
                                    }`}
                            >
                                Global
                            </button>

                            <button
                                onClick={() => setMode('friends')}
                                className={`px-5 py-2 rounded-xl text-xs font-black transition ${mode === 'friends'
                                    ? 'bg-[#D8B878] text-[#09152E] shadow'
                                    : 'bg-[#0D1F44]/90 text-[#FAF6EE] border border-[#D8B878]/20 hover:border-[#D8B878]/50'
                                    }`}
                            >
                                Friends
                            </button>
                        </div>
                    </div>

                    {/* Empty Friend Circle Prompt */}
                    {!loading && mode === 'friends' && !isGuest && data.friend_count === 0 && (
                        <div className="mb-6 p-4 rounded-2xl bg-[#0D1F44] border border-[#D8B878]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div>
                                <p className="text-sm font-extrabold text-[#FAF6EE]">Build your Rival Circle</p>
                                <p className="text-xs text-[#A9B8D6] mt-0.5">
                                    Add classmates using their Username or Friend Code to compare ranks together.
                                </p>
                            </div>
                            <button
                                onClick={() => setShowFriendsModal(true)}
                                className="self-start sm:self-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#D8B878] hover:bg-[#e5c98f] text-[#09152E] text-xs font-black transition shrink-0"
                            >
                                <UserPlus className="w-4 h-4" />
                                Find Friends
                            </button>
                        </div>
                    )}

                    {/* Error Banner */}
                    {error && (
                        <div className="p-4 mb-6 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs">
                            {error}
                        </div>
                    )}

                    {/* Main Content */}
                    {loading ? (
                        <div className="space-y-4 animate-pulse">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                                <div className="h-44 rounded-2xl bg-[#0D1F44]" />
                                <div className="h-56 rounded-2xl bg-[#0D1F44]" />
                                <div className="h-40 rounded-2xl bg-[#0D1F44]" />
                            </div>
                            <div className="h-16 rounded-2xl bg-[#0D1F44]" />
                            <div className="h-40 rounded-2xl bg-[#0D1F44]" />
                        </div>
                    ) : data.leaderboard.length === 0 ? (
                        <div className="text-center py-16 px-4 rounded-2xl bg-[#0D1F44]/80 border border-[#D8B878]/20">
                            <p className="text-[#FAF6EE] font-bold text-base">
                                {mode === 'friends' && isGuest
                                    ? 'Sign in to view Friends rankings'
                                    : 'No rankings recorded yet'}
                            </p>
                            <p className="text-xs text-[#A9B8D6] mt-1">
                                Complete a drill to earn stars and claim the #1 pedestal!
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Top 3 RankCrest & Pedestal Podium (2nd - 1st - 3rd) */}
                            <div className="grid grid-cols-3 items-end gap-2 sm:gap-4 mb-6">
                                <div className="order-2 md:order-1">
                                    <PodiumColumn
                                        player={topThree[1]}
                                        place={2}
                                        isCurrentUser={me?.user_id === topThree[1]?.user_id}
                                        cosmetic={resolvePlayerCosmetic(topThree[1])}
                                    />
                                </div>
                                <div className="order-1 md:order-2">
                                    <PodiumColumn
                                        player={topThree[0]}
                                        place={1}
                                        isCurrentUser={me?.user_id === topThree[0]?.user_id}
                                        cosmetic={resolvePlayerCosmetic(topThree[0])}
                                    />
                                </div>
                                <div className="order-3">
                                    <PodiumColumn
                                        player={topThree[2]}
                                        place={3}
                                        isCurrentUser={me?.user_id === topThree[2]?.user_id}
                                        cosmetic={resolvePlayerCosmetic(topThree[2])}
                                    />
                                </div>
                            </div>

                            {/* NEXT TARGET Progress Bar */}
                            {!isGuest && nextTargetInfo && (
                                <div className="rounded-2xl bg-[#0D1F44]/95 border border-[#D8B878]/45 px-5 py-4 mb-5 shadow-lg">
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2.5 text-xs">
                                        <span className="font-extrabold text-[#FAF6EE] tracking-wide">
                                            {nextTargetInfo.label}
                                        </span>
                                        <span className="font-black text-[#D8B878]">
                                            {nextTargetInfo.remainingText}
                                        </span>
                                    </div>
                                    <div className="w-full h-2.5 rounded-full bg-[#1a2c54] overflow-hidden">
                                        <div
                                            className="h-full rounded-full bg-[#D8B878] transition-all duration-500"
                                            style={{ width: `${nextTargetInfo.progressPct}%` }}
                                        />
                                    </div>
                                </div>
                            )}

                            {/* Ranks #4+ Challenger Rows */}
                            {remainingPlayers.length > 0 && (
                                <div className="space-y-2.5">
                                    {remainingPlayers.map((player) => {
                                        const isMe = me?.user_id === player.user_id;
                                        const rowCosmetic = resolvePlayerCosmetic(player);
                                        return (
                                            <div
                                                key={player.user_id}
                                                className={`flex items-center justify-between gap-4 px-5 py-3 rounded-2xl bg-[#0D1F44]/90 border transition max-md:gap-2 max-md:px-3 max-md:py-2.5 ${isMe
                                                    ? 'border-[#D8B878] bg-[#D8B878]/10'
                                                    : 'border-[#D8B878]/20 hover:border-[#D8B878]/45'
                                                    }`}
                                            >
                                                <div className="flex items-center gap-3.5 min-w-0 max-md:gap-2">
                                                    <span className="font-black text-[#FAF6EE] text-sm w-8 shrink-0">
                                                        #{player.position}
                                                    </span>
                                                    <div className={`p-1 rounded-xl bg-[#09152E] border ${rowCosmetic.borderClass}`}>
                                                        <RankCrest tierName={player.rank_tier || 'Warrior'} size="sm" />
                                                    </div>
                                                    <div className="truncate">
                                                        <div className="flex items-center gap-2">
                                                            <p className="font-bold text-[#FAF6EE] text-sm truncate">
                                                                {player.username}
                                                                {isMe && (
                                                                    <span className="ml-1.5 text-xs italic text-[#D8B8D6]">(You)</span>
                                                                )}
                                                            </p>
                                                            <span
                                                                className={`hidden sm:inline-block px-2 py-0.5 rounded border text-[9px] font-black uppercase tracking-wider ${rowCosmetic.badgeClass}`}
                                                            >
                                                                {rowCosmetic.title}
                                                            </span>
                                                        </div>
                                                        <p className="text-[11px] font-semibold text-[#A9B8D6]">
                                                            {player.rank_tier || 'Warrior'}
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-4 shrink-0 max-md:gap-2">
                                                    <span className="text-xs font-semibold text-[#A9B8D6] hidden sm:inline">
                                                        Win streak {player.current_streak ?? 0}
                                                    </span>
                                                    <span className="flex items-center gap-1 font-black text-[#D8B878] text-sm">
                                                        <Star className="w-4 h-4 fill-[#D8B878] text-[#D8B878]" />
                                                        {(player.stars ?? 0).toLocaleString()}
                                                    </span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Add & Manage Friends Modal */}
            <FriendsModal
                isOpen={showFriendsModal}
                onClose={() => setShowFriendsModal(false)}
                onFriendsChanged={() => {
                    refreshPendingCount();
                    if (mode === 'friends') loadLeaderboard();
                }}
            />

            {/* Titles & Avatar Borders Picker Modal */}
            {showTitlesModal && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
                    onClick={() => setShowTitlesModal(false)}
                >
                    <div
                        className="w-full max-w-lg rounded-2xl bg-[#0D1F44] border-2 border-[#D8B878]/70 shadow-2xl overflow-hidden max-md:flex max-md:flex-col max-md:max-h-[90dvh]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="px-5 py-3.5 bg-[#09152E] border-b border-[#D8B878]/35 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Award className="w-4 h-4 text-[#F5D78E]" />
                                <span className="text-sm font-black uppercase tracking-wider text-[#FAF6EE]">
                                    Unlockable Titles & Borders
                                </span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowTitlesModal(false)}
                                className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-[#FAF6EE]"
                                aria-label="Close Titles Modal"
                            >
                                <X className="w-4 h-4" />
                            </button>
                        </div>

                        <div className="p-4 space-y-2.5 max-h-[70dvh] overflow-y-auto game-scroll max-md:flex-1 max-md:min-h-0 max-md:max-h-none">
                            {COSMETIC_REWARDS.map((item) => {
                                const isUnlocked = unlockedCosmetics.some((u) => u.id === item.id);
                                const isEquipped = myActiveCosmetic.id === item.id;

                                return (
                                    <div
                                        key={item.id}
                                        className={`p-3.5 max-md:p-3 rounded-xl border flex items-center justify-between gap-3 transition ${isEquipped
                                            ? 'bg-[#1E3F8A]/65 border-[#F5D78E]'
                                            : isUnlocked
                                                ? 'bg-[#09152E]/90 border-[#D8B878]/30'
                                                : 'bg-[#09152E]/50 border-white/10 opacity-65'
                                            }`}
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <div
                                                className={`w-10 h-10 rounded-xl bg-[#0B1938] border-2 flex items-center justify-center shrink-0 ${item.borderClass}`}
                                            >
                                                <RankCrest tierName={me?.rank_tier || 'Warrior'} size="sm" />
                                            </div>
                                            <div className="min-w-0">
                                                <span
                                                    className={`inline-block px-2 py-0.5 rounded border text-[10px] font-black uppercase tracking-wider ${item.badgeClass}`}
                                                >
                                                    {item.title}
                                                </span>
                                                <p className="text-xs text-[#A9B8D6] mt-1 truncate">
                                                    {item.milestone}
                                                </p>
                                            </div>
                                        </div>

                                        {isUnlocked ? (
                                            <button
                                                type="button"
                                                onClick={() => handleEquipCosmetic(item.id)}
                                                className={`px-3.5 py-1.5 rounded-lg text-xs font-black shrink-0 transition ${isEquipped
                                                    ? 'bg-emerald-600/25 border border-emerald-400/50 text-emerald-200 inline-flex items-center gap-1'
                                                    : 'bg-[#D8B878] hover:bg-[#e5c98f] text-[#09152E]'
                                                    }`}
                                            >
                                                {isEquipped ? (
                                                    <>
                                                        <Check className="w-3.5 h-3.5" /> Equipped
                                                    </>
                                                ) : (
                                                    'Equip'
                                                )}
                                            </button>
                                        ) : (
                                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[11px] font-bold text-[#A9B8D6] shrink-0">
                                                <Lock className="w-3 h-3" /> Locked
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}