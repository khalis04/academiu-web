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
    Swords,
    Sparkles,
    Folder,
    Flame,
    Lock,
    X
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
    preselectedSubject = null,
    onClearPreselectedSubject,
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
    const [isDragging, setIsDragging] = useState(false);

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
    const fileInputRef = useRef(null);

    const selectedSubject = registeredSubjects.find((s) => s.id === selectedSubjectId);
    const isReadyToStart = Boolean(selectedSubjectId) && attachedFiles.length > 0;

    // Auto-fill Choose subject when user clicks a book/folder (stays on setup, does not enter arena)
    useEffect(() => {
        if (!preselectedSubject) return;

        const targetTitle =
            typeof preselectedSubject === 'string'
                ? preselectedSubject
                : preselectedSubject?.name || preselectedSubject?.title || '';
        const targetId =
            typeof preselectedSubject === 'object' ? preselectedSubject?.id : null;

        const matched = registeredSubjects.find((s) => {
            if (targetId && String(s.id) === String(targetId)) return true;
            return (s.name || '').trim().toLowerCase() === targetTitle.trim().toLowerCase();
        });

        if (matched) {
            setSelectedSubjectId(matched.id);
        }

        setIsRedoMode(false);
        setRedoDrillId(null);
        setFormError('');
        setPhase('setup');

        if (onClearPreselectedSubject) {
            onClearPreselectedSubject();
        }
    }, [preselectedSubject, registeredSubjects, onClearPreselectedSubject]);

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

    const processSelectedFiles = (fileList) => {
        const selected = Array.from(fileList || []);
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
        runDetect(next);
    };

    const handleAddFiles = (e) => {
        processSelectedFiles(e.target.files);
        e.target.value = '';
    };

    const handleDropFiles = (e) => {
        e.preventDefault();
        setIsDragging(false);
        processSelectedFiles(e.dataTransfer?.files);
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
            const mapped = mapDrillResult(data.result, {
                topic: subjectName,
                subtopic: subtopic.trim() || 'Full Material Overview',
                fileName,
                format,
            });

            setLastResult(mapped);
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
            <div className="game-fit items-center justify-center text-[#FAF6EE]">
                <div className="rounded-2xl bg-[#10244D]/90 border border-[#D8B878]/35 p-8 max-w-md text-center space-y-4 shadow-xl">
                    <div className="w-14 h-14 rounded-2xl bg-[#09152E] border border-[#D8B878]/40 text-[#D8B878] flex items-center justify-center mx-auto">
                        <FolderPlus className="w-7 h-7" />
                    </div>
                    <h2 className="text-xl font-black text-[#FAF6EE]">No Subject Folders</h2>
                    <p className="text-xs text-[#A9B8D6]">
                        Create a subject folder first so your drills have a home.
                    </p>
                    <button
                        type="button"
                        onClick={() => onNavigate('registration')}
                        className="w-full py-3 rounded-xl bg-gradient-to-b from-[#E5C98F] to-[#D8B878] text-[#09152E] text-xs font-black transition hover:brightness-105"
                    >
                        Create Subject Folder
                    </button>
                </div>
            </div>
        );
    }

    // -----------------------------------------------------------------
    // PHASE 1: SETUP (SUBTOPIC AFTER MATERIAL UPLOAD)
    // -----------------------------------------------------------------
    if (phase === 'setup') {
        const slots = Array.from({ length: MAX_FILES }, (_, idx) => attachedFiles[idx] || null);

        return (
            <div className="game-fit w-full h-full text-[#FAF6EE] flex flex-col gap-2 overflow-hidden">
                <div className="shrink-0">
                    <h1 className="text-xl sm:text-2xl font-black text-[#FAF6EE] tracking-tight flex items-center gap-2 leading-tight">
                        <Swords className="w-5 h-5 text-[#FAF6EE] shrink-0" />
                        <span>{isRedoMode ? 'Redo Match Setup' : 'Match Setup'}</span>
                    </h1>
                    <p className="text-[11px] text-[#A9B8D6] leading-snug">
                        {isRedoMode
                            ? 'Subject and subtopic are locked for this redo. You can edit format, timer, and study notes.'
                            : 'Configure rules and attach study notes'}
                    </p>
                </div>

                <form
                    onSubmit={handleStartDrill}
                    noValidate
                    className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden"
                >
                    {formError && (
                        <div className="px-3 py-1.5 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-2 shrink-0">
                            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                            <span className="truncate">{formError}</span>
                        </div>
                    )}

                    <div className="flex-1 min-h-0 rounded-2xl bg-[#0D1F44]/75 border border-[#D8B878]/35 p-2.5 shadow-xl overflow-hidden flex flex-col">
                        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-2 gap-3 overflow-hidden">
                            {/* CARD 1: Choose your arena */}
                            <div className="rounded-xl bg-[#10244D]/90 border border-[#D8B878]/30 p-3.5 flex flex-col justify-between gap-2 min-h-0 overflow-hidden">
                                <div className="flex items-center gap-2 shrink-0">
                                    <span className="w-5 h-5 rounded-full bg-[#D8B878] text-[#09152E] text-[11px] font-black flex items-center justify-center shrink-0">
                                        1
                                    </span>
                                    <h2 className="text-sm sm:text-base font-black text-[#FAF6EE] leading-tight">
                                        Choose your arena
                                    </h2>
                                </div>

                                <div className="shrink-0">
                                    <div className="flex items-center justify-between mb-1">
                                        <label className="text-[11px] sm:text-xs font-extrabold text-[#FAF6EE] flex items-center gap-1.5">
                                            <span>Subject Folder</span>
                                            {isRedoMode && (
                                                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded">
                                                    <Lock className="w-2.5 h-2.5" /> Locked
                                                </span>
                                            )}
                                        </label>
                                        {!isRedoMode && (
                                            <button
                                                type="button"
                                                onClick={() => onNavigate('registration')}
                                                className="text-[11px] font-bold text-[#60A5FA] hover:text-[#93C5FD] hover:underline transition"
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
                                        className={`w-full px-3 py-2 rounded-xl bg-[#0B1938] border border-[#D8B878]/40 text-xs sm:text-sm font-semibold text-[#FAF6EE] focus:outline-none focus:border-[#D8B878] ${isRedoMode ? 'opacity-60 cursor-not-allowed' : ''
                                            }`}
                                    >
                                        {registeredSubjects.map((sub) => (
                                            <option key={sub.id} value={sub.id} className="bg-[#0B1938] text-[#FAF6EE]">
                                                {sub.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>

                                <div className="shrink-0">
                                    <label className="block text-[11px] sm:text-xs font-extrabold text-[#FAF6EE] mb-1">
                                        Question Format
                                    </label>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        {[
                                            { id: 'MCQ', label: 'MCQ', sub: 'Pick the right answer' },
                                            { id: 'Fill-in-the-Blank', label: 'Fill-in-the-Blank', sub: 'Type the missing word' }
                                        ].map((item) => {
                                            const active = format === item.id;
                                            return (
                                                <button
                                                    type="button"
                                                    key={item.id}
                                                    onClick={() => setFormat(item.id)}
                                                    className={`py-2 px-2.5 rounded-xl border text-center transition ${active
                                                        ? 'bg-[#2D4B94] border-[#D8B878] shadow-[0_0_14px_rgba(216,184,120,0.28)]'
                                                        : 'bg-[#132959]/80 border-[#D8B878]/25 hover:border-[#D8B878]/55'
                                                        }`}
                                                >
                                                    <div className="text-xs sm:text-sm font-black text-[#FAF6EE] leading-tight">
                                                        {item.label}
                                                    </div>
                                                    <div className="text-[10px] text-[#C8D4EB] leading-tight mt-0.5">
                                                        {item.sub}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>

                                <div className="shrink-0">
                                    <label className="block text-[11px] sm:text-xs font-extrabold text-[#FAF6EE] mb-1">
                                        Timer Mode
                                    </label>
                                    <div className="grid grid-cols-2 gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => setTimerOn(true)}
                                            className={`py-2 px-2.5 rounded-xl border text-center transition ${timerOn
                                                ? 'bg-[#2D4B94] border-[#D8B878] shadow-[0_0_14px_rgba(216,184,120,0.28)]'
                                                : 'bg-[#132959]/80 border-[#D8B878]/25 hover:border-[#D8B878]/55'
                                                }`}
                                        >
                                            <div className="text-xs sm:text-sm font-black text-[#FAF6EE] leading-tight">
                                                {countdownMinutes}m Countdown
                                            </div>
                                            <div className="text-[10px] text-[#C8D4EB] leading-tight mt-0.5">
                                                Beat the clock
                                            </div>
                                        </button>

                                        <button
                                            type="button"
                                            onClick={() => setTimerOn(false)}
                                            className={`py-2 px-2.5 rounded-xl border text-center transition ${!timerOn
                                                ? 'bg-[#2D4B94] border-[#D8B878] shadow-[0_0_14px_rgba(216,184,120,0.28)]'
                                                : 'bg-[#132959]/80 border-[#D8B878]/25 hover:border-[#D8B878]/55'
                                                }`}
                                        >
                                            <div className="text-xs sm:text-sm font-black text-[#FAF6EE] leading-tight">
                                                Count Up
                                            </div>
                                            <div className="text-[10px] text-[#C8D4EB] leading-tight mt-0.5">
                                                Take your time
                                            </div>
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* CARD 2: Load your notes & Subtopic Focus */}
                            <div className="rounded-xl bg-[#10244D]/90 border border-[#D8B878]/30 p-3 flex flex-col justify-between gap-2 min-h-0 overflow-hidden">
                                <div className="flex items-center justify-between gap-2 shrink-0">
                                    <div className="flex items-center gap-2">
                                        <span className="w-5 h-5 rounded-full bg-[#D8B878] text-[#09152E] text-[11px] font-black flex items-center justify-center shrink-0">
                                            2
                                        </span>
                                        <h2 className="text-sm sm:text-base font-black text-[#FAF6EE] leading-tight">
                                            Load your notes &amp; subtopic
                                        </h2>
                                    </div>
                                    <span className="text-[11px] font-semibold text-[#A9B8D6]">
                                        {attachedFiles.length} attached
                                    </span>
                                </div>

                                <div
                                    onClick={() => fileInputRef.current?.click()}
                                    onDragOver={(e) => {
                                        e.preventDefault();
                                        setIsDragging(true);
                                    }}
                                    onDragLeave={() => setIsDragging(false)}
                                    onDrop={handleDropFiles}
                                    className={`flex-1 min-h-[104px] flex flex-col items-center justify-center border border-dashed rounded-xl px-4 py-3 cursor-pointer transition text-center ${isDragging
                                        ? 'border-[#F5D78E] bg-[#18346E]/80'
                                        : attachedFiles.length > 0
                                            ? 'border-[#D8B878]/75 bg-[#0D1F44]/85 hover:border-[#D8B878]'
                                            : 'border-[#D8B878]/50 bg-[#0D1F44]/75 hover:border-[#D8B878]'
                                        }`}
                                >
                                    {attachedFiles.length > 0 ? (
                                        <FileCheck className="w-6 h-6 text-[#D8B878] mb-1 shrink-0" />
                                    ) : (
                                        <Upload className="w-6 h-6 text-[#D8B878] mb-1 shrink-0" />
                                    )}

                                    <span className="text-xs sm:text-sm font-black text-[#FAF6EE] leading-tight">
                                        {attachedFiles.length > 0
                                            ? 'Drop or click to add more notes'
                                            : 'Drop or click to upload notes'}
                                    </span>

                                    <span className="text-[10px] text-[#A9B8D6] mt-0.5">
                                        PDF, PPTX, TXT · max 10 MB each · 5 files
                                    </span>

                                    <div className="mt-2 inline-flex items-center gap-2 text-[10px] text-[#C8D4EB]">
                                        <span className="px-2.5 py-0.5 rounded bg-[#E5E7EB] text-[#111827] font-semibold shadow-sm">
                                            Choose Files
                                        </span>
                                        <span>
                                            {attachedFiles.length === 0
                                                ? 'No file chosen'
                                                : `${attachedFiles.length} file${attachedFiles.length > 1 ? 's' : ''} chosen`}
                                        </span>
                                    </div>

                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        multiple
                                        accept=".pdf,.pptx,.txt"
                                        onChange={handleAddFiles}
                                        className="hidden"
                                    />
                                </div>

                                <div className="grid grid-cols-5 gap-1.5 shrink-0">
                                    {slots.map((item, idx) =>
                                        item ? (
                                            <div
                                                key={item.id}
                                                title={item.name}
                                                className="relative group rounded-lg bg-[#09152E] border border-[#D8B878]/60 px-2 py-1 flex items-center justify-between gap-1 min-w-0"
                                            >
                                                <span className="text-[10px] font-bold text-[#FAF6EE] truncate">
                                                    {item.name}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleRemoveFile(item.id);
                                                    }}
                                                    aria-label={`Remove ${item.name}`}
                                                    className="text-rose-400 hover:text-rose-300 shrink-0"
                                                >
                                                    <X className="w-3 h-3" />
                                                </button>
                                            </div>
                                        ) : (
                                            <button
                                                key={`slot-${idx}`}
                                                type="button"
                                                onClick={() => fileInputRef.current?.click()}
                                                className="rounded-lg bg-[#0B1938]/55 border border-dashed border-[#A9B8D6]/30 hover:border-[#D8B878]/50 py-1 px-1 text-center text-[10px] font-semibold text-[#8FA2C7] transition"
                                            >
                                                Slot {idx + 1}
                                            </button>
                                        )
                                    )}
                                </div>

                                {/* Subtopic Focus right after material upload */}
                                <div className="shrink-0 flex flex-col gap-1">
                                    <label className="text-[11px] sm:text-xs font-extrabold text-[#FAF6EE] flex items-center gap-1.5">
                                        <span>
                                            Subtopic Focus{' '}
                                            {!isRedoMode && (
                                                <span className="font-normal text-[#A9B8D6]">(Optional)</span>
                                            )}
                                        </span>
                                        {isRedoMode && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded">
                                                <Lock className="w-2.5 h-2.5" /> Locked
                                            </span>
                                        )}
                                    </label>

                                    {!isRedoMode && detecting && (
                                        <div className="text-[10px] text-[#D8B878]">
                                            Detecting subtopics from notes…
                                        </div>
                                    )}

                                    {!isRedoMode && suggestions.length > 0 && (
                                        <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto game-scroll p-1.5 rounded-xl bg-[#09152E]/85 border border-[#D8B878]/25">
                                            {suggestions.map((name) => (
                                                <button
                                                    key={name}
                                                    type="button"
                                                    onClick={() => setSubtopic(name)}
                                                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border leading-snug text-left transition ${subtopic === name
                                                        ? 'bg-[#2C4B94] text-[#FAF6EE] border-[#D8B878] shadow-sm'
                                                        : 'bg-[#0E2046] text-[#DCE6F8] border-[#D8B878]/30 hover:border-[#D8B878]/70 hover:bg-[#142C5E]'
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
                                        placeholder={
                                            attachedFiles.length > 0
                                                ? 'e.g. Subnet Masking, 3NF Normalization'
                                                : 'Upload notes first to detect subtopics, or type one...'
                                        }
                                        className={`w-full px-3 py-1.5 rounded-xl bg-[#0B1938] border border-[#D8B878]/40 text-xs sm:text-sm text-[#FAF6EE] placeholder:text-[#7F92B8] focus:outline-none focus:border-[#D8B878] ${isRedoMode ? 'opacity-60 cursor-not-allowed' : ''
                                            }`}
                                    />
                                </div>

                                <p className="text-[10px] font-bold text-[#F5B041] leading-tight shrink-0">
                                    Do not upload private or personal documents.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="rounded-xl bg-[#10244D]/90 border border-[#D8B878]/35 px-4 py-2.5 flex items-center justify-between gap-3 shadow-lg shrink-0">
                        <span className="text-[11px] sm:text-xs font-semibold text-[#A9B8D6] truncate">
                            {isGuest
                                ? 'Sign up to practise'
                                : isReadyToStart
                                    ? 'Ready to enter arena'
                                    : 'Attach at least 1 file to start'}
                        </span>

                        <div className="flex items-center justify-end gap-2 shrink-0">
                            <button
                                type="button"
                                onClick={() => onNavigate('dashboard')}
                                className="px-4 py-2 rounded-xl bg-[#09152E] hover:bg-[#132959] border border-[#D8B878]/35 text-[#FAF6EE] text-xs font-bold transition"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!isReadyToStart || isGuest}
                                className={`px-5 py-2 rounded-xl text-xs font-black transition ${isReadyToStart && !isGuest
                                    ? 'bg-gradient-to-b from-[#E5C98F] to-[#D8B878] text-[#09152E] shadow hover:brightness-105 cursor-pointer'
                                    : 'bg-[#1D2D50] border border-dashed border-[#A9B8D6]/45 text-[#FAF6EE]/80 opacity-75 cursor-not-allowed'
                                    }`}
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
    // PHASE 3 & 4: RESULT & REVIEW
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
                {lastResult && (
                    <div
                        className={`${isReviewing ? 'lg:col-span-5' : ''} ${passed ? 'game-card-sys' : 'game-card-alert'
                            } rounded-2xl p-5 flex flex-col justify-between gap-4 min-h-0`}
                    >
                        <div className="space-y-3.5">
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