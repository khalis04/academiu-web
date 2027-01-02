import React, { useEffect, useState } from 'react';
import {
    X,
    UserPlus,
    Search,
    Copy,
    Check,
    Users,
    Clock,
    UserCheck,
    UserMinus,
    Star,
    Flame,
} from 'lucide-react';
import { RankCrest } from '../App';
import {
    getFriends,
    searchStudents,
    sendFriendRequest,
    acceptFriendRequest,
    removeFriendship,
} from '../api/endpoints';

export default function FriendsModal({ isOpen, onClose, onFriendsChanged }) {
    const [friendData, setFriendData] = useState({
        friend_code: '',
        friends: [],
        incoming_requests: [],
        outgoing_requests: [],
    });
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [copied, setCopied] = useState(false);
    const [busyId, setBusyId] = useState('');
    const [feedback, setFeedback] = useState({ type: '', text: '' });

    const loadFriendState = async () => {
        try {
            const res = await getFriends();
            setFriendData({
                friend_code: res?.friend_code || '',
                friends: res?.friends || [],
                incoming_requests: res?.incoming_requests || [],
                outgoing_requests: res?.outgoing_requests || [],
            });
        } catch (err) {
            setFeedback({ type: 'error', text: err?.message || 'Failed to load friends.' });
        }
    };

    useEffect(() => {
        if (isOpen) {
            setFeedback({ type: '', text: '' });
            loadFriendState();
        }
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const term = searchQuery.trim();
        if (term.length < 2) {
            setSearchResults([]);
            return undefined;
        }

        const timer = setTimeout(async () => {
            setSearching(true);
            try {
                const res = await searchStudents(term);
                setSearchResults(Array.isArray(res) ? res : []);
            } catch {
                setSearchResults([]);
            } finally {
                setSearching(false);
            }
        }, 300);

        return () => clearTimeout(timer);
    }, [searchQuery, isOpen]);

    if (!isOpen) return null;

    const handleCopyCode = () => {
        if (!friendData.friend_code) return;
        navigator.clipboard.writeText(friendData.friend_code);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleSendRequest = async (identifier) => {
        setBusyId(identifier);
        setFeedback({ type: '', text: '' });
        try {
            const res = await sendFriendRequest(identifier);
            setFeedback({
                type: 'success',
                text: res?.status === 'ACCEPTED' ? 'Friend request accepted!' : 'Friend request sent!',
            });
            await loadFriendState();
            if (searchQuery.trim().length >= 2) {
                const updated = await searchStudents(searchQuery.trim());
                setSearchResults(Array.isArray(updated) ? updated : []);
            }
            if (onFriendsChanged) onFriendsChanged();
        } catch (err) {
            setFeedback({ type: 'error', text: err?.message || 'Unable to send friend request.' });
        } finally {
            setBusyId('');
        }
    };

    const handleAccept = async (friendshipId) => {
        setBusyId(friendshipId);
        setFeedback({ type: '', text: '' });
        try {
            await acceptFriendRequest(friendshipId);
            setFeedback({ type: 'success', text: 'Friend added!' });
            await loadFriendState();
            if (searchQuery.trim().length >= 2) {
                const updated = await searchStudents(searchQuery.trim());
                setSearchResults(Array.isArray(updated) ? updated : []);
            }
            if (onFriendsChanged) onFriendsChanged();
        } catch (err) {
            setFeedback({ type: 'error', text: err?.message || 'Unable to accept request.' });
        } finally {
            setBusyId('');
        }
    };

    const handleRemove = async (friendshipId, label = 'Removed') => {
        setBusyId(friendshipId);
        setFeedback({ type: '', text: '' });
        try {
            await removeFriendship(friendshipId);
            setFeedback({ type: 'success', text: label });
            await loadFriendState();
            if (searchQuery.trim().length >= 2) {
                const updated = await searchStudents(searchQuery.trim());
                setSearchResults(Array.isArray(updated) ? updated : []);
            }
            if (onFriendsChanged) onFriendsChanged();
        } catch (err) {
            setFeedback({ type: 'error', text: err?.message || 'Action failed.' });
        } finally {
            setBusyId('');
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#050b18]/80 backdrop-blur-sm p-4">
            <div className="w-full max-w-xl rounded-3xl bg-[#0D1F44] border border-[#D8B878]/40 shadow-2xl overflow-hidden flex flex-col max-h-[88vh] max-md:max-h-[90dvh]">
                {/* Modal Header */}
                <div className="flex items-center justify-between px-6 py-4 border-b border-[#D8B878]/20 bg-[#09152E]/60 max-md:px-4 max-md:py-3">
                    <div className="flex items-center gap-2.5">
                        <Users className="w-5 h-5 text-[#D8B878]" />
                        <h2 className="text-lg font-black text-[#FAF6EE]">Add & Manage Friends</h2>
                    </div>
                    <button
                        onClick={onClose}
                        className="p-1.5 rounded-xl text-[#A9B8D6] hover:text-[#FAF6EE] hover:bg-white/10 transition"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Scrollable Body */}
                <div className="p-6 overflow-y-auto space-y-6 max-md:p-4 max-md:space-y-4">
                    {/* Your Friend Code Banner */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#09152E] border border-[#D8B878]/30">
                        <div>
                            <p className="text-[11px] font-bold uppercase tracking-wider text-[#A9B8D6]">
                                Your Friend Code
                            </p>
                            <p className="text-lg font-black text-[#D8B878] tracking-widest mt-0.5">
                                {friendData.friend_code || 'LOADING...'}
                            </p>
                        </div>
                        <button
                            onClick={handleCopyCode}
                            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#D8B878] hover:bg-[#e5c98f] text-[#09152E] text-xs font-black transition"
                        >
                            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                            {copied ? 'Copied!' : 'Copy Code'}
                        </button>
                    </div>

                    {/* Search Input */}
                    <div>
                        <label className="block text-xs font-bold text-[#FAF6EE] mb-2">
                            Search by Username or Friend Code
                        </label>
                        <div className="relative">
                            <Search className="w-4 h-4 text-[#A9B8D6] absolute left-3.5 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder="e.g. Tan Mei Xin or CLUTCH-8A4F2"
                                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#09152E] border border-[#D8B878]/30 text-sm text-[#FAF6EE] placeholder-[#A9B8D6]/50 focus:outline-none focus:border-[#D8B878]"
                            />
                        </div>

                        {feedback.text && (
                            <p
                                className={`mt-2 text-xs font-semibold ${feedback.type === 'error' ? 'text-rose-400' : 'text-emerald-400'
                                    }`}
                            >
                                {feedback.text}
                            </p>
                        )}

                        {/* Search Results */}
                        {searchQuery.trim().length >= 2 && (
                            <div className="mt-3 rounded-2xl bg-[#09152E]/90 border border-[#D8B878]/20 divide-y divide-[#D8B878]/10">
                                {searching ? (
                                    <p className="p-4 text-xs text-[#A9B8D6] text-center">Searching challengers...</p>
                                ) : searchResults.length === 0 ? (
                                    <p className="p-4 text-xs text-[#A9B8D6] text-center">
                                        No student found matching "{searchQuery.trim()}".
                                    </p>
                                ) : (
                                    searchResults.map((student) => (
                                        <div
                                            key={student.user_id}
                                            className="flex items-center justify-between gap-3 p-3.5"
                                        >
                                            <div className="flex items-center gap-3 min-w-0">
                                                <RankCrest tierName={student.rank_tier} size="sm" />
                                                <div className="truncate">
                                                    <p className="font-bold text-sm text-[#FAF6EE] truncate">
                                                        {student.username}
                                                    </p>
                                                    <p className="text-[11px] text-[#A9B8D6]">
                                                        {student.friend_code} • {student.stars} Stars
                                                    </p>
                                                </div>
                                            </div>

                                            {student.relationship === 'ACCEPTED' ? (
                                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 text-xs font-bold">
                                                    <UserCheck className="w-3.5 h-3.5" />
                                                    Friends
                                                </span>
                                            ) : student.relationship === 'PENDING_SENT' ? (
                                                <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 text-xs font-bold">
                                                    <Clock className="w-3.5 h-3.5" />
                                                    Pending
                                                </span>
                                            ) : student.relationship === 'PENDING_RECEIVED' ? (
                                                <button
                                                    onClick={() => handleAccept(student.friendship_id)}
                                                    disabled={busyId === student.friendship_id}
                                                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#09152E] text-xs font-black transition"
                                                >
                                                    Accept
                                                </button>
                                            ) : (
                                                <button
                                                    onClick={() => handleSendRequest(student.user_id)}
                                                    disabled={busyId === student.user_id}
                                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#D8B878] hover:bg-[#e5c98f] text-[#09152E] text-xs font-black transition"
                                                >
                                                    <UserPlus className="w-3.5 h-3.5" />
                                                    Add
                                                </button>
                                            )}
                                        </div>
                                    ))
                                )}
                            </div>
                        )}
                    </div>

                    {/* Incoming Friend Requests */}
                    {friendData.incoming_requests.length > 0 && (
                        <div>
                            <h3 className="text-xs font-black uppercase tracking-wider text-[#D8B878] mb-2.5">
                                Incoming Requests ({friendData.incoming_requests.length})
                            </h3>
                            <div className="space-y-2">
                                {friendData.incoming_requests.map((req) => (
                                    <div
                                        key={req.friendship_id}
                                        className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#09152E] border border-[#D8B878]/30"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <RankCrest tierName={req.rank_tier} size="sm" />
                                            <div className="truncate">
                                                <p className="font-bold text-sm text-[#FAF6EE] truncate">{req.username}</p>
                                                <p className="text-[11px] text-[#A9B8D6]">{req.friend_code}</p>
                                            </div>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <button
                                                onClick={() => handleAccept(req.friendship_id)}
                                                disabled={busyId === req.friendship_id}
                                                className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#09152E] text-xs font-black transition"
                                            >
                                                Accept
                                            </button>
                                            <button
                                                onClick={() => handleRemove(req.friendship_id, 'Request declined.')}
                                                disabled={busyId === req.friendship_id}
                                                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-500/25 text-[#FAF6EE] hover:text-rose-300 text-xs font-bold transition"
                                            >
                                                Decline
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Accepted Friends List */}
                    <div>
                        <h3 className="text-xs font-black uppercase tracking-wider text-[#A9B8D6] mb-2.5">
                            Your Friends ({friendData.friends.length})
                        </h3>
                        {friendData.friends.length === 0 ? (
                            <div className="text-center py-8 px-4 rounded-2xl bg-[#09152E]/60 border border-[#D8B878]/15">
                                <p className="text-sm font-bold text-[#FAF6EE]">No friends added yet</p>
                                <p className="text-xs text-[#A9B8D6] mt-1">
                                    Search a classmate above or share your Friend Code to compare ranks!
                                </p>
                            </div>
                        ) : (
                            <div className="space-y-2">
                                {friendData.friends.map((f) => (
                                    <div
                                        key={f.friendship_id}
                                        className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[#09152E]/80 border border-[#D8B878]/15"
                                    >
                                        <div className="flex items-center gap-3 min-w-0">
                                            <RankCrest tierName={f.rank_tier} size="sm" />
                                            <div className="truncate">
                                                <p className="font-bold text-sm text-[#FAF6EE] truncate">{f.username}</p>
                                                <div className="flex items-center gap-3 text-[11px] text-[#A9B8D6] mt-0.5">
                                                    <span className="flex items-center gap-1 text-[#D8B878] font-bold">
                                                        <Star className="w-3 h-3 fill-[#D8B878]" />
                                                        {f.stars}
                                                    </span>
                                                    <span className="flex items-center gap-1 text-orange-400 font-bold">
                                                        <Flame className="w-3 h-3 fill-orange-400" />
                                                        {f.current_streak}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            onClick={() => handleRemove(f.friendship_id, 'Friend removed.')}
                                            disabled={busyId === f.friendship_id}
                                            title="Remove friend"
                                            className="p-2 rounded-xl text-[#A9B8D6] hover:text-rose-400 hover:bg-rose-500/15 transition"
                                        >
                                            <UserMinus className="w-4 h-4" />
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}