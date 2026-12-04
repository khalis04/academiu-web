import React, { useState, useEffect } from 'react';
import { User, Mail, Clock, CheckCircle2, Shield, RotateCcw, Save, Lock, LogIn, AlertCircle } from 'lucide-react';
import { updateProfile, changePassword, updatePreferences } from '../api/endpoints';

export default function SettingsTab({ user, isGuest = false, preferences, onPreferencesSaved, onRequireSignIn, onNavigate, onProfileUpdated }) {
    const [username, setUsername] = useState(user?.name || 'Player');
    const [email, setEmail] = useState(user?.email || 'you@example.com');
    const [defaultFormat, setDefaultFormat] = useState(preferences?.defaultFormat || 'MCQ');
    const [defaultTimer, setDefaultTimer] = useState(preferences?.defaultTimer !== false);
    const [dailyReminder, setDailyReminder] = useState(preferences?.dailyReminder !== false);
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [savedToast, setSavedToast] = useState(false);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (user && !isGuest) {
            setUsername(user.name || 'Player');
            setEmail(user.email || '');
        }
    }, [user, isGuest]);

    useEffect(() => {
        if (!preferences) return;
        setDefaultFormat(preferences.defaultFormat || 'MCQ');
        setDefaultTimer(preferences.defaultTimer !== false);
        setDailyReminder(preferences.dailyReminder !== false);
    }, [preferences]);

    if (isGuest) {
        return (
            <div className="game-fit items-center justify-center">
                <div className="game-card-sys rounded-2xl p-6 max-w-md w-full text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                        <Lock className="w-7 h-7" />
                    </div>
                    <div className="space-y-1.5">
                        <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 px-3 py-0.5 rounded-full">
                            Guest Mode
                        </span>
                        <h2 className="text-xl font-black text-slate-900">Sign In Required</h2>
                        <p className="text-xs text-slate-500">
                            Sign in or create an account to save your profile, folders, and rank progression.
                        </p>
                    </div>
                    <div className="space-y-2 pt-1">
                        <button
                            type="button"
                            onClick={onRequireSignIn}
                            className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition inline-flex items-center justify-center gap-2"
                        >
                            <LogIn className="w-4 h-4" /> Sign In / Sign Up
                        </button>
                        <button
                            type="button"
                            onClick={() => onNavigate && onNavigate('dashboard')}
                            className="w-full py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-bold transition"
                        >
                            Back to Lobby
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const handleSave = async (e) => {
        e.preventDefault();
        setError('');
        setSavedToast(false);

        const cleanName = username.trim();
        const cleanEmail = email.trim();
        if (!cleanName) {
            setError('Please enter your name.');
            return;
        }
        if (!cleanEmail.includes('@')) {
            setError('Please enter a valid email address.');
            return;
        }
        if (newPassword) {
            if (!currentPassword) {
                setError('Enter your current password to set a new one.');
                return;
            }
            if (newPassword.length < 6) {
                setError('Password must be at least 6 characters long.');
                return;
            }
            if (newPassword !== confirmPassword) {
                setError('Passwords do not match.');
                return;
            }
        }

        setSaving(true);
        try {
            if (cleanName !== (user?.name || '') || cleanEmail !== (user?.email || '')) {
                const updated = await updateProfile({ name: cleanName, email: cleanEmail });
                if (onProfileUpdated) onProfileUpdated(updated);
            }
            const nextPreferences = { defaultFormat, defaultTimer, dailyReminder };
            await updatePreferences(nextPreferences);
            if (onPreferencesSaved) onPreferencesSaved(nextPreferences);
            if (newPassword) {
                await changePassword({ currentPassword, newPassword });
                setCurrentPassword('');
                setNewPassword('');
                setConfirmPassword('');
            }
            setSavedToast(true);
            setTimeout(() => setSavedToast(false), 3000);
        } catch (err) {
            setError(err?.detail || 'Could not save. Please try again.');
        } finally {
            setSaving(false);
        }
    };

    const handleReset = async () => {
        const next = { defaultFormat: 'MCQ', defaultTimer: true, dailyReminder: true };
        setDefaultFormat(next.defaultFormat);
        setDefaultTimer(next.defaultTimer);
        setDailyReminder(next.dailyReminder);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setError('');
        try {
            await updatePreferences(next);
            if (onPreferencesSaved) onPreferencesSaved(next);
            setSavedToast(true);
            setTimeout(() => setSavedToast(false), 3000);
        } catch (err) {
            setError(err?.detail || 'Could not reset. Please try again.');
        }
    };

    return (
        <div className="game-fit text-slate-800">
            <div className="flex items-center justify-between gap-3 shrink-0">
                <div>
                    <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">Options</h1>
                    <p className="text-xs text-slate-500">Profile, match defaults, and security</p>
                </div>

                {savedToast && (
                    <div className="inline-flex items-center gap-1.5 bg-emerald-50 border border-emerald-200 text-emerald-700 px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0">
                        <CheckCircle2 className="w-4 h-4" /> Saved
                    </div>
                )}
            </div>

            {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 shrink-0">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <form onSubmit={handleSave} className="flex-1 min-h-0 flex flex-col gap-3">
                <div className="game-fit-body grid grid-cols-1 lg:grid-cols-3 gap-3 content-start lg:content-stretch">
                    {/* USER CONTENT: Profile */}
                    <div className="game-card-user rounded-2xl p-5 space-y-4">
                        <h2 className="text-xs font-black uppercase tracking-wider text-[#D8B878] flex items-center gap-2 pb-2 border-b border-slate-100">
                            <User className="w-4 h-4" /> Profile
                        </h2>
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">Username</label>
                            <div className="relative">
                                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">Email</label>
                            <div className="relative">
                                <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="w-full pl-10 pr-3 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none"
                                />
                            </div>
                        </div>
                    </div>

                    {/* USER CONTENT: Drill Defaults */}
                    <div className="game-card-user rounded-2xl p-5 space-y-4">
                        <h2 className="text-xs font-black uppercase tracking-wider text-[#D8B878] flex items-center gap-2 pb-2 border-b border-slate-100">
                            <Clock className="w-4 h-4" /> Match Defaults
                        </h2>
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">Default Format</label>
                            <div className="grid grid-cols-2 gap-2">
                                {['MCQ', 'Fill-in-the-Blank'].map((fmt) => (
                                    <button
                                        type="button"
                                        key={fmt}
                                        onClick={() => setDefaultFormat(fmt)}
                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${defaultFormat === fmt ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 text-slate-600 border-slate-200'
                                            }`}
                                    >
                                        {fmt}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">Default Timer</label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setDefaultTimer(true)}
                                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${defaultTimer ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-slate-50 text-slate-600 border-slate-200'
                                        }`}
                                >
                                    Countdown
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setDefaultTimer(false)}
                                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${!defaultTimer ? 'bg-blue-600 text-white border-blue-600' : 'bg-slate-50 text-slate-600 border-slate-200'
                                        }`}
                                >
                                    Count Up
                                </button>
                            </div>
                        </div>

                        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                            <span className="text-xs font-bold text-slate-800">Daily Reminder</span>
                            <button
                                type="button"
                                onClick={() => setDailyReminder(!dailyReminder)}
                                className={`px-3 py-1 rounded-lg text-xs font-bold transition ${dailyReminder ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-600'
                                    }`}
                            >
                                {dailyReminder ? 'On' : 'Off'}
                            </button>
                        </div>
                    </div>

                    {/* USER CONTENT: Security */}
                    <div className="game-card-user rounded-2xl p-5 space-y-4">
                        <h2 className="text-xs font-black uppercase tracking-wider text-[#D8B878] flex items-center gap-2 pb-2 border-b border-slate-100">
                            <Shield className="w-4 h-4" /> Security
                        </h2>
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">Current Password</label>
                            <input
                                type="password"
                                value={currentPassword}
                                onChange={(e) => setCurrentPassword(e.target.value)}
                                placeholder="Required to change password"
                                className="w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">New Password</label>
                            <input
                                type="password"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="Leave empty to keep current"
                                className="w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-700 mb-1.5">Confirm Password</label>
                            <input
                                type="password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="Repeat new password"
                                className="w-full px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm focus:outline-none"
                            />
                        </div>
                    </div>
                </div>

                <div className="flex items-center justify-end gap-2.5 shrink-0">
                    <button
                        type="button"
                        onClick={handleReset}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
                    >
                        <RotateCcw className="w-3.5 h-3.5" /> Reset
                    </button>
                    <button
                        type="submit"
                        disabled={saving}
                        className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Changes'}
                    </button>
                </div>
            </form>
        </div>
    );
}
