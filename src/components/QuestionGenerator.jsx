import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
    Swords,
    Flame,
    Upload,
    Clock,
    Lock,
    Sparkles,
    FileText,
    X,
    AlertCircle,
    CheckCircle2,
    XCircle,
    RotateCcw,
    Star,
    Trophy,
    Eye
} from 'lucide-react';
import { RankCrest } from '../App';
import {
    createDrill,
    detectSubtopics,
    submitDrill
} from '../api/endpoints';
import * as mappers from '../api/mappers';

const safeMapDrillResult = (result, fallbackMeta) => {
    if (typeof mappers.mapDrillResult === 'function') {
        return mappers.mapDrillResult(result, fallbackMeta);
    }
    return {
        topic: fallbackMeta?.topic || 'Subject',
        subtopic: fallbackMeta?.subtopic || 'Overview',
        correct: result?.correct ?? 0,
        total: result?.total ?? 0,
        score: result?.score ?? 0,
        timeSpent: result?.timeSpent ?? '00:00',
        starsEarned: result?.starsEarned ?? 0,
        starDelta: result?.starDelta ?? result?.starsEarned ?? 0
    };
};

const normalizeFileNames = (drillFile) => {
    if (!drillFile) return [];
    if (Array.isArray(drillFile.fileNames)) return drillFile.fileNames.filter(Boolean);
    if (typeof drillFile.fileName === 'string' && drillFile.fileName.trim()) {
        return drillFile.fileName
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    }
    return [];
};

const normalizeSubtopicBucketKey = (subtopic) => {
    const cleaned = String(subtopic ?? '').trim().toLowerCase();
    return cleaned || '__default__';
};

const getSubtopicBucket = (entry, subtopic) => {
    if (!entry) return null;
    const key = normalizeSubtopicBucketKey(subtopic);
    return entry.bySubtopic?.[key] || null;
};

const extractApiErrorMessage = (err) => {
    if (!err) return 'Could not generate questions. Please try again.';
    const detail = err?.detail ?? err?.message ?? err;
    if (typeof detail === 'string') return detail;
    if (Array.isArray(detail)) {
        const msgs = detail
            .map((item) => {
                if (typeof item === 'string') return item;
                const loc = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : '';
                const msg = item?.msg || JSON.stringify(item);
                return loc ? `${loc}: ${msg}` : msg;
            })
            .filter(Boolean);
        if (msgs.length > 0) return msgs.join(' | ');
    }
    if (typeof detail === 'object') {
        return detail.msg || JSON.stringify(detail);
    }
    return 'Could not generate questions. Please try again.';
};

export default function QuestionGenerator({
    arenaMode = 'classic',
    rankInfo,
    registeredSubjects = [],
    preselectedSubject = null,
    onClearPreselectedSubject,
    replayDrillFile = null,
    onClearReplay,
    materialsBySubject = {},
    onSaveSubjectMaterials,
    onCompleteDrill,
    onLaunchBossFight,
    onNavigate,
    isGuest = false,
    defaultFormat = 'MCQ',
    defaultTimer = true,
    countdownMinutes = 5,
    passTarget = 60
}) {
    const isBossMode = arenaMode === 'boss';
    const submitMode = isBossMode ? 'boss' : 'normal';
    const isSubjectLocked = Boolean(preselectedSubject?.id);

    const [selectedSubjectId, setSelectedSubjectId] = useState(
        () => preselectedSubject?.id || registeredSubjects[0]?.id || ''
    );

    const [format, setFormat] = useState(defaultFormat);
    const [timerOn, setTimerOn] = useState(Boolean(defaultTimer));
    const [files, setFiles] = useState([]);
    const [savedFileNames, setSavedFileNames] = useState([]);
    const [subtopics, setSubtopics] = useState([]);
    const [selectedSubtopic, setSelectedSubtopic] = useState('');
    const [loadingSubtopics, setLoadingSubtopics] = useState(false);

    const [phase, setPhase] = useState('setup');
    const [error, setError] = useState('');
    const [activeDrill, setActiveDrill] = useState(null);
    const [currentQIndex, setCurrentQIndex] = useState(0);
    const [answers, setAnswers] = useState({});
    const [startedAt, setStartedAt] = useState(null);
    const [seconds, setSeconds] = useState(0);
    const [lastResult, setLastResult] = useState(null);
    const [review, setReview] = useState([]);
    const [showReview, setShowReview] = useState(false);

    const hydratedSubjectRef = useRef('');
    const activeReplayIdRef = useRef(null);

    const effectiveCountdownMinutes = isBossMode
        ? Math.max(1, Number(countdownMinutes) || 10)
        : Math.max(1, Number(countdownMinutes) || 5);

    const resetSetupForFreshMatch = useCallback((nextSubjectId) => {
        if (typeof nextSubjectId === 'string') {
            setSelectedSubjectId(nextSubjectId);
        }
        setFiles([]);
        setSavedFileNames([]);
        setSubtopics([]);
        setSelectedSubtopic('');
        setFormat(defaultFormat);
        setTimerOn(Boolean(defaultTimer));
        setError('');
    }, [defaultFormat, defaultTimer]);

    useEffect(() => {
        if (replayDrillFile) return;
        if (preselectedSubject?.id) {
            hydratedSubjectRef.current = preselectedSubject.id;
            resetSetupForFreshMatch(preselectedSubject.id);
        } else if (!selectedSubjectId && registeredSubjects.length > 0) {
            setSelectedSubjectId(registeredSubjects[0].id);
        }
    }, [preselectedSubject, registeredSubjects, selectedSubjectId, replayDrillFile, resetSetupForFreshMatch]);

    useEffect(() => {
        if (!selectedSubjectId || hydratedSubjectRef.current === selectedSubjectId) return;
        hydratedSubjectRef.current = selectedSubjectId;

        if (!replayDrillFile) {
            setFiles([]);
            setSavedFileNames([]);
            setSubtopics([]);
            setSelectedSubtopic('');
            setFormat(defaultFormat);
            setTimerOn(Boolean(defaultTimer));
        }
    }, [selectedSubjectId, replayDrillFile, defaultFormat, defaultTimer]);

    useEffect(() => {
        if (!replayDrillFile) {
            activeReplayIdRef.current = null;
            return;
        }

        const replayId = replayDrillFile.id ?? replayDrillFile.drillId ?? replayDrillFile;
        if (activeReplayIdRef.current === replayId) return;
        activeReplayIdRef.current = replayId;

        let targetSubjectId = replayDrillFile.subjectId || '';
        if (!targetSubjectId && replayDrillFile.topic) {
            const matched = registeredSubjects.find(
                (s) => s.name.trim().toLowerCase() === replayDrillFile.topic.trim().toLowerCase()
            );
            if (matched) targetSubjectId = matched.id;
        }
        if (targetSubjectId) {
            hydratedSubjectRef.current = targetSubjectId;
            setSelectedSubjectId(targetSubjectId);
        }

        const replayNames = normalizeFileNames(replayDrillFile);
        const replaySubtopic = replayDrillFile.subtopic || '';

        setFiles([]);
        setSavedFileNames(replayNames);
        setSelectedSubtopic(replaySubtopic);
        setSubtopics(replaySubtopic ? [replaySubtopic] : []);
        setError('');

        if (replayDrillFile.format) {
            setFormat(replayDrillFile.format === 'FILL_BLANK' ? 'Fill-in-the-Blank' : 'MCQ');
        } else {
            setFormat(defaultFormat);
        }

        if (typeof replayDrillFile.timerOn === 'boolean') {
            setTimerOn(replayDrillFile.timerOn);
        } else {
            setTimerOn(Boolean(defaultTimer));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [replayDrillFile, registeredSubjects, defaultFormat, defaultTimer]);

    const handleSubmitClassic = useCallback(
        async (autoSubmitted = false) => {
            if (!activeDrill) return;
            setPhase('loading');
            try {
                const payload = {
                    answers: (activeDrill.questions || []).map((q) => ({
                        questionId: q.id,
                        answer: answers[q.id] || ''
                    })),
                    timeSpentSeconds: Math.max(
                        0,
                        Math.floor((Date.now() - (startedAt || Date.now())) / 1000)
                    ),
                    autoSubmitted
                };
                const data = await submitDrill(activeDrill.drillId, payload);
                const mapped = safeMapDrillResult(data?.result, {
                    topic: activeDrill.subjectName,
                    subtopic: activeDrill.subtopic,
                    fileName: activeDrill.fileName,
                    format: activeDrill.format
                });
                setLastResult(mapped);
                setReview(Array.isArray(data?.review) ? data.review : []);
                setCurrentQIndex(0);
                setPhase('result');
                onCompleteDrill?.({ result: data?.result });
            } catch (err) {
                setError(extractApiErrorMessage(err));
                setPhase('quiz');
            }
        },
        [activeDrill, answers, onCompleteDrill, startedAt]
    );

    useEffect(() => {
        if (phase !== 'quiz' || !startedAt || !activeDrill) return undefined;
        const isCountdown = Boolean(activeDrill.timerOn);
        const limit = effectiveCountdownMinutes * 60;
        const interval = setInterval(() => {
            const elapsed = Math.floor((Date.now() - startedAt) / 1000);
            if (isCountdown) {
                const rem = Math.max(0, limit - elapsed);
                setSeconds(rem);
                if (rem === 0) {
                    clearInterval(interval);
                    handleSubmitClassic(true);
                }
            } else {
                setSeconds(elapsed);
            }
        }, 1000);
        return () => clearInterval(interval);
    }, [phase, startedAt, activeDrill, effectiveCountdownMinutes, handleSubmitClassic]);

    const activeSubject =
        registeredSubjects.find((s) => s.id === selectedSubjectId) || preselectedSubject;

    const handleSubtopicChange = (nextSub) => {
        setSelectedSubtopic(nextSub);
    };

    const handleFilesChange = async (fileList) => {
        const incoming = Array.from(fileList || []);
        if (!incoming.length) return;

        const deduped = [...files];
        for (const file of incoming) {
            const exists = deduped.some(
                (existing) => existing.name === file.name && existing.size === file.size
            );
            if (!exists) deduped.push(file);
        }
        const nextFiles = deduped.slice(0, 5);
        const nextNames = nextFiles.map((f) => f.name);

        setFiles(nextFiles);
        setSavedFileNames(nextNames);
        setError('');
        setLoadingSubtopics(true);

        let nextSubtopics = [...subtopics];
        let nextSelectedSubtopic = selectedSubtopic;

        try {
            const res = await detectSubtopics(nextFiles, activeSubject?.name);
            const detected = Array.isArray(res?.subtopics) ? res.subtopics : [];
            nextSubtopics = Array.from(new Set([...detected, ...nextSubtopics]));
            setSubtopics(nextSubtopics);
            if (detected.length > 0 && !nextSelectedSubtopic) {
                nextSelectedSubtopic = detected[0];
                setSelectedSubtopic(nextSelectedSubtopic);
            }
        } catch {
            // Keep existing subtopics if detection fails
        } finally {
            setLoadingSubtopics(false);
        }
    };

    const removeFile = (idx) => {
        const nextFiles = files.filter((_, i) => i !== idx);
        const nextNames = nextFiles.map((f) => f.name);
        setFiles(nextFiles);
        setSavedFileNames(nextNames);
    };

    const removeSavedName = (idx) => {
        const nextNames = savedFileNames.filter((_, i) => i !== idx);
        setSavedFileNames(nextNames);
    };

    const redoDrillId = replayDrillFile?.id ?? replayDrillFile?.drillId ?? null;
    const isReadyToStart = Boolean(
        selectedSubjectId && (files.length > 0 || (redoDrillId && savedFileNames.length > 0))
    );

    const handleStartDrill = async (e, mode = submitMode) => {
        e?.preventDefault?.();
        if (!isReadyToStart || isGuest) return;
        setError('');
        setPhase('loading');

        const launchAsBoss = mode === 'boss';
        const userTimerChoice = Boolean(timerOn);
        const sessionTimerOn = launchAsBoss ? true : userTimerChoice;
        const names = files.length > 0 ? files.map((f) => f.name) : savedFileNames;

        try {
            const apiFormat = format === 'Fill-in-the-Blank' ? 'FILL_BLANK' : 'MCQ';
            const subtopicValue = selectedSubtopic || 'Full Material Overview';

            const data = await createDrill({
                subjectId: selectedSubjectId,
                subtopic: subtopicValue,
                format: apiFormat,
                timerOn: sessionTimerOn,
                files,
                redoDrillId,
                keptPreviousFiles: files.length === 0 ? savedFileNames : []
            });

            const resolvedDrillId = data?.drillId || data?.id;

            onSaveSubjectMaterials?.(selectedSubjectId, {
                drillId: resolvedDrillId,
                files,
                savedFileNames: names,
                subtopics,
                selectedSubtopic,
                format,
                timerOn: userTimerChoice
            });

            const sessionPayload = {
                drillId: resolvedDrillId,
                subjectId: selectedSubjectId,
                subjectName: activeSubject?.name || 'Subject',
                subtopic: subtopicValue,
                fileName: names.join(', '),
                fileNames: names,
                format: apiFormat,
                timerOn: sessionTimerOn,
                countdownMinutes: effectiveCountdownMinutes,
                passTarget,
                questions: Array.isArray(data?.questions) ? data.questions : [],
                startedAt: Date.now()
            };

            onClearReplay?.();

            if (launchAsBoss) {
                setPhase('setup');
                onLaunchBossFight?.(sessionPayload);
                return;
            }

            setActiveDrill(sessionPayload);
            setAnswers({});
            setCurrentQIndex(0);
            setShowReview(false);
            setStartedAt(Date.now());
            setSeconds(sessionTimerOn ? effectiveCountdownMinutes * 60 : 0);
            setPhase('quiz');
        } catch (err) {
            setError(extractApiErrorMessage(err));
            setPhase('setup');
        }
    };

    const handleGenerateNextClassicDrill = async () => {
        if (!activeDrill || isGuest) return;
        setError('');
        setPhase('loading');

        const subjectId = activeDrill.subjectId || selectedSubjectId;
        const cachedEntry = materialsBySubject?.[subjectId];
        const bucket = getSubtopicBucket(cachedEntry, activeDrill.subtopic);
        const cachedFiles = Array.isArray(bucket?.files) && bucket.files.length > 0
            ? bucket.files
            : files;
        const names = cachedFiles.length > 0
            ? cachedFiles.map((f) => f.name)
            : (bucket?.savedFileNames || activeDrill.fileNames || savedFileNames || []);

        try {
            const data = await createDrill({
                subjectId,
                subtopic: activeDrill.subtopic || 'Full Material Overview',
                format: activeDrill.format || 'MCQ',
                timerOn: Boolean(activeDrill.timerOn),
                files: cachedFiles,
                redoDrillId: activeDrill.drillId,
                keptPreviousFiles: cachedFiles.length === 0 ? names : []
            });

            const resolvedDrillId = data?.drillId || data?.id;
            const nextSessionPayload = {
                drillId: resolvedDrillId,
                subjectId,
                subjectName: activeDrill.subjectName || activeSubject?.name || 'Subject',
                subtopic: activeDrill.subtopic || 'Full Material Overview',
                fileName: names.join(', '),
                fileNames: names,
                format: activeDrill.format || 'MCQ',
                timerOn: Boolean(activeDrill.timerOn),
                countdownMinutes: activeDrill.countdownMinutes ?? effectiveCountdownMinutes,
                passTarget: activeDrill.passTarget ?? passTarget,
                questions: Array.isArray(data?.questions) ? data.questions : [],
                startedAt: Date.now()
            };

            setActiveDrill(nextSessionPayload);
            setAnswers({});
            setLastResult(null);
            setReview([]);
            setCurrentQIndex(0);
            setShowReview(false);
            setStartedAt(Date.now());
            setSeconds(nextSessionPayload.timerOn ? (nextSessionPayload.countdownMinutes || effectiveCountdownMinutes) * 60 : 0);
            setPhase('quiz');
        } catch (err) {
            setError(extractApiErrorMessage(err));
            setPhase('result');
        }
    };

    const formatTime = (secs) => {
        const safe = Math.max(0, secs);
        return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
    };

    if (phase === 'loading') {
        return (
            <div className="game-fit w-full h-full flex items-center justify-center p-6 max-lg:min-h-[60dvh]">
                <div className="rounded-2xl bg-[#0D1F44]/90 border border-[#D8B878]/40 px-8 py-7 text-center space-y-2 shadow-2xl">
                    <Sparkles className="w-8 h-8 mx-auto text-[#F5D78E] animate-pulse" />
                    <div className="text-sm font-black text-[#FAF6EE]">
                        {isBossMode ? 'Summoning the Volcanic Dragon…' : 'Preparing your Classic Match…'}
                    </div>
                    <div className="text-xs text-[#A9B8D6]">Generating AI questions from your notes</div>
                </div>
            </div>
        );
    }

    if (phase === 'quiz' && activeDrill) {
        const questions = activeDrill.questions || [];
        const safeIndex = Math.min(currentQIndex, Math.max(0, questions.length - 1));
        const q = questions[safeIndex];
        const isLastQuestion = safeIndex >= questions.length - 1;

        return (
            <div className="w-full max-w-4xl mx-auto p-4 space-y-4 max-h-[calc(100vh-5rem)] overflow-y-auto max-lg:max-h-none max-lg:overflow-visible max-md:p-3 max-md:space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#0D1F44]/90 border border-[#D8B878]/35 px-4 py-3">
                    <div>
                        <div className="text-xs font-black text-[#D8B878] uppercase tracking-wider">
                            Classic Match • {activeDrill.subjectName}
                        </div>
                        <div className="text-[11px] text-[#A9B8D6]">
                            {activeDrill.subtopic} • Question {safeIndex + 1} of {questions.length}
                        </div>
                    </div>
                    <div className="flex items-center gap-2 px-3 py-1 rounded-lg bg-[#09152E] border border-[#D8B878]/30 font-mono text-xs font-bold text-[#FAF6EE]">
                        <Clock className="w-3.5 h-3.5 text-[#D8B878]" />
                        {formatTime(seconds)}
                    </div>
                </div>

                {q && (
                    <div className="rounded-2xl bg-[#0D1F44]/85 border border-white/10 p-5 space-y-3 max-md:p-4">
                        <div className="text-sm sm:text-base font-bold text-[#FAF6EE] leading-relaxed">
                            Q{safeIndex + 1}. {q.question}
                        </div>
                        {activeDrill.format === 'MCQ' && Array.isArray(q.options) ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {q.options.map((opt, oIdx) => {
                                    const letter = String.fromCharCode(65 + oIdx);
                                    const picked = answers[q.id] === letter;
                                    return (
                                        <button
                                            key={oIdx}
                                            type="button"
                                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: letter }))}
                                            className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left text-xs sm:text-sm font-semibold transition ${picked
                                                ? 'bg-[#D8B878]/20 border-[#F5D78E] text-[#FAF6EE]'
                                                : 'bg-[#09152E]/80 border-white/15 text-[#DCE6F8] hover:border-[#D8B878]/50'
                                                }`}
                                        >
                                            <span className="w-5 h-5 rounded bg-[#09152E] border border-[#D8B878]/50 flex items-center justify-center text-[10px] font-black text-[#F5D78E] shrink-0">
                                                {letter}
                                            </span>
                                            <span>{opt}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <input
                                type="text"
                                value={answers[q.id] || ''}
                                onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                                placeholder="Type your answer…"
                                className="w-full px-3.5 py-2.5 rounded-xl bg-[#09152E] border border-[#D8B878]/40 text-sm text-[#FAF6EE]"
                            />
                        )}
                    </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                        type="button"
                        onClick={() => {
                            setCurrentQIndex(0);
                            setPhase('setup');
                        }}
                        className="px-4 py-2 rounded-xl bg-[#09152E] border border-white/20 text-xs font-bold text-[#FAF6EE]"
                    >
                        Cancel
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            disabled={safeIndex === 0}
                            onClick={() => setCurrentQIndex((i) => Math.max(0, i - 1))}
                            className="px-4 py-2 rounded-xl bg-[#09152E] border border-[#D8B878]/35 text-xs font-bold text-[#FAF6EE] disabled:opacity-40"
                        >
                            Previous
                        </button>

                        {!isLastQuestion ? (
                            <button
                                type="button"
                                onClick={() => setCurrentQIndex((i) => Math.min(questions.length - 1, i + 1))}
                                className="px-5 py-2 rounded-xl bg-gradient-to-b from-[#F5D78E] to-[#D8B878] text-[#09152E] text-xs font-black"
                            >
                                Next Question
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={() => handleSubmitClassic(false)}
                                className="px-5 py-2 rounded-xl bg-gradient-to-b from-[#F5D78E] to-[#D8B878] text-[#09152E] text-xs font-black"
                            >
                                Submit Answers
                            </button>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    if (phase === 'result' && lastResult) {
        const passed = lastResult.score >= passTarget;
        return (
            <div className="w-full max-w-3xl mx-auto p-4 max-md:p-3">
                <div className="rounded-3xl bg-[#09152E]/95 border border-[#D8B878]/50 p-6 space-y-5 shadow-2xl max-md:p-4 max-md:space-y-4">
                    {error && (
                        <div className="px-4 py-2.5 rounded-xl bg-rose-950/85 border border-rose-500/60 text-rose-200 text-xs font-bold flex items-center gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4">
                        {rankInfo?.currentTier && <RankCrest tierName={rankInfo.currentTier.name} size="md" />}
                        <div className="flex-1 min-w-[160px]">
                            <div className="flex items-center gap-2">
                                <Trophy className={`w-5 h-5 ${passed ? 'text-[#D8B878]' : 'text-slate-400'}`} />
                                <h2 className="text-xl font-black text-[#FAF6EE]">
                                    {passed ? 'VICTORY!' : 'MATCH COMPLETE'}
                                </h2>
                            </div>
                            <p className="text-xs text-[#A9B8D6]">
                                {lastResult.topic} • {lastResult.subtopic}
                            </p>
                        </div>
                        <div className="flex items-center gap-1">
                            {[1, 2, 3].map((s) => (
                                <Star
                                    key={s}
                                    className={`w-6 h-6 ${s <= lastResult.starsEarned ? 'text-amber-400 fill-amber-400' : 'text-slate-600'}`}
                                />
                            ))}
                        </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                        <div className="p-2.5 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                            <div className="text-[10px] text-[#A9B8D6] uppercase font-bold">Correct</div>
                            <div className="text-base font-black font-mono text-[#FAF6EE]">{lastResult.correct}/{lastResult.total}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                            <div className="text-[10px] text-[#A9B8D6] uppercase font-bold">Score</div>
                            <div className={`text-base font-black font-mono ${passed ? 'text-emerald-400' : 'text-rose-400'}`}>{lastResult.score}%</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                            <div className="text-[10px] text-[#A9B8D6] uppercase font-bold">Time</div>
                            <div className="text-base font-black font-mono text-[#FAF6EE]">{lastResult.timeSpent}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-amber-500/15 border border-[#D8B878]/45">
                            <div className="text-[10px] text-[#F5D78E] uppercase font-bold">Stars</div>
                            <div className="text-base font-black font-mono text-amber-300">
                                {(lastResult.starDelta ?? lastResult.starsEarned) > 0
                                    ? `+${lastResult.starDelta ?? lastResult.starsEarned}`
                                    : lastResult.starDelta ?? lastResult.starsEarned}
                            </div>
                        </div>
                    </div>

                    {showReview && review.length > 0 && (
                        <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                            {review.map((item, i) => (
                                <div key={item.questionId || i} className="p-3 rounded-xl bg-[#0D1F44] border border-white/10 text-xs space-y-1">
                                    <div className="flex justify-between gap-2 font-bold text-[#FAF6EE]">
                                        <span>Q{i + 1}. {item.question}</span>
                                        {item.isCorrect ? (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                        ) : (
                                            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                                        )}
                                    </div>
                                    <div className="text-[#A9B8D6]">
                                        Yours: <strong className={item.isCorrect ? 'text-emerald-300' : 'text-rose-300'}>{item.userAnswer || 'Blank'}</strong>
                                        {' • '}Correct: <strong className="text-[#F5D78E]">{item.correctAnswer}</strong>
                                    </div>
                                    {item.explanation && <div className="text-[#A9B8D6]/90">{item.explanation}</div>}
                                </div>
                            ))}
                        </div>
                    )}

                    <div className="flex flex-wrap justify-center gap-2 pt-2 border-t border-[#D8B878]/20">
                        <button
                            type="button"
                            onClick={() => setShowReview((v) => !v)}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D1F44] border border-[#D8B878]/35 text-xs font-bold text-[#FAF6EE]"
                        >
                            <Eye className="w-4 h-4 text-[#D8B878]" />
                            {showReview ? 'Hide Review' : 'Review Answers'}
                        </button>
                        <button
                            type="button"
                            disabled={isGuest}
                            onClick={handleGenerateNextClassicDrill}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-b from-[#F5D78E] to-[#D8B878] text-[#09152E] text-xs font-black disabled:opacity-50"
                        >
                            <RotateCcw className="w-4 h-4" />
                            Next Drill
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setError('');
                                setPhase('setup');
                            }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D1F44] border border-[#D8B878]/35 text-xs font-bold text-[#FAF6EE]"
                        >
                            <Flame className="w-4 h-4 text-[#D8B878]" />
                            Change Subject
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <form
            onSubmit={(e) => handleStartDrill(e, submitMode)}
            className="w-full max-w-[1160px] mx-auto px-4 py-3 flex flex-col gap-4 max-md:px-2.5 max-md:py-2 max-md:gap-3"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <div className="flex flex-wrap items-center gap-2">
                        {isBossMode ? (
                            <Flame className="w-5 h-5 text-amber-400" />
                        ) : (
                            <Swords className="w-5 h-5 text-[#F5D78E]" />
                        )}
                        <h1 className="text-xl sm:text-2xl font-black text-[#FAF6EE] tracking-wide">
                            Match Setup
                        </h1>
                        <span
                            className={`text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-sm ${isBossMode
                                ? 'bg-[#D96B43] text-[#FAF6EE]'
                                : 'bg-[#F5D78E] text-[#09152E]'
                                }`}
                        >
                            {isBossMode ? 'DRAGON RAID' : 'Classic Match'}
                        </span>
                        {isSubjectLocked && activeSubject?.name && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#0D1F44] border border-[#D8B878]/50 text-[#F5D78E]">
                                <Lock className="w-3 h-3" />
                                {activeSubject.name}
                            </span>
                        )}
                    </div>
                    <p className="text-xs text-[#A9B8D6] mt-0.5">
                        {isBossMode
                            ? 'Configure rules and attach study notes for your Volcanic Dragon battle'
                            : 'Configure rules and attach study notes for your Classic Match'}
                    </p>
                </div>
            </div>

            {error && (
                <div className="px-4 py-2.5 rounded-xl bg-rose-950/85 border border-rose-500/60 text-rose-200 text-xs font-bold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#0D1F44]/85 border border-[#D8B878]/30 p-5 space-y-4 max-md:p-4">
                    <div className="flex items-center gap-2 text-sm font-black text-[#FAF6EE]">
                        <span className="w-5 h-5 rounded-full bg-[#F5D78E] text-[#09152E] text-[11px] flex items-center justify-center">
                            1
                        </span>
                        Configure your match
                    </div>

                    <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold text-[#DCE6F8]">
                            <span className="inline-flex items-center gap-1.5">
                                Subject Folder
                                {isSubjectLocked && (
                                    <span className="text-[10px] font-semibold text-[#F5D78E]">(Locked from Shelf)</span>
                                )}
                            </span>
                            {isSubjectLocked ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onClearPreselectedSubject?.();
                                        onNavigate?.('registration');
                                    }}
                                    className="text-[#F5D78E] hover:underline"
                                >
                                    Change Book
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => onNavigate?.('registration')}
                                    className="text-[#6FA8FF] hover:underline"
                                >
                                    + New Folder
                                </button>
                            )}
                        </div>
                        <select
                            value={selectedSubjectId}
                            disabled={isSubjectLocked}
                            onChange={(e) => {
                                hydratedSubjectRef.current = '';
                                resetSetupForFreshMatch(e.target.value);
                            }}
                            className="w-full px-3 py-2.5 rounded-xl bg-[#09152E] border border-[#D8B878]/40 text-sm text-[#FAF6EE] disabled:opacity-85 disabled:cursor-not-allowed focus:outline-none focus:border-[#F5D78E]"
                        >
                            {registeredSubjects.length === 0 && (
                                <option value="">Create a subject folder first…</option>
                            )}
                            {registeredSubjects.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div className="space-y-1.5">
                        <div className="text-xs font-bold text-[#DCE6F8]">Question Format</div>
                        <div className="grid grid-cols-2 gap-2">
                            {[
                                { id: 'MCQ', title: 'MCQ', desc: 'Pick the right answer' },
                                { id: 'Fill-in-the-Blank', title: 'Fill-in-the-Blank', desc: 'Type the missing word' }
                            ].map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => setFormat(opt.id)}
                                    className={`p-3 rounded-xl border text-center transition ${format === opt.id
                                        ? 'bg-[#2C4E94]/70 border-[#F5D78E] text-[#FAF6EE] shadow-[0_0_16px_rgba(245,215,142,0.2)]'
                                        : 'bg-[#09152E]/80 border-white/15 text-[#A9B8D6] hover:border-[#D8B878]/45'
                                        }`}
                                >
                                    <div className="text-xs font-black">{opt.title}</div>
                                    <div className="text-[10px] opacity-80">{opt.desc}</div>
                                </button>
                            ))}
                        </div>
                    </div>

                    {isBossMode ? (
                        <div className="space-y-1.5">
                            <div className="text-xs font-bold text-[#DCE6F8]">Timer Mode</div>
                            <div className="px-3.5 py-2.5 rounded-xl bg-[#09152E]/90 border border-[#D8B878]/35 flex items-center justify-between">
                                <span className="text-xs font-black text-[#F5D78E]">
                                    Fixed Raid Countdown ({effectiveCountdownMinutes}m)
                                </span>
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#A9B8D6]">
                                    Locked
                                </span>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-1.5">
                            <div className="text-xs font-bold text-[#DCE6F8]">Timer Mode</div>
                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    { val: true, title: `${effectiveCountdownMinutes}m Countdown`, desc: 'Beat the clock' },
                                    { val: false, title: 'Count Up', desc: 'Take your time' }
                                ].map((opt) => (
                                    <button
                                        key={String(opt.val)}
                                        type="button"
                                        onClick={() => setTimerOn(opt.val)}
                                        className={`p-3 rounded-xl border text-center transition ${timerOn === opt.val
                                            ? 'bg-[#2C4E94]/70 border-[#F5D78E] text-[#FAF6EE] shadow-[0_0_16px_rgba(245,215,142,0.2)]'
                                            : 'bg-[#09152E]/80 border-white/15 text-[#A9B8D6] hover:border-[#D8B878]/45'
                                            }`}
                                    >
                                        <div className="text-xs font-black">{opt.title}</div>
                                        <div className="text-[10px] opacity-80">{opt.desc}</div>
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="rounded-2xl bg-[#0D1F44]/85 border border-[#D8B878]/30 p-5 flex flex-col gap-3 max-md:p-4">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm font-black text-[#FAF6EE]">
                            <span className="w-5 h-5 rounded-full bg-[#F5D78E] text-[#09152E] text-[11px] flex items-center justify-center">
                                2
                            </span>
                            Load your notes &amp; subtopic
                        </div>
                        <span className="text-[11px] text-[#A9B8D6]">
                            {files.length > 0 ? `${files.length} attached` : `${savedFileNames.length} saved`}
                        </span>
                    </div>

                    <label className="flex-1 min-h-[150px] rounded-xl border-2 border-dashed border-[#D8B878]/35 bg-[#09152E]/70 hover:border-[#F5D78E]/70 transition flex flex-col items-center justify-center p-4 text-center cursor-pointer">
                        <Upload className="w-6 h-6 text-[#F5D78E] mb-1.5" />
                        <div className="text-xs font-bold text-[#FAF6EE]">Drop or click to add more notes</div>
                        <div className="text-[10px] text-[#9BB0D4] mt-0.5">PDF, PPTX, TXT • max 10 MB each • up to 5 files</div>
                        <input
                            type="file"
                            multiple
                            accept=".pdf,.pptx,.txt"
                            onChange={(e) => {
                                handleFilesChange(e.target.files);
                                e.target.value = '';
                            }}
                            className="hidden"
                        />
                    </label>

                    {files.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                            {files.map((f, i) => (
                                <span
                                    key={`${f.name}-${i}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#09152E] border border-[#D8B878]/35 text-[11px] text-[#FAF6EE]"
                                >
                                    <FileText className="w-3 h-3 text-[#F5D78E]" />
                                    <span className="max-w-[160px] truncate">{f.name}</span>
                                    <button
                                        type="button"
                                        onClick={() => removeFile(i)}
                                        className="text-[#A9B8D6] hover:text-rose-400"
                                        title="Remove file"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </span>
                            ))}
                        </div>
                    ) : savedFileNames.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                            {savedFileNames.map((name, i) => (
                                <span
                                    key={`${name}-${i}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#09152E]/85 border border-amber-400/40 text-[11px] text-[#F5D78E]"
                                >
                                    <FileText className="w-3 h-3" />
                                    <span className="max-w-[190px] truncate">{name} (saved)</span>
                                    <button
                                        type="button"
                                        onClick={() => removeSavedName(i)}
                                        className="text-[#A9B8D6] hover:text-rose-400"
                                        title="Remove saved filename"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                </span>
                            ))}
                        </div>
                    ) : null}

                    <div className="space-y-1">
                        <div className="text-xs font-bold text-[#DCE6F8]">
                            Subtopic Focus <span className="font-normal text-[#9BB0D4]">(Optional)</span>
                        </div>
                        <select
                            value={selectedSubtopic}
                            disabled={loadingSubtopics}
                            onChange={(e) => handleSubtopicChange(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-[#09152E] border border-[#D8B878]/35 text-xs text-[#FAF6EE] focus:outline-none focus:border-[#F5D78E]"
                        >
                            <option value="">
                                {loadingSubtopics ? 'Detecting subtopics…' : 'Full Material Overview'}
                            </option>
                            {subtopics.map((st) => (
                                <option key={st} value={st}>
                                    {st}
                                </option>
                            ))}
                            {selectedSubtopic && !subtopics.includes(selectedSubtopic) && (
                                <option value={selectedSubtopic}>{selectedSubtopic}</option>
                            )}
                        </select>
                        <div className="text-[10px] text-amber-400/90">Do not upload private or personal documents.</div>
                    </div>
                </div>
            </div>

            <div className="rounded-2xl bg-[#0D1F44]/90 border border-[#D8B878]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 max-md:px-3">
                <div className="text-xs text-[#A9B8D6]">
                    {isGuest
                        ? 'Sign in to start a live battle'
                        : !isReadyToStart
                            ? 'Attach at least 1 file to start'
                            : files.length === 0 && redoDrillId && savedFileNames.length > 0
                                ? `Redo ready with saved notes (${activeSubject?.name || 'Subject'})`
                                : isBossMode
                                    ? `Ready to launch Dragon Raid${activeSubject?.name ? ` (${activeSubject.name})` : ''}`
                                    : `Ready to start Classic Match${activeSubject?.name ? ` (${activeSubject.name})` : ''}`}
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0 max-md:w-full max-md:flex-col-reverse max-md:items-stretch">
                    <button
                        type="button"
                        onClick={() => onNavigate?.('mode-select')}
                        className="px-4 py-2 rounded-xl bg-[#09152E] hover:bg-[#132959] border border-[#D8B878]/35 text-[#FAF6EE] text-xs font-bold transition max-md:w-full"
                    >
                        Change Mode
                    </button>
                    <button
                        type="submit"
                        disabled={!isReadyToStart || isGuest}
                        className={`px-5 py-2 rounded-xl text-xs font-black transition inline-flex items-center justify-center gap-1.5 max-md:w-full ${isReadyToStart && !isGuest
                            ? isBossMode
                                ? 'bg-gradient-to-b from-amber-400 to-orange-500 text-[#09152E] shadow-[0_0_16px_rgba(249,115,22,0.4)] hover:brightness-110 cursor-pointer'
                                : 'bg-gradient-to-b from-[#E5C98F] to-[#D8B878] text-[#09152E] shadow hover:brightness-105 cursor-pointer'
                            : 'bg-[#1D2D50] border border-dashed border-[#A9B8D6]/45 text-[#FAF6EE]/80 opacity-75 cursor-not-allowed'
                            }`}
                    >
                        {isBossMode ? (
                            <>
                                <Flame className="w-3.5 h-3.5" />
                                Enter Dragon Raid
                            </>
                        ) : (
                            'Start Classic Match'
                        )}
                    </button>
                </div>
            </div>
        </form>
    );
}