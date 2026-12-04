import React, { useState, useEffect, useRef } from 'react';
import {
    Upload,
    Clock,
    Star,
    CheckCircle2,
    XCircle,
    RotateCcw,
    FastForward,
    LogOut,
    Eye,
    AlertCircle,
    FileCheck,
    FolderPlus,
    FileText,
    Trash2,
    Swords,
    Sparkles,
    Folder,
    Flame,
    Lock
} from 'lucide-react';
import { RankCrest } from '../App';
import { detectSubtopics, verifySubtopic, createDrill, submitDrill } from '../api/endpoints';
import { mapDrillResult } from '../api/mappers';

const MAX_FILES = 5;
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.pdf', '.pptx', '.txt'];

export default function QuestionGenerator({
    rankInfo,
    registeredSubjects = [],
    replayDrillFile,
    onClearReplay,
    onCompleteDrill,
    onNavigate,
    isGuest = false,
    defaultFormat = 'MCQ',
    defaultTimer = true,
    countdownMinutes = 5,
    passTarget = 60
}) {
    const [selectedSubjectId, setSelectedSubjectId] = useState(
        registeredSubjects.length > 0 ? registeredSubjects[0].id : ''
    );
    const [attachedFiles, setAttachedFiles] = useState([]);
    const [format, setFormat] = useState(defaultFormat);
    const [subtopic, setSubtopic] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [detecting, setDetecting] = useState(false);
    const [timerOn, setTimerOn] = useState(defaultTimer);
    const [formError, setFormError] = useState('');
    const [isRedoMode, setIsRedoMode] = useState(false);
    const [redoDrillId, setRedoDrillId] = useState(null);

    // Phases: 'setup' | 'loading' | 'playing' | 'result' | 'review'
    const [phase, setPhase] = useState('setup');
    const [questions, setQuestions] = useState([]);
    const [drillId, setDrillId] = useState(null);
    const [currentIdx, setCurrentIdx] = useState(0);
    const [userAnswers, setUserAnswers] = useState({});
    const [seconds, setSeconds] = useState(0);
    const [submitting, setSubmitting] = useState(false);
    const [lastResult, setLastResult] = useState(null);
    const [review, setReview] = useState([]);
    const startedAtRef = useRef(0);
    const limitRef = useRef(0);

    const selectedSubject = registeredSubjects.find((s) => s.id === selectedSubjectId);
    const isReadyToStart = Boolean(selectedSubjectId) && attachedFiles.length > 0;

    // Keep the subject selection valid as folders change.
    useEffect(() => {
        if (!selectedSubjectId && registeredSubjects.length > 0) {
            setSelectedSubjectId(registeredSubjects[0].id);
        }
    }, [registeredSubjects, selectedSubjectId]);

    // Saved preferences are the defaults for every new Match Setup.
    useEffect(() => {
        if (phase !== 'setup') return;
        setFormat(defaultFormat);
        setTimerOn(defaultTimer);
    }, [defaultFormat, defaultTimer, phase]);

    // Redo: prefill subject, subtopic, format, and previous study materials.
    useEffect(() => {
        if (!replayDrillFile) return;

        const matching = registeredSubjects.find(
            (s) => s.name.trim().toLowerCase() === (replayDrillFile.topic || '').trim().toLowerCase()
        );
        if (matching) setSelectedSubjectId(matching.id);

        setSubtopic(replayDrillFile.subtopic || '');
        setFormat(replayDrillFile.format === 'Fill-in-the-Blank' ? 'Fill-in-the-Blank' : 'MCQ');

        let prevFiles = [];
        if (Array.isArray(replayDrillFile.files) && replayDrillFile.files.length > 0) {
            prevFiles = replayDrillFile.files.map((f, idx) => ({
                id: `prev-${Date.now()}-${idx}`,
                name: f.name,
                file: f,
                isPrevious: true
            }));
        } else if (replayDrillFile.fileName) {
            prevFiles = replayDrillFile.fileName
                .split(/\s*(?:,|\+)\s*/)
                .map((name) => name.trim())
                .filter(Boolean)
                .map((name, idx) => ({
                    id: `prev-${Date.now()}-${idx}`,
                    name,
                    file: null,
                    isPrevious: true
                }));
        }

        setAttachedFiles(prevFiles.slice(0, MAX_FILES));
        setIsRedoMode(true);
        setRedoDrillId(replayDrillFile.id || replayDrillFile.drillId || null);
        setSuggestions([]);
        setFormError('');
        setPhase('setup');
        if (onClearReplay) onClearReplay();
    }, [replayDrillFile, onClearReplay, registeredSubjects]);

    // Countdown / count-up while playing.
    useEffect(() => {
        if (phase !== 'playing') return undefined;
        const tick = () => {
            const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
            setSeconds(timerOn ? Math.max(0, limitRef.current - elapsed) : elapsed);
        };
        tick();
        const interval = setInterval(tick, 1000);
        return () => clearInterval(interval);
    }, [phase, timerOn]);

    // Auto-submit when the countdown reaches zero.
    useEffect(() => {
        if (phase === 'playing' && timerOn && seconds === 0) {
            handleSubmitDrill(true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [seconds, phase, timerOn]);

    const formatTime = (secs) => {
        const safeSecs = Math.max(0, secs);
        const mins = String(Math.floor(safeSecs / 60)).padStart(2, '0');
        const rem = String(safeSecs % 60).padStart(2, '0');
        return `${mins}:${rem}`;
    };

    const runDetect = async (files) => {
        if (isRedoMode) return;
        const realFiles = files.filter((f) => f.file).map((f) => f.file);
        if (realFiles.length === 0) return;
        setDetecting(true);
        setSuggestions([]);
        try {
            const data = await detectSubtopics(realFiles, selectedSubject?.name);
            setSuggestions(data?.subtopics || []);
        } catch {
            setSuggestions([]);
        } finally {
            setDetecting(false);
        }
    };

    const handleAddFiles = (e) => {
        const selected = Array.from(e.target.files || []);
        if (selected.length === 0) return;

        const errors = [];
        const valid = [];
        selected.forEach((file) => {
            const lower = file.name.toLowerCase();
            if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
                errors.push(`${file.name}: only .pdf, .pptx and .txt files are allowed`);
            } else if (file.size > MAX_BYTES) {
                errors.push(`${file.name}: each file must be at most 10 MB`);
            } else {
                valid.push({ id: `upload-${Date.now()}-${Math.random()}`, name: file.name, file });
            }
        });

        const next = [...attachedFiles, ...valid].slice(0, MAX_FILES);
        if (next.length < [...attachedFiles, ...valid].length) {
            errors.push(`At most ${MAX_FILES} files per drill.`);
        }
        setAttachedFiles(next);
        setFormError(errors.join(' '));
        e.target.value = '';

        runDetect(next);
    };

    const handleRemoveFile = (fileId) => {
        setAttachedFiles((prev) => prev.filter((item) => item.id !== fileId));
        setSuggestions([]);
    };

    const generateDrill = async () => {
        setFormError('');
        setPhase('loading');
        try {
            const data = await createDrill({
                subjectId: selectedSubjectId,
                subtopic: subtopic.trim(),
                format,
                timerOn,
                files: attachedFiles.filter((f) => f.file).map((f) => f.file),
                ...(isRedoMode && redoDrillId
                    ? {
                        redoDrillId,
                        keptPreviousFiles: attachedFiles
                            .filter((f) => f.isPrevious)
                            .map((f) => f.name)
                    }
                    : {})
            });
            setDrillId(data.drillId);
            setQuestions(data.questions || []);
            setUserAnswers({});
            setCurrentIdx(0);
            const limit = Math.max(1, Number(countdownMinutes) || 5) * 60;
            limitRef.current = limit;
            startedAtRef.current = Date.now();
            setSeconds(timerOn ? limit : 0);
            setPhase('playing');
        } catch (err) {
            setPhase('setup');
            setFormError(
                err?.status === 429 || err?.status === 503
                    ? 'The AI is busy, try again in a minute.'
                    : err?.detail || 'Could not generate the drill. Please try again.'
            );
        }
    };

    const handleStartDrill = async (e) => {
        if (e) e.preventDefault();
        if (!isReadyToStart) {
            setFormError('Select a folder and attach at least one study file.');
            return;
        }
        setFormError('');

        const typedSubtopic = subtopic.trim();
        const realFiles = attachedFiles.filter((f) => f.file).map((f) => f.file);
        if (!isRedoMode && typedSubtopic && !suggestions.includes(typedSubtopic) && realFiles.length > 0) {
            try {
                const checked = await verifySubtopic(realFiles, typedSubtopic);
                if (checked && checked.exists === false) {
                    setFormError(
                        'This subtopic was not found in the uploaded material. Pick a suggestion or try another name.'
                    );
                    return;
                }
            } catch (err) {
                setFormError(err?.detail || 'Could not verify the subtopic. Please try again.');
                return;
            }
        }

        await generateDrill();
    };

    const handleSubmitDrill = async (autoSubmitted = false) => {
        if (!drillId || submitting) return;
        setSubmitting(true);
        try {
            const answers = questions.map((q) => ({
                questionId: q.id,
                answer: userAnswers[q.id] || ''
            }));
            const timeSpentSeconds = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));

            const data = await submitDrill(drillId, { answers, timeSpentSeconds, autoSubmitted });

            const subjectName = selectedSubject?.name || '';
            const fileName = attachedFiles.map((f) => f.name).join(' + ') || 'Study_Material.pdf';
            setLastResult(
                mapDrillResult(data.result, {
                    topic: subjectName,
                    subtopic: subtopic.trim() || 'Full Material Overview',
                    fileName,
                    format,
                })
            );
            setReview(data.review || []);
            setFormError('');
            setPhase('result');
            if (onCompleteDrill) onCompleteDrill({ result: data.result });
        } catch (err) {
            setPhase('result');
            setFormError(err?.detail || 'Could not submit the drill. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleRetry = async () => {
        await generateDrill();
    };

    const handleNextDrill = () => {
        setSubtopic('');
        setAttachedFiles([]);
        setSuggestions([]);
        setLastResult(null);
        setReview([]);
        setIsRedoMode(false);
        setRedoDrillId(null);
        setPhase('setup');
    };

    // GATEKEEPER (SYSTEM INFO)
    if (phase === 'setup' && registeredSubjects.length === 0) {
        return (
            <div className="game-fit items-center justify-center">
                <div className="game-card-sys rounded-2xl p-8 max-w-md text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
                        <FolderPlus className="w-7 h-7" />
                    </div>
                    <h2 className="text-xl font-black text-slate-900">No Subject Folders</h2>
                    <p className="text-xs text-slate-500">
                        Create a subject folder first so your drills have a home.
                    </p>
                    <button
                        type="button"
                        onClick={() => onNavigate('registration')}
                        className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
                    >
                        Create Subject Folder
                    </button>
                </div>
            </div>
        );
    }

    // -----------------------------------------------------------------
    // PHASE 1: SETUP (USER CONTENT)
    // -----------------------------------------------------------------
    if (phase === 'setup') {
        return (
            <div className="game-fit text-slate-800">
                <div className="flex items-center justify-between gap-3 shrink-0">
                    <div>
                        <h1 className="text-xl md:text-2xl font-black text-slate-900 tracking-tight">
                            {isRedoMode ? 'Redo Match Setup' : 'Match Setup'}
                        </h1>
                        <p className="text-xs text-slate-500">
                            {isRedoMode
                                ? 'Subject and subtopic are locked for this redo. You can edit format, timer, and study notes.'
                                : 'Configure rules and attach study notes'}
                        </p>
                    </div>
                </div>

                <form
                    onSubmit={handleStartDrill}
                    noValidate
                    className="flex-1 min-h-0 game-card-user rounded-2xl p-5 flex flex-col gap-4"
                >
                    {formError && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2 shrink-0">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{formError}</span>
                        </div>
                    )}

                    <div className="game-fit-body grid grid-cols-1 lg:grid-cols-2 gap-6">
                        {/* Left: Match Rules */}
                        <div className="space-y-4">
                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                        Subject Folder
                                        {isRedoMode && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded">
                                                <Lock className="w-2.5 h-2.5" /> Locked
                                            </span>
                                        )}
                                    </label>
                                    {!isRedoMode && (
                                        <button
                                            type="button"
                                            onClick={() => onNavigate('registration')}
                                            className="text-[11px] font-bold text-[#D8B878] hover:underline"
                                        >
                                            + New Folder
                                        </button>
                                    )}
                                </div>
                                <select
                                    value={selectedSubjectId}
                                    disabled={isRedoMode}
                                    onChange={(e) => {
                                        setSelectedSubjectId(e.target.value);
                                        if (formError) setFormError('');
                                    }}
                                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold focus:outline-none ${isRedoMode ? 'opacity-60 cursor-not-allowed' : ''
                                        }`}
                                >
                                    {registeredSubjects.map((sub) => (
                                        <option key={sub.id} value={sub.id}>
                                            {sub.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1.5">
                                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                        Subtopic Focus
                                        {isRedoMode && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded">
                                                <Lock className="w-2.5 h-2.5" /> Locked
                                            </span>
                                        )}
                                    </label>
                                    {!isRedoMode && <span className="text-[11px] text-slate-400">Optional</span>}
                                </div>
                                {!isRedoMode && detecting && (
                                    <div className="text-[11px] text-slate-400 mb-1.5">
                                        Detecting subtopics…
                                    </div>
                                )}
                                {!isRedoMode && suggestions.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5 mb-1.5">
                                        {suggestions.map((name) => (
                                            <button
                                                key={name}
                                                type="button"
                                                onClick={() => setSubtopic(name)}
                                                className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition ${subtopic === name
                                                    ? 'bg-blue-600 text-white border-blue-600'
                                                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                                    }`}
                                            >
                                                {name}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                <input
                                    type="text"
                                    value={subtopic}
                                    disabled={isRedoMode}
                                    readOnly={isRedoMode}
                                    onChange={(e) => setSubtopic(e.target.value)}
                                    placeholder="e.g. Subnet Masking, 3NF Normalization"
                                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none ${isRedoMode ? 'opacity-60 cursor-not-allowed' : ''
                                        }`}
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                                    Question Format
                                </label>
                                <div className="grid grid-cols-2 gap-2.5">
                                    {['MCQ', 'Fill-in-the-Blank'].map((fmt) => (
                                        <button
                                            type="button"
                                            key={fmt}
                                            onClick={() => setFormat(fmt)}
                                            className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition ${format === fmt
                                                ? 'bg-blue-600 text-white border-blue-600'
                                                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                                }`}
                                        >
                                            {fmt}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-700 mb-1.5">Timer Mode</label>
                                <div className="grid grid-cols-2 gap-2.5">
                                    <button
                                        type="button"
                                        onClick={() => setTimerOn(true)}
                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition ${timerOn
                                            ? 'bg-emerald-600 text-white border-emerald-600'
                                            : 'bg-slate-50 text-slate-600 border-slate-200'
                                            }`}
                                    >
                                        <Clock className="w-3.5 h-3.5" /> {countdownMinutes}m Countdown
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setTimerOn(false)}
                                        className={`py-2.5 px-3 rounded-xl text-xs font-bold border flex items-center justify-center gap-1.5 transition ${!timerOn
                                            ? 'bg-blue-600 text-white border-blue-600'
                                            : 'bg-slate-50 text-slate-600 border-slate-200'
                                            }`}
                                    >
                                        <Clock className="w-3.5 h-3.5" /> Count Up
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Right: Materials */}
                        <div className="flex flex-col min-h-[200px] lg:min-h-0">
                            <div className="flex items-center justify-between mb-1.5 shrink-0">
                                <label className="text-xs font-bold text-slate-700">Study Materials</label>
                                <span className="text-[11px] font-semibold text-slate-400">
                                    {attachedFiles.length} attached
                                </span>
                            </div>

                            <label
                                className={`flex flex-col items-center justify-center border-2 border-dashed rounded-2xl p-6 cursor-pointer transition shrink-0 ${attachedFiles.length > 0
                                    ? 'border-emerald-400 bg-emerald-50/30'
                                    : 'border-slate-200 hover:border-blue-400 bg-slate-50/60'
                                    }`}
                            >
                                {attachedFiles.length > 0 ? (
                                    <FileCheck className="w-6 h-6 text-emerald-600 mb-1.5" />
                                ) : (
                                    <Upload className="w-6 h-6 text-[#D8B878] mb-1.5" />
                                )}
                                <span className="text-xs font-bold text-slate-900">
                                    {attachedFiles.length > 0 ? 'Add more notes' : 'Drop or click to upload notes'}
                                </span>
                                <span className="text-[11px] text-slate-500 mt-0.5">PDF, PPTX, TXT · max 10 MB each · 5 files</span>
                                <input
                                    type="file"
                                    multiple
                                    accept=".pdf,.pptx,.txt"
                                    onChange={handleAddFiles}
                                    className="hidden"
                                />
                            </label>

                            <p className="text-[11px] font-bold text-amber-700 mt-1.5">
                                Do not upload private or personal documents.
                            </p>

                            {attachedFiles.length > 0 && (
                                <div className="game-scroll mt-3 space-y-2 flex-1 pr-1 max-h-48 lg:max-h-none">
                                    {attachedFiles.map((item) => (
                                        <div
                                            key={item.id}
                                            className="flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                                        >
                                            <div className="flex items-center gap-2 min-w-0">
                                                <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                                                <span className="font-semibold text-slate-900 truncate">{item.name}</span>
                                                {item.isPrevious && (
                                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-400 border border-blue-400/30 shrink-0">
                                                        Previous
                                                    </span>
                                                )}
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => handleRemoveFile(item.id)}
                                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                                                aria-label={`Remove ${item.name}`}
                                            >
                                                <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 shrink-0">
                        <span className="text-[11px] text-slate-500">
                            {isGuest
                                ? 'Sign up to practise'
                                : isReadyToStart
                                    ? 'Ready to enter arena'
                                    : 'Attach at least 1 file to start'}
                        </span>
                        <div className="flex items-center gap-2.5">
                            <button
                                type="button"
                                onClick={() => onNavigate('dashboard')}
                                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!isReadyToStart || isGuest}
                                className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                Start Ranked Drill
                            </button>
                        </div>
                    </div>
                </form>
            </div>
        );
    }

    // -----------------------------------------------------------------
    // PHASE 1.5: MATCH LOADING (REAL REQUEST)
    // -----------------------------------------------------------------
    if (phase === 'loading') {
        const displaySubtopic = subtopic.trim() || 'Full Material Overview';

        return (
            <div className="game-fit items-center justify-center text-white">
                <div className="w-full max-w-2xl game-card-sys rounded-3xl p-6 md:p-8 shadow-2xl space-y-6">
                    <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-blue-300 bg-blue-500/15 border border-blue-500/30 px-3 py-1 rounded-full">
                            <Swords className="w-3.5 h-3.5" />
                            Match Loading
                        </span>
                        <span className="font-mono text-xs font-bold text-emerald-400 animate-pulse">
                            Generating…
                        </span>
                    </div>

                    <div className="grid grid-cols-3 items-center gap-4">
                        <div className="flex flex-col items-center text-center space-y-1">
                            <div className="animate-pulse">
                                <RankCrest tierName={rankInfo.currentTier.name} size="lg" />
                            </div>
                            <div className="text-sm font-black text-white">{rankInfo.currentTier.name}</div>
                            <div className="text-[11px] text-amber-400 font-bold">
                                {rankInfo.totalStars} Stars
                            </div>
                        </div>

                        <div className="flex flex-col items-center">
                            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-blue-600 to-indigo-500 flex items-center justify-center font-black text-lg">
                                VS
                            </div>
                            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-2">
                                AI Arena
                            </span>
                        </div>

                        <div className="bg-slate-900/80 border border-slate-700 rounded-2xl p-3.5 text-center space-y-1">
                            <span className="text-[10px] font-bold uppercase text-blue-400 block truncate">
                                {selectedSubject?.name || ''}
                            </span>
                            <div className="text-sm font-black text-white line-clamp-2">{displaySubtopic}</div>
                            <div className="flex items-center justify-center gap-1.5 pt-1 flex-wrap">
                                <span className="text-[10px] font-bold bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md border border-slate-700">
                                    {format}
                                </span>
                                <span className="text-[10px] font-bold bg-slate-800 text-slate-300 px-2 py-0.5 rounded-md border border-slate-700">
                                    {timerOn ? `${String(countdownMinutes).padStart(2, '0')}:00` : 'Count Up'}
                                </span>
                            </div>
                        </div>
                    </div>

                    <div className="pt-3 border-t border-slate-700/60 flex items-center justify-center gap-2 text-xs text-slate-400 text-center">
                        <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                        <span>Generating your questions…</span>
                    </div>
                </div>
            </div>
        );
    }

    // -----------------------------------------------------------------
    // PHASE 2: PLAYING
    // -----------------------------------------------------------------
    if (phase === 'playing') {
        const currentQ = questions[currentIdx];
        const displaySubtopic = subtopic.trim() || 'Full Material Overview';
        const isLowTime = timerOn && seconds <= 30;
        const selectedLetter = currentQ ? (userAnswers[currentQ.id] || '') : '';
        const selectedIndex = 'ABCD'.indexOf(selectedLetter);

        return (
            <div className="game-fit text-slate-800 max-w-4xl w-full mx-auto">
                {/* SYSTEM INFO: Match HUD */}
                <div className="game-card-sys px-4 py-3 rounded-2xl flex items-center justify-between gap-3 shrink-0">
                    <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase text-blue-600 inline-flex items-center gap-1">
                            <Folder className="w-3 h-3" /> {selectedSubject?.name || ''}
                        </span>
                        <h2 className="text-sm font-black text-slate-900 truncate">{displaySubtopic}</h2>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                        <div
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-mono font-bold border ${isLowTime
                                ? 'bg-rose-50 border-rose-200 text-rose-600 animate-pulse'
                                : 'bg-slate-100 border-slate-200 text-slate-800'
                                }`}
                        >
                            <Clock className={`w-3.5 h-3.5 ${isLowTime ? 'text-rose-600' : 'text-blue-600'}`} />
                            <span>{formatTime(seconds)}</span>
                        </div>

                        <button
                            type="button"
                            onClick={() => setPhase('setup')}
                            className="text-xs font-bold text-rose-600 hover:underline flex items-center gap-1"
                        >
                            <LogOut className="w-3.5 h-3.5" /> Quit
                        </button>
                    </div>
                </div>

                {/* USER CONTENT: Question Arena */}
                <div className="flex-1 min-h-0 game-card-user p-5 rounded-2xl flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-3 text-xs font-bold text-slate-400 shrink-0">
                        <span className="font-mono">
                            Question {currentIdx + 1} / {questions.length}
                        </span>
                        <div className="flex items-center gap-1 flex-wrap justify-end">
                            {questions.map((q, i) => (
                                <span
                                    key={q.id}
                                    className={`h-1.5 w-5 sm:w-6 rounded-full transition ${i === currentIdx
                                        ? 'bg-[#D8B878]'
                                        : userAnswers[q.id]
                                            ? 'bg-emerald-500'
                                            : 'bg-slate-300/40'
                                        }`}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="game-scroll flex-1 space-y-5 pr-1">
                        <h3 className="text-base md:text-lg font-bold text-slate-900 leading-relaxed">
                            {currentQ.question}
                        </h3>

                        {format === 'MCQ' ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {currentQ.options.map((opt, idx) => {
                                    const selected = selectedIndex === idx;
                                    return (
                                        <button
                                            type="button"
                                            key={opt}
                                            onClick={() =>
                                                setUserAnswers({
                                                    ...userAnswers,
                                                    [currentQ.id]: String.fromCharCode(65 + idx)
                                                })
                                            }
                                            className={`w-full text-left p-4 rounded-xl border text-xs sm:text-sm font-semibold transition ${selected
                                                ? 'bg-blue-50 border-[#D8B878] text-white'
                                                : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100'
                                                }`}
                                        >
                                            {opt}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <input
                                type="text"
                                value={userAnswers[currentQ.id] || ''}
                                onChange={(e) =>
                                    setUserAnswers({ ...userAnswers, [currentQ.id]: e.target.value })
                                }
                                placeholder="Type your answer..."
                                className="w-full px-4 py-3 rounded-xl border text-sm focus:outline-none"
                            />
                        )}
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 shrink-0">
                        <button
                            type="button"
                            disabled={currentIdx === 0}
                            onClick={() => setCurrentIdx((i) => i - 1)}
                            className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 disabled:opacity-40"
                        >
                            Previous
                        </button>

                        {currentIdx < questions.length - 1 ? (
                            <button
                                type="button"
                                onClick={() => setCurrentIdx((i) => i + 1)}
                                className="px-6 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold"
                            >
                                Next
                            </button>
                        ) : (
                            <button
                                type="button"
                                disabled={submitting}
                                onClick={() => handleSubmitDrill(false)}
                                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40"
                            >
                                {submitting ? 'Submitting…' : 'Submit Drill'}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // -----------------------------------------------------------------
    // PHASE 3 & 4: RESULT & SIDE-BY-SIDE REVIEW
    // -----------------------------------------------------------------
    const passed = lastResult ? lastResult.score >= passTarget : true;
    const isReviewing = phase === 'review';
    const finalStarDelta = lastResult ? lastResult.starDelta ?? lastResult.starsEarned : 0;

    return (
        <div
            className={`game-fit text-slate-800 w-full mx-auto ${isReviewing ? 'max-w-7xl' : 'max-w-3xl justify-center'
                }`}
        >
            {formError && lastResult && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center justify-between gap-2 shrink-0 mb-2">
                    <span className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        {formError}
                    </span>
                    <button
                        type="button"
                        onClick={() => handleSubmitDrill(false)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                    >
                        Try Again
                    </button>
                </div>
            )}

            <div
                className={`grid gap-3 min-h-0 ${isReviewing ? 'flex-1 grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'
                    }`}
            >
                {/* LEFT COLUMN (or centered solo card): Match Result */}
                {lastResult && (
                    <div
                        className={`${isReviewing ? 'lg:col-span-5' : ''} ${passed ? 'game-card-sys' : 'game-card-alert'
                            } rounded-2xl p-5 flex flex-col justify-between gap-4 min-h-0`}
                    >
                        <div className="space-y-4">
                            {/* Header + Rank Crest */}
                            <div className="flex items-center gap-4">
                                <RankCrest tierName={rankInfo.currentTier.name} size="lg" />
                                <div className="min-w-0 flex-1">
                                    <span
                                        className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${passed
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-rose-50 text-rose-700 border-rose-200'
                                            }`}
                                    >
                                        <Folder className="w-3 h-3" /> {lastResult.topic}{' '}
                                        {!passed && '• Weak Topic'}
                                    </span>
                                    <h1 className="text-lg md:text-xl font-black text-slate-900 mt-1 truncate">
                                        {lastResult.subtopic}
                                    </h1>
                                    <p className="text-xs text-slate-500 truncate">{lastResult.fileName}</p>
                                </div>
                            </div>

                            {/* Earned Stars */}
                            <div className="flex flex-col items-center justify-center gap-1.5 py-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                <div className="flex items-center gap-2">
                                    {[1, 2, 3].map((star) => (
                                        <Star
                                            key={star}
                                            className={`w-9 h-9 ${star <= lastResult.starsEarned
                                                ? 'text-amber-400 fill-amber-400'
                                                : 'text-slate-300'
                                                }`}
                                        />
                                    ))}
                                </div>
                                {lastResult.streakEvent && (
                                    <div
                                        className={`inline-flex items-center gap-1.5 text-[11px] font-black px-2.5 py-0.5 rounded-full ${finalStarDelta < 0
                                            ? 'bg-rose-500/20 text-rose-300 border border-rose-400/40'
                                            : 'bg-amber-500/20 text-[#F5D78E] border border-[#D8B878]/50'
                                            }`}
                                    >
                                        <Flame className="w-3.5 h-3.5" />
                                        <span>{lastResult.streakEvent}</span>
                                    </div>
                                )}
                            </div>

                            {/* KPI Grid */}
                            <div
                                className={`grid gap-2.5 text-center ${isReviewing ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
                                    }`}
                            >
                                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] uppercase font-bold text-slate-400">Correct</span>
                                    <div className="text-lg font-black font-mono text-slate-900">
                                        {lastResult.correct}/{lastResult.total}
                                    </div>
                                </div>
                                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] uppercase font-bold text-slate-400">Score</span>
                                    <div
                                        className={`text-lg font-black font-mono ${passed ? 'text-blue-600' : 'text-rose-600'
                                            }`}
                                    >
                                        {lastResult.score}%
                                    </div>
                                </div>
                                <div className="p-2.5 bg-slate-50 rounded-xl border border-slate-100">
                                    <span className="text-[10px] uppercase font-bold text-slate-400">Time</span>
                                    <div className="text-lg font-black font-mono text-slate-900">
                                        {lastResult.timeSpent}
                                    </div>
                                </div>
                                <div className="p-2.5 bg-amber-50/70 rounded-xl border border-amber-200">
                                    <span className="text-[10px] uppercase font-bold text-amber-700">Stars</span>
                                    <div
                                        className={`text-lg font-black font-mono ${finalStarDelta < 0 ? 'text-rose-600' : 'text-amber-600'
                                            }`}
                                    >
                                        {finalStarDelta > 0 ? `+${finalStarDelta}` : finalStarDelta}
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100">
                            <button
                                type="button"
                                onClick={() => setPhase(isReviewing ? 'result' : 'review')}
                                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
                            >
                                <Eye className="w-4 h-4 text-blue-600" />
                                {isReviewing ? 'Hide Review' : 'Review Answers'}
                            </button>
                            <button
                                type="button"
                                onClick={handleRetry}
                                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition"
                            >
                                <RotateCcw className="w-4 h-4" /> Retry
                            </button>
                            <button
                                type="button"
                                onClick={handleNextDrill}
                                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition"
                            >
                                <FastForward className="w-4 h-4" /> Next Drill
                            </button>
                            <button
                                type="button"
                                onClick={() => onNavigate('records')}
                                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold transition"
                            >
                                <Folder className="w-4 h-4" /> Records
                            </button>
                        </div>
                    </div>
                )}

                {/* RIGHT COLUMN: Expanded Answer Breakdown */}
                {isReviewing && lastResult && (
                    <div className="lg:col-span-7 min-h-0 game-card-user rounded-2xl p-5 flex flex-col gap-3">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2.5 shrink-0">
                            <h3 className="text-xs font-black uppercase tracking-wider text-[#D8B878]">
                                Your Answer Breakdown
                            </h3>
                            <span className="text-xs font-mono font-bold text-slate-400">
                                {lastResult.correct}/{lastResult.total} Correct
                            </span>
                        </div>

                        <div className="game-scroll flex-1 space-y-3 pr-1">
                            {review.map((item, idx) => (
                                <div
                                    key={item.questionId}
                                    className="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs sm:text-sm"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <span className="font-bold text-slate-900 leading-snug">
                                            Q{idx + 1}. {item.question}
                                        </span>
                                        {item.isCorrect ? (
                                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                                        ) : (
                                            <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
                                        )}
                                    </div>
                                    <div className="text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                                        <span>
                                            Yours:{' '}
                                            <strong className={item.isCorrect ? 'text-emerald-700' : 'text-rose-600'}>
                                                {item.userAnswer || 'Blank'}
                                            </strong>
                                        </span>
                                        <span>
                                            Correct: <strong className="text-blue-700">{item.correctAnswer}</strong>
                                        </span>
                                    </div>
                                    <div className="text-xs text-slate-500 pt-1 border-t border-slate-200/60">
                                        {item.explanation}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}