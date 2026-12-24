import React, { useEffect, useState } from 'react';
import { Trophy, Crown, Flame, Star, BookOpen, Globe, RefreshCw, ChevronUp } from 'lucide-react';
import { fetchLeaderboard, fetchAvailableSubjects } from '../services/leaderboardApi';

const RANK_STYLES = {
    Mythic: 'bg-amber-400/15 text-amber-300 border-amber-400/40',
    Legend: 'bg-purple-400/15 text-purple-300 border-purple-400/40',
    Grandmaster: 'bg-rose-400/15 text-rose-300 border-rose-400/40',
    Master: 'bg-cyan-400/15 text-cyan-300 border-cyan-400/40',
    Epic: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/40',
    Elite: 'bg-blue-400/15 text-blue-300 border-blue-400/40',
    Warrior: 'bg-slate-400/15 text-slate-300 border-slate-400/40',
};

function RankBadge({ tier }) {
    const style = RANK_STYLES[tier] || RANK_STYLES.Warrior;
    return (
        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${style}`}>
            {tier || 'Warrior'}
        </span>
    );
}

function PodiumCard({ player, place, isCurrentUser }) {
    if (!player) return <div className="hidden md:block" />;

    const placeConfig = {
        1: {
            height: 'md:min-h-[220px]',
            border: 'border-amber-400/60 shadow-[0_0_25px_rgba(251,191,36,0.15)]',
            badgeBg: 'bg-amber-400 text-slate-950',
            label: '1st Place',
        },
        2: {
            height: 'md:min-h-[190px]',
            border: 'border-slate-300/40',
            badgeBg: 'bg-slate-300 text-slate-950',
            label: '2nd Place',
        },
        3: {
            height: 'md:min-h-[175px]',
            border: 'border-amber-700/50',
            badgeBg: 'bg-amber-600 text-white',
            label: '3rd Place',
        },
    }[place];

    return (
        <div
            className={`relative flex flex-col items-center justify-between rounded-2xl bg-[#11192e] border ${placeConfig.border} ${placeConfig.height} p-5 transition-transform hover:-translate-y-1`}
        >
            {place === 1 && (
                <div className="absolute -top-4 flex items-center justify-center w-8 h-8 rounded-full bg-amber-400 text-slate-950 shadow-md">
                    <Crown className="w-4 h-4" />
                </div>
            )}

            <div className="flex flex-col items-center text-center mt-1">
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold mb-3 ${placeConfig.badgeBg}`}>
                    #{place} • {placeConfig.label}
                </span>

                <div className="w-12 h-12 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-lg font-bold text-white mb-2">
                    {player.username?.charAt(0).toUpperCase()}
                </div>

                <p className="font-bold text-white text-base truncate max-w-[160px]">
                    {player.username}
                    {isCurrentUser && <span className="ml-1.5 text-xs text-cyan-400">(You)</span>}
                </p>

                <div className="mt-1.5">
                    <RankBadge tier={player.rank_tier} />
                </div>
            </div>

            <div className="w-full pt-3 mt-4 border-t border-slate-800/80 flex items-center justify-between text-xs">
                <span className="flex items-center gap-1 font-bold text-amber-300 text-sm">
                    <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                    {player.stars.toLocaleString()}
                </span>
                <span className="flex items-center gap-1 text-orange-400 font-semibold">
                    <Flame className="w-3.5 h-3.5 fill-orange-400" />
                    {player.current_streak}d
                </span>
            </div>
        </div>
    );
}

export default function LeaderboardPage() {
    const [mode, setMode] = useState('global');
    const [subjects, setSubjects] = useState([]);
    const [selectedSubject, setSelectedSubject] = useState('');
    const [data, setData] = useState({ season_name: '', leaderboard: [], current_user: null });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    useEffect(() => {
        fetchAvailableSubjects()
            .then((list) => {
                setSubjects(list);
                if (list.length > 0) setSelectedSubject(list[0]);
            })
            .catch(() => setSubjects([]));
    }, []);

    const loadRankings = async () => {
        if (mode === 'subject' && !selectedSubject) return;
        setLoading(true);
        setError('');
        try {
            const result = await fetchLeaderboard(mode, selectedSubject, 20);
            setData(result);
        } catch (err) {
            setError(err.message || 'Unable to load leaderboard.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadRankings();
    }, [mode, selectedSubject]);

    const topThree = data.leaderboard.slice(0, 3);
    const remainingPlayers = data.leaderboard.slice(3);
    const currentUser = data.current_user;
    const isUserInTop20 =
        currentUser && data.leaderboard.some((p) => p.user_id === currentUser.user_id);

    return (
        <div className="min-h-screen bg-[#0a101f] text-slate-100 pb-28">
            <div className="max-w-4xl mx-auto px-4 pt-8">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 text-xs font-semibold mb-2">
                            <Trophy className="w-3.5 h-3.5" />
                            {data.season_name || 'Season Rankings'}
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                            Arena Leaderboard
                        </h1>
                        <p className="text-sm text-slate-400 mt-1">
                            Earn stars from timed drills and climb from Warrior to Mythic.
                        </p>
                    </div>

                    <button
                        onClick={loadRankings}
                        disabled={loading}
                        className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#11192e] hover:bg-slate-800 border border-slate-700/80 text-xs font-semibold text-slate-200 transition"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-400' : ''}`} />
                        Refresh
                    </button>
                </div>

                {/* Mode Switcher Tabs & Subject Dropdown */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#11192e] p-2 rounded-2xl border border-slate-800 mb-8">
                    <div className="grid grid-cols-2 gap-2 w-full sm:w-auto">
                        <button
                            onClick={() => setMode('global')}
                            className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${mode === 'global'
                                    ? 'bg-amber-400 text-slate-950 shadow'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                        >
                            <Globe className="w-4 h-4" />
                            Season Global
                        </button>

                        <button
                            onClick={() => setMode('subject')}
                            className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition ${mode === 'subject'
                                    ? 'bg-amber-400 text-slate-950 shadow'
                                    : 'text-slate-400 hover:text-white'
                                }`}
                        >
                            <BookOpen className="w-4 h-4" />
                            By Subject
                        </button>
                    </div>

                    {mode === 'subject' && (
                        <select
                            value={selectedSubject}
                            onChange={(e) => setSelectedSubject(e.target.value)}
                            className="w-full sm:w-64 px-3.5 py-2.5 rounded-xl bg-[#0a101f] border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-400"
                        >
                            {subjects.length === 0 && <option value="">No subjects found</option>}
                            {subjects.map((subj) => (
                                <option key={subj} value={subj}>
                                    {subj}
                                </option>
                            ))}
                        </select>
                    )}
                </div>

                {/* Error State */}
                {error && (
                    <div className="p-4 mb-6 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-sm">
                        {error}
                    </div>
                )}

                {/* Loading Skeleton */}
                {loading ? (
                    <div className="space-y-4 animate-pulse">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="h-44 rounded-2xl bg-[#11192e]" />
                            <div className="h-52 rounded-2xl bg-[#11192e]" />
                            <div className="h-44 rounded-2xl bg-[#11192e]" />
                        </div>
                        <div className="h-64 rounded-2xl bg-[#11192e]" />
                    </div>
                ) : data.leaderboard.length === 0 ? (
                    <div className="text-center py-16 rounded-2xl bg-[#11192e] border border-slate-800">
                        <Trophy className="w-10 h-10 text-slate-600 mx-auto mb-3" />
                        <p className="text-slate-300 font-semibold">No rankings recorded yet</p>
                        <p className="text-xs text-slate-500 mt-1">
                            Complete a timed drill to claim the #1 spot on this leaderboard!
                        </p>
                    </div>
                ) : (
                    <>
                        {/* Top 3 Podium */}
                        <div className="grid grid-cols-1 md:grid-cols-3 items-end gap-4 mb-8 pt-3">
                            <div className="order-2 md:order-1">
                                <PodiumCard
                                    player={topThree[1]}
                                    place={2}
                                    isCurrentUser={currentUser?.user_id === topThree[1]?.user_id}
                                />
                            </div>
                            <div className="order-1 md:order-2">
                                <PodiumCard
                                    player={topThree[0]}
                                    place={1}
                                    isCurrentUser={currentUser?.user_id === topThree[0]?.user_id}
                                />
                            </div>
                            <div className="order-3">
                                <PodiumCard
                                    player={topThree[2]}
                                    place={3}
                                    isCurrentUser={currentUser?.user_id === topThree[2]?.user_id}
                                />
                            </div>
                        </div>

                        {/* Ranks #4 to #20 Table */}
                        {remainingPlayers.length > 0 && (
                            <div className="rounded-2xl bg-[#11192e] border border-slate-800 overflow-hidden">
                                <div className="grid grid-cols-12 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400 border-b border-slate-800">
                                    <div className="col-span-2 sm:col-span-1">Rank</div>
                                    <div className="col-span-5 sm:col-span-6">Student</div>
                                    <div className="col-span-2 text-center hidden sm:block">Streak</div>
                                    <div className="col-span-5 sm:col-span-3 text-right">Stars</div>
                                </div>

                                <div className="divide-y divide-slate-800/70">
                                    {remainingPlayers.map((player) => {
                                        const isMe = currentUser?.user_id === player.user_id;
                                        return (
                                            <div
                                                key={player.user_id}
                                                className={`grid grid-cols-12 items-center px-5 py-3.5 text-sm transition ${isMe ? 'bg-cyan-500/10 border-l-4 border-l-cyan-400' : 'hover:bg-slate-800/40'
                                                    }`}
                                            >
                                                <div className="col-span-2 sm:col-span-1 font-bold text-slate-400">
                                                    #{player.position}
                                                </div>

                                                <div className="col-span-5 sm:col-span-6 flex items-center gap-3 min-w-0">
                                                    <div className="w-8 h-8 rounded-full bg-slate-800 flex items-center justify-center text-xs font-bold text-white shrink-0">
                                                        {player.username?.charAt(0).toUpperCase()}
                                                    </div>
                                                    <div className="truncate">
                                                        <p className="font-semibold text-white truncate">
                                                            {player.username}
                                                            {isMe && <span className="ml-1.5 text-xs text-cyan-400">(You)</span>}
                                                        </p>
                                                        <div className="mt-0.5">
                                                            <RankBadge tier={player.rank_tier} />
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="col-span-2 hidden sm:flex items-center justify-center gap-1 text-orange-400 font-semibold text-xs">
                                                    <Flame className="w-3.5 h-3.5 fill-orange-400" />
                                                    {player.current_streak}d
                                                </div>

                                                <div className="col-span-5 sm:col-span-3 flex items-center justify-end gap-1.5 font-bold text-amber-300">
                                                    <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                                                    {player.stars.toLocaleString()}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Sticky Pinned Personal Rank Bar */}
            {currentUser && !isUserInTop20 && !loading && (
                <div className="fixed bottom-0 inset-x-0 z-30 bg-[#11192e]/95 backdrop-blur border-t border-cyan-400/40 shadow-2xl">
                    <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                            <span className="px-3 py-1 rounded-lg bg-cyan-400/15 border border-cyan-400/40 text-cyan-300 font-extrabold text-sm">
                                #{currentUser.position}
                            </span>
                            <div>
                                <div className="flex items-center gap-2">
                                    <span className="font-bold text-white text-sm">{currentUser.username} (You)</span>
                                    <RankBadge tier={currentUser.rank_tier} />
                                </div>
                                {currentUser.stars_to_next > 0 && (
                                    <p className="text-xs text-slate-400 flex items-center gap-1 mt-0.5">
                                        <ChevronUp className="w-3.5 h-3.5 text-emerald-400" />
                                        Earn <span className="text-amber-300 font-semibold">{currentUser.stars_to_next} more stars</span> to reach #{currentUser.position - 1}
                                    </p>
                                )}
                            </div>
                        </div>

                        <div className="flex items-center gap-4">
                            <span className="hidden sm:flex items-center gap-1 text-orange-400 font-semibold text-xs">
                                <Flame className="w-4 h-4 fill-orange-400" />
                                {currentUser.current_streak}d
                            </span>
                            <span className="flex items-center gap-1.5 font-extrabold text-amber-300 text-base">
                                <Star className="w-4 h-4 fill-amber-300 text-amber-300" />
                                {currentUser.stars.toLocaleString()}
                            </span>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}