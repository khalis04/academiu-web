import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Flame,
    Shield,
    Sparkles,
    Clock,
    Heart,
    RotateCcw,
    Swords,
    Trophy,
    AlertCircle,
    CheckCircle2,
    XCircle,
    Star,
    Eye,
    Folder,
    ChevronRight,
    Volume2,
    VolumeX,
    Zap,
    HelpCircle
} from 'lucide-react';
import { RankCrest } from '../App';
import { checkDrillAnswer, requestFiftyFifty, submitDrill } from '../api/endpoints';
import { mapDrillResult } from '../api/mappers';

const BASE_DAMAGE = 120;
const CRIT_DAMAGE = 150;
const MAX_HEARTS = 3;
const STARTING_SHIELDS = 1;
const MAX_REDEMPTION_QUESTIONS = 2;

const DEFAULT_BOSS_STAGES = [
    { name: 'Ember Hatchling', imageSrc: '/bosses/hatchling.png' },
    { name: 'Magma Drake', imageSrc: '/bosses/drake.png' },
    { name: 'Obsidian Wyrm', imageSrc: '/bosses/wyrm.png' },
    { name: 'Infernal Sovereign', imageSrc: '/bosses/sovereign.png' }
];

const DRAGON_STAGE_TEMPLATES = [
    {
        id: 'hatchling',
        name: 'Ember Hatchling',
        rankLabel: 'STAGE I • WEAK',
        badgeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
        imageFilter: 'none',
        auraColor: '#34d399',
        hpGradient: 'linear-gradient(90deg, #065f46, #059669, #34d399, #a7f3d0, #10b981)'
    },
    {
        id: 'drake',
        name: 'Magma Drake',
        rankLabel: 'STAGE II • RISING',
        badgeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
        imageFilter: 'none',
        auraColor: '#fb923c',
        hpGradient: 'linear-gradient(90deg, #7c2d12, #ea580c, #fb923c, #fde047, #c2410c)'
    },
    {
        id: 'wyrm',
        name: 'Obsidian Wyrm',
        rankLabel: 'STAGE III • FIERCE',
        badgeClass: 'bg-orange-600/25 text-orange-200 border-orange-400/60',
        imageFilter: 'none',
        auraColor: '#f97316',
        hpGradient: 'linear-gradient(90deg, #450a0a, #991b1b, #ea580c, #facc15, #7f1d1d)'
    },
    {
        id: 'sovereign',
        name: 'Infernal Sovereign',
        rankLabel: 'FINAL STAGE • APEX',
        badgeClass: 'bg-rose-600/30 text-rose-100 border-rose-400/70',
        imageFilter: 'none',
        auraColor: '#ef4444',
        hpGradient: 'linear-gradient(90deg, #4c0519, #be123c, #f43f5e, #fde047, #9f1239)'
    }
];

const buildDragonStages = (questionCount, fallbackImage, customStages = null) => {
    const safeTotal = Math.max(1, Number(questionCount) || 1);
    const stageCount =
        safeTotal <= 2 ? 1 : safeTotal <= 5 ? 2 : safeTotal <= 8 ? 3 : 4;

    const selectedTemplates =
        stageCount === 1
            ? [DRAGON_STAGE_TEMPLATES[1]]
            : stageCount === 2
                ? [DRAGON_STAGE_TEMPLATES[0], DRAGON_STAGE_TEMPLATES[3]]
                : stageCount === 3
                    ? [DRAGON_STAGE_TEMPLATES[0], DRAGON_STAGE_TEMPLATES[1], DRAGON_STAGE_TEMPLATES[3]]
                    : DRAGON_STAGE_TEMPLATES;

    const baseSlice = Math.floor(safeTotal / stageCount);
    const remainder = safeTotal % stageCount;
    let cursor = 0;

    return selectedTemplates.map((tpl, idx) => {
        const qCount = baseSlice + (idx < remainder ? 1 : 0);
        const startQ = cursor;
        const endQ = cursor + qCount;
        cursor = endQ;

        const custom = Array.isArray(customStages) ? customStages[idx] : null;
        return {
            ...tpl,
            stageIndex: idx,
            totalStages: stageCount,
            name: custom?.name || (stageCount === 1 ? 'Volcanic Dragon' : tpl.name),
            imageSrc: custom?.imageSrc || fallbackImage,
            questionCount: qCount,
            startQ,
            endQ,
            maxHp: qCount * BASE_DAMAGE
        };
    });
};

const getQuestionDiagramSrc = (q) => {
    if (!q || typeof q !== 'object') return '';
    const candidates = [
        q.diagramUrl,
        q.diagram_url,
        q.diagramSrc,
        q.diagram,
        q.imageUrl,
        q.image_url,
        q.imageSrc,
        q.image,
        q.figureUrl,
        q.attachmentUrl,
        q.figure?.url,
        q.attachment?.url
    ];
    for (const val of candidates) {
        if (typeof val === 'string' && val.trim()) return val.trim();
    }
    return '';
};

const getLimitSeconds = (s) => Math.max(1, Number(s?.countdownMinutes) || 5) * 60;

const computeStarsForScore = (score, passTarget) => {
    if (score >= 100) return 3;
    if (score >= 70) return 2;
    if (score >= passTarget) return 1;
    return 0;
};

const EMBERS = Array.from({ length: 18 }, (_, i) => ({
    id: i,
    left: `${(i * 5.7 + 3) % 96}%`,
    size: `${2 + (i % 3) * 1.5}px`,
    duration: `${3.8 + (i % 5) * 0.9}s`,
    delay: `-${(i * 0.7) % 4.5}s`,
    drift: `${(i % 2 === 0 ? 1 : -1) * (14 + (i % 4) * 10)}px`
}));

const BOSS_STYLES = `
  @keyframes bf-ember-rise {
    0% { transform: translate3d(0, 0, 0) scale(1); opacity: 0; }
    15% { opacity: 0.9; }
    80% { opacity: 0.65; }
    100% { transform: translate3d(var(--bf-drift, 16px), -260px, 0) scale(0.35); opacity: 0; }
  }
  @keyframes bf-slash {
    0% { transform: rotate(-28deg) scaleX(0); opacity: 0; }
    30% { transform: rotate(-28deg) scaleX(1.1); opacity: 1; }
    100% { transform: rotate(-28deg) scaleX(1.35) translateY(-10px); opacity: 0; }
  }
  @keyframes bf-pop {
    0% { transform: translateY(14px) scale(0.75); opacity: 0; }
    22% { transform: translateY(-4px) scale(1.12); opacity: 1; }
    72% { transform: translateY(-12px) scale(1); opacity: 1; }
    100% { transform: translateY(-28px) scale(0.92); opacity: 0; }
  }
  @keyframes bf-shake {
    0%, 100% { transform: translate3d(0, 0, 0); }
    20% { transform: translate3d(-7px, 2px, 0); }
    40% { transform: translate3d(7px, -2px, 0); }
    60% { transform: translate3d(-5px, -1px, 0); }
    80% { transform: translate3d(4px, 1px, 0); }
  }
  @keyframes bf-hit-ring {
    0% { transform: scale(0.3); opacity: 0.95; }
    100% { transform: scale(2.3); opacity: 0; }
  }
  @keyframes bf-shimmer {
    0% { background-position: -200% 0; }
    100% { background-position: 200% 0; }
  }
  @keyframes bf-rage-pulse {
    0%, 100% { box-shadow: 0 0 18px rgba(239, 68, 68, 0.35), inset 0 0 24px rgba(239, 68, 68, 0.14); }
    50% { box-shadow: 0 0 36px rgba(249, 115, 22, 0.65), inset 0 0 38px rgba(239, 68, 68, 0.28); }
  }
  @keyframes bf-dragon-die {
    0%   { transform: translateY(0) scale(1) rotate(0deg); filter: brightness(2) contrast(1.4) saturate(1.8); opacity: 1; }
    18%  { transform: translateY(-6px) scale(1.03) rotate(-1.5deg); filter: brightness(1.6) grayscale(0.2); opacity: 0.95; }
    38%  { transform: translateY(4px) scale(0.98) rotate(1.2deg); filter: brightness(0.9) grayscale(0.6); opacity: 0.72; }
    100% { transform: translateY(46px) scale(0.91) rotate(-1.5deg); filter: brightness(0.32) grayscale(1) blur(1.5px); opacity: 0.22; }
  }
  @keyframes bf-dragon-enter {
    0%   { transform: translateY(34px) scale(0.92); filter: brightness(2.1) saturate(1.6); opacity: 0.15; }
    55%  { transform: translateY(-4px) scale(1.03); filter: brightness(1.35); opacity: 1; }
    100% { transform: translateY(0) scale(1); opacity: 1; }
  }
  @keyframes bf-death-ring {
    0%   { transform: scale(0.2); opacity: 1; border-width: 10px; }
    100% { transform: scale(3.2); opacity: 0; border-width: 1px; }
  }
  @keyframes bf-slain-banner {
    0%   { transform: scale(0.6); opacity: 0; letter-spacing: 0.5em; }
    35%  { transform: scale(1.06); opacity: 1; letter-spacing: 0.18em; }
    80%  { transform: scale(1); opacity: 1; letter-spacing: 0.18em; }
    100% { transform: scale(0.98); opacity: 0; letter-spacing: 0.22em; }
  }
  .bf-ember { animation: bf-ember-rise var(--bf-dur, 4.5s) linear infinite; animation-delay: var(--bf-delay, 0s); }
  .bf-slash { animation: bf-slash 0.42s cubic-bezier(0.2, 0.9, 0.3, 1) forwards; }
  .bf-pop { animation: bf-pop 0.9s cubic-bezier(0.2, 0.85, 0.3, 1) forwards; }
  .bf-shake { animation: bf-shake 0.36s ease-in-out; }
  .bf-hit-ring { animation: bf-hit-ring 0.5s ease-out forwards; }
  .bf-hp-shimmer {
    background-size: 200% 100%;
    animation: bf-shimmer 2.8s linear infinite;
  }
  .bf-rage { animation: bf-rage-pulse 1.5s ease-in-out infinite; }
  .bf-dragon-dead { animation: bf-dragon-die 1.4s cubic-bezier(0.22, 1, 0.36, 1) forwards; }
  .bf-dragon-enter { animation: bf-dragon-enter 0.65s cubic-bezier(0.2, 0.9, 0.3, 1) forwards; }
  .bf-death-ring  { animation: bf-death-ring 1.1s ease-out forwards; }
  .bf-slain-banner { animation: bf-slain-banner 1.8s ease-out forwards; }
`;

export default function BossFight({
    session = null,
    rankInfo,
    passTarget = 60,
    dragonImageSrc = '/bosses/volcanic-dragon.jpg',
    bossStages = DEFAULT_BOSS_STAGES,
    onCompleteDrill,
    onRequestFreshQuestions,
    onGenerateNextDrill,
    onNavigate,
    onExit
}) {
    const questions = session?.questions || [];
    const totalQuestions = Math.max(questions.length, 1);
    const stages = buildDragonStages(
        questions.length,
        dragonImageSrc,
        session?.bossStages || bossStages
    );
    const effectivePassTarget = session?.passTarget ?? passTarget;
    const timerOn = Boolean(session?.timerOn);

    const [phase, setPhase] = useState('playing');
    const [currentIdx, setCurrentIdx] = useState(0);
    const [userAnswers, setUserAnswers] = useState({});
    const [draftText, setDraftText] = useState('');
    const [feedbackByQ, setFeedbackByQ] = useState({});
    const [checkingAnswer, setCheckingAnswer] = useState(false);
    const [actionError, setActionError] = useState('');
    const [generatingNext, setGeneratingNext] = useState(false);
    const [seconds, setSeconds] = useState(() =>
        session?.timerOn ? getLimitSeconds(session) : 0
    );

    const [stageIdx, setStageIdx] = useState(0);
    const [stageHp, setStageHp] = useState(() => stages[0]?.maxHp || BASE_DAMAGE);
    const [defeatedStages, setDefeatedStages] = useState([]);
    const [stageTransitioning, setStageTransitioning] = useState(false);
    const [redemptionQueue, setRedemptionQueue] = useState([]);
    const [redemptionCursor, setRedemptionCursor] = useState(0);
    const [redemptionEpoch, setRedemptionEpoch] = useState(0);
    const [redemptionMode, setRedemptionMode] = useState(false);
    const [hearts, setHearts] = useState(MAX_HEARTS);
    const [combo, setCombo] = useState(0);
    const [totalDamage, setTotalDamage] = useState(0);
    const [muted, setMuted] = useState(false);
    const [showFullExplanation, setShowFullExplanation] = useState(false);

    const [fiftyUsed, setFiftyUsed] = useState(false);
    const [eliminatedByQ, setEliminatedByQ] = useState({});
    const [usingFifty, setUsingFifty] = useState(false);
    const [shieldCharges, setShieldCharges] = useState(STARTING_SHIELDS);

    const [popup, setPopup] = useState(null);
    const [slashBurst, setSlashBurst] = useState(0);
    const [critBurst, setCritBurst] = useState(false);
    const [shakeArena, setShakeArena] = useState(false);
    const [redFlash, setRedFlash] = useState(false);
    const [shieldFlash, setShieldFlash] = useState(false);
    const [deathBurstPlayed, setDeathBurstPlayed] = useState(false);

    const [lastResult, setLastResult] = useState(null);
    const [review, setReview] = useState([]);
    const [showReview, setShowReview] = useState(false);
    const [knockedOut, setKnockedOut] = useState(false);

    const startedAtRef = useRef(Date.now());
    const limitRef = useRef(getLimitSeconds(session));
    const autoSubmittedRef = useRef(false);
    const completedOnceRef = useRef(false);
    const finishingRef = useRef(false);
    const handleFinishBattleRef = useRef(null);
    const userAnswersRef = useRef({});
    const missedQuestionIdsRef = useRef(new Set());
    const redemptionIdsRef = useRef(new Set());
    const redemptionAskedIdsRef = useRef(new Set());
    const finalCorrectByQRef = useRef({});
    const redemptionUsedRef = useRef(false);
    const lastMainQuestionIdxRef = useRef(null);
    const knockoutTimerRef = useRef(null);
    const stageAdvanceTimerRef = useRef(null);
    const vfxTimersRef = useRef([]);
    const audioCtxRef = useRef(null);

    const playSfx = useCallback(
        (type, pitchBoost = 0) => {
            if (muted) return;
            try {
                const AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                if (!audioCtxRef.current) audioCtxRef.current = new AudioCtx();
                const ctx = audioCtxRef.current;
                if (ctx.state === 'suspended') ctx.resume();

                const now = ctx.currentTime;
                const tone = (freqStart, freqEnd, dur, wave = 'triangle', vol = 0.08, delay = 0) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = wave;
                    osc.frequency.setValueAtTime(freqStart, now + delay);
                    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + delay + dur);
                    gain.gain.setValueAtTime(0.001, now + delay);
                    gain.gain.linearRampToValueAtTime(vol, now + delay + 0.015);
                    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + dur);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(now + delay);
                    osc.stop(now + delay + dur + 0.02);
                };

                if (type === 'hit') {
                    const b = 1 + Math.min(pitchBoost, 6) * 0.06;
                    tone(220 * b, 520 * b, 0.14, 'sawtooth', 0.06);
                    tone(440 * b, 660 * b, 0.18, 'triangle', 0.08, 0.04);
                } else if (type === 'crit') {
                    tone(330, 880, 0.16, 'sawtooth', 0.08);
                    tone(554, 1108, 0.22, 'triangle', 0.09, 0.05);
                    tone(659, 1318, 0.26, 'sine', 0.08, 0.1);
                } else if (type === 'shield') {
                    tone(780, 390, 0.2, 'sine', 0.09);
                    tone(1040, 520, 0.25, 'triangle', 0.06, 0.03);
                } else if (type === 'miss') {
                    tone(160, 58, 0.28, 'sawtooth', 0.09);
                    tone(110, 48, 0.32, 'triangle', 0.08, 0.04);
                } else if (type === 'fifty') {
                    tone(520, 920, 0.14, 'sine', 0.06);
                    tone(680, 420, 0.18, 'triangle', 0.05, 0.07);
                } else if (type === 'victory') {
                    tone(523.25, 523.25, 0.18, 'triangle', 0.08, 0);
                    tone(659.25, 659.25, 0.18, 'triangle', 0.08, 0.12);
                    tone(783.99, 783.99, 0.2, 'triangle', 0.09, 0.24);
                    tone(1046.5, 1046.5, 0.45, 'triangle', 0.1, 0.36);
                } else if (type === 'defeat') {
                    tone(293.66, 261.63, 0.26, 'sawtooth', 0.06, 0);
                    tone(233.08, 196, 0.38, 'sawtooth', 0.06, 0.2);
                }
            } catch {
                // Ignore audio errors
            }
        },
        [muted]
    );

    const scheduleVfx = useCallback((fn, delay) => {
        const t = setTimeout(fn, delay);
        vfxTimersRef.current.push(t);
        return t;
    }, []);

    const clearAllTimers = useCallback(() => {
        if (knockoutTimerRef.current) {
            clearTimeout(knockoutTimerRef.current);
            knockoutTimerRef.current = null;
        }
        if (stageAdvanceTimerRef.current) {
            clearTimeout(stageAdvanceTimerRef.current);
            stageAdvanceTimerRef.current = null;
        }
        vfxTimersRef.current.forEach(clearTimeout);
        vfxTimersRef.current = [];
    }, []);

    useEffect(() => {
        clearAllTimers();
        const limit = getLimitSeconds(session);
        const initialStages = buildDragonStages(
            session?.questions?.length || 0,
            dragonImageSrc,
            session?.bossStages || bossStages
        );
        startedAtRef.current = Date.now();
        limitRef.current = limit;
        autoSubmittedRef.current = false;
        completedOnceRef.current = false;
        finishingRef.current = false;
        userAnswersRef.current = {};
        missedQuestionIdsRef.current = new Set();
        redemptionIdsRef.current = new Set();
        redemptionAskedIdsRef.current = new Set();
        finalCorrectByQRef.current = {};
        redemptionUsedRef.current = false;
        lastMainQuestionIdxRef.current = null;

        setPhase('playing');
        setCurrentIdx(0);
        setUserAnswers({});
        setDraftText('');
        setFeedbackByQ({});
        setCheckingAnswer(false);
        setActionError('');
        setGeneratingNext(false);
        setSeconds(timerOn ? limit : 0);
        setStageIdx(0);
        setStageHp(initialStages[0]?.maxHp || BASE_DAMAGE);
        setDefeatedStages([]);
        setStageTransitioning(false);
        setRedemptionQueue([]);
        setRedemptionCursor(0);
        setRedemptionEpoch(0);
        setRedemptionMode(false);
        setHearts(MAX_HEARTS);
        setCombo(0);
        setTotalDamage(0);
        setFiftyUsed(false);
        setEliminatedByQ({});
        setUsingFifty(false);
        setShieldCharges(STARTING_SHIELDS);
        setPopup(null);
        setSlashBurst(0);
        setCritBurst(false);
        setShakeArena(false);
        setRedFlash(false);
        setShieldFlash(false);
        setDeathBurstPlayed(false);
        setLastResult(null);
        setReview([]);
        setShowReview(false);
        setShowFullExplanation(false);
        setKnockedOut(false);

        return clearAllTimers;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [session?.drillId, session?.countdownMinutes, timerOn, totalQuestions, clearAllTimers]);

    const triggerPopup = useCallback(
        (text, tone = 'hit') => {
            const id = Date.now() + Math.random();
            setPopup({ id, text, tone });
            scheduleVfx(() => {
                setPopup((prev) => (prev?.id === id ? null : prev));
            }, 920);
        },
        [scheduleVfx]
    );

    const activeQuestionIndex = redemptionMode
        ? redemptionQueue[redemptionCursor] ?? 0
        : currentIdx;
    const currentQ = questions[activeQuestionIndex] || null;
    const currentDiagramSrc = getQuestionDiagramSrc(currentQ);

    const currentFeedbackKey = currentQ
        ? redemptionMode
            ? `redemption:${stageIdx}:${redemptionEpoch}:${redemptionCursor}:${currentQ.id}`
            : currentQ.id
        : null;
    const currentFeedback = currentFeedbackKey ? feedbackByQ[currentFeedbackKey] || null : null;
    const currentEliminated = currentQ ? eliminatedByQ[currentQ.id] || [] : [];

    useEffect(() => {
        setShowFullExplanation(false);
        if (!currentQ) return;
        setDraftText(redemptionMode ? '' : userAnswersRef.current[currentQ.id] || '');
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [activeQuestionIndex, redemptionMode, redemptionCursor, redemptionEpoch, session?.drillId]);

    const handleFinishBattle = useCallback(
        async (autoSubmitted = false, latestAnswers = null) => {
            if (!session?.drillId || finishingRef.current) return;
            finishingRef.current = true;
            clearAllTimers();

            setActionError('');
            setPhase('submitting');
            try {
                const answerMap = latestAnswers || userAnswersRef.current;
                const answers = questions.map((q) => ({
                    questionId: q.id,
                    answer: answerMap[q.id] || ''
                }));
                const timeSpentSeconds = Math.max(
                    0,
                    Math.floor((Date.now() - startedAtRef.current) / 1000)
                );

                const data = await submitDrill(session.drillId, {
                    answers,
                    timeSpentSeconds,
                    autoSubmitted
                });

                const mapped = mapDrillResult(data.result, {
                    topic: session.subjectName || '',
                    subtopic: session.subtopic || 'Full Material Overview',
                    fileName: session.fileName || 'Study_Material.pdf',
                    format: session.format || 'MCQ'
                });

                const trackedCorrect = questions.reduce(
                    (acc, q) => acc + (finalCorrectByQRef.current[q.id] ? 1 : 0),
                    0
                );
                const trackedScore = Math.round(
                    (trackedCorrect / Math.max(1, questions.length)) * 100
                );

                const useTrackedOutcome = redemptionUsedRef.current;
                const finalCorrect = useTrackedOutcome ? trackedCorrect : (mapped.correct ?? trackedCorrect);
                const finalScore = useTrackedOutcome ? trackedScore : (mapped.score ?? trackedScore);
                const finalStars = computeStarsForScore(finalScore, effectivePassTarget);
                const prevStars = Math.max(0, (mapped.totalStars ?? 0) - (mapped.starDelta ?? 0));
                const finalStarDelta = useTrackedOutcome
                    ? finalStars - (mapped.starsEarned ?? 0)
                    : (typeof mapped.starDelta === 'number'
                        ? mapped.starDelta
                        : finalStars);

                const finalMapped = {
                    ...mapped,
                    correct: finalCorrect,
                    total: questions.length,
                    score: finalScore,
                    starsEarned: finalStars,
                    starDelta: finalStarDelta,
                    totalStars: useTrackedOutcome ? prevStars + finalStars : mapped.totalStars
                };

                setLastResult(finalMapped);
                setReview(Array.isArray(data.review) ? data.review : []);
                setPhase('result');
                playSfx(hearts > 0 && finalMapped.score >= effectivePassTarget ? 'victory' : 'defeat');

                if (!completedOnceRef.current) {
                    completedOnceRef.current = true;
                    onCompleteDrill?.({ result: data.result });
                }
            } catch (err) {
                finishingRef.current = false;
                if (!autoSubmitted) autoSubmittedRef.current = false;
                setActionError(err?.detail || 'Could not finalize battle results. Try again.');
                setPhase('playing');
            }
        },
        [clearAllTimers, effectivePassTarget, hearts, onCompleteDrill, playSfx, questions, session]
    );

    useEffect(() => {
        handleFinishBattleRef.current = handleFinishBattle;
    }, [handleFinishBattle]);

    useEffect(() => {
        if (!session?.drillId || phase !== 'playing') return undefined;

        const isCountdown = Boolean(session.timerOn);
        const initialElapsed = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
        setSeconds(isCountdown ? Math.max(0, limitRef.current - initialElapsed) : initialElapsed);

        const interval = setInterval(() => {
            const elapsed = Math.max(0, Math.floor((Date.now() - startedAtRef.current) / 1000));
            if (isCountdown) {
                const remaining = Math.max(0, limitRef.current - elapsed);
                setSeconds(remaining);
                if (remaining === 0 && !autoSubmittedRef.current) {
                    autoSubmittedRef.current = true;
                    clearInterval(interval);
                    handleFinishBattleRef.current?.(true);
                }
            } else {
                setSeconds(elapsed);
            }
        }, 1000);

        return () => clearInterval(interval);
    }, [session?.drillId, session?.timerOn, phase]);

    const isMcq =
        session?.format === 'MCQ' &&
        Array.isArray(currentQ?.options) &&
        currentQ.options.length > 0;
    const answeredCount = Object.keys(userAnswers).length;
    const allAnswered = answeredCount >= questions.length;

    const currentStage = stages[Math.min(stageIdx, stages.length - 1)] || stages[0];
    const isFinalStage = stageIdx >= stages.length - 1;

    const submitLiveAnswer = useCallback(
        async (answerValue) => {
            if (!session?.drillId || !currentQ || phase !== 'playing') return;
            if (checkingAnswer || currentFeedback || knockedOut || stageTransitioning) return;

            setActionError('');
            setCheckingAnswer(true);
            try {
                const res = await checkDrillAnswer(session.drillId, {
                    questionId: currentQ.id,
                    answer: answerValue
                });

                const isAnswerCorrect = redemptionMode
                    ? (isMcq
                        ? String(answerValue).trim().toUpperCase() === String(res.correctLetter || '').trim().toUpperCase()
                        : String(answerValue).trim().toLowerCase() === String(res.correctAnswer || '').trim().toLowerCase())
                    : Boolean(res.isCorrect);

                const finalAnswer = redemptionMode
                    ? answerValue
                    : (res.studentAnswer ?? answerValue);

                const nextAnswers = { ...userAnswersRef.current, [currentQ.id]: finalAnswer };
                userAnswersRef.current = nextAnswers;
                setUserAnswers(nextAnswers);

                let shieldUsed = false;
                let nextHearts = hearts;

                if (isAnswerCorrect) {
                    missedQuestionIdsRef.current.delete(currentQ.id);
                    finalCorrectByQRef.current[currentQ.id] = true;
                    const nextCombo = combo + 1;
                    const isCrit = nextCombo >= 3;
                    const dmg = isCrit ? CRIT_DAMAGE : BASE_DAMAGE;
                    const overkill = stageHp === 0;
                    const nextHp = Math.max(0, stageHp - dmg);

                    setCombo(nextCombo);
                    setStageHp(nextHp);
                    setTotalDamage((d) => d + dmg);
                    setCritBurst(isCrit || overkill);
                    setSlashBurst((n) => n + 1);
                    setShakeArena(true);
                    scheduleVfx(() => setShakeArena(false), 380);
                    playSfx(isCrit ? 'crit' : 'hit', nextCombo);
                    triggerPopup(
                        overkill
                            ? `OVERKILL -${dmg}!`
                            : redemptionMode
                                ? `REDEMPTION -${dmg}!`
                                : isCrit
                                    ? `CRIT -${dmg}!`
                                    : `-${dmg}!`,
                        isCrit || overkill || redemptionMode ? 'crit' : 'hit'
                    );

                    if (nextHp === 0 && !defeatedStages.includes(stageIdx)) {
                        setDefeatedStages((prev) => [...prev, stageIdx]);
                        setDeathBurstPlayed(true);
                        if (!redemptionMode) {
                            setRedemptionMode(false);
                            setRedemptionQueue([]);
                            setRedemptionCursor(0);
                            setRedemptionEpoch(0);
                            redemptionIdsRef.current = new Set();
                            redemptionAskedIdsRef.current = new Set();
                            lastMainQuestionIdxRef.current = null;
                        }
                        scheduleVfx(() => setDeathBurstPlayed(false), 1850);

                        if (!isFinalStage && !redemptionMode) {
                            setStageTransitioning(true);
                            stageAdvanceTimerRef.current = setTimeout(() => {
                                const nextStageIndex = stageIdx + 1;
                                const nextStage = stages[nextStageIndex];
                                setStageIdx(nextStageIndex);
                                setStageHp(nextStage?.maxHp || BASE_DAMAGE);
                                setStageTransitioning(false);
                                triggerPopup(`${nextStage?.name?.toUpperCase()} APPEARS!`, 'charge');
                            }, 1650);
                        }
                    }
                } else {
                    missedQuestionIdsRef.current.add(currentQ.id);
                    finalCorrectByQRef.current[currentQ.id] = false;
                    if (redemptionMode) {
                        redemptionUsedRef.current = true;
                    }
                    setCombo(0);
                    if (shieldCharges > 0) {
                        shieldUsed = true;
                        setShieldCharges((s) => s - 1);
                        setShieldFlash(true);
                        scheduleVfx(() => setShieldFlash(false), 450);
                        playSfx('shield');
                        triggerPopup('SHIELD BLOCKED!', 'shield');
                    } else {
                        nextHearts = Math.max(0, hearts - 1);
                        setHearts(nextHearts);
                        setRedFlash(true);
                        setShakeArena(true);
                        scheduleVfx(() => setRedFlash(false), 420);
                        scheduleVfx(() => setShakeArena(false), 380);
                        playSfx('miss');
                        triggerPopup('DIRECT MISS!', 'miss');
                    }
                }

                if (redemptionMode) {
                    redemptionAskedIdsRef.current.add(currentQ.id);
                    redemptionIdsRef.current.delete(currentQ.id);
                }

                if (currentFeedbackKey) {
                    setFeedbackByQ((prev) => ({
                        ...prev,
                        [currentFeedbackKey]: {
                            isCorrect: isAnswerCorrect,
                            studentAnswer: finalAnswer,
                            correctAnswer: res.correctAnswer,
                            correctLetter: res.correctLetter,
                            explanation: res.explanation,
                            shieldUsed
                        }
                    }));
                }

                if (nextHearts === 0) {
                    setKnockedOut(true);
                    knockoutTimerRef.current = setTimeout(() => {
                        handleFinishBattle(false, nextAnswers);
                    }, 1250);
                }
            } catch (err) {
                setActionError(err?.detail || 'Could not check answer. Please try again.');
            } finally {
                setCheckingAnswer(false);
            }
        },
        [
            checkingAnswer,
            combo,
            currentFeedback,
            currentFeedbackKey,
            currentQ,
            defeatedStages,
            handleFinishBattle,
            hearts,
            isFinalStage,
            isMcq,
            knockedOut,
            phase,
            playSfx,
            redemptionMode,
            scheduleVfx,
            session?.drillId,
            shieldCharges,
            stageHp,
            stageIdx,
            stageTransitioning,
            stages,
            triggerPopup
        ]
    );

    const handleUseFiftyFifty = useCallback(async () => {
        if (!session?.drillId || !currentQ || !isMcq || phase !== 'playing') return;
        if (fiftyUsed || usingFifty || checkingAnswer || currentFeedback || knockedOut) return;

        setActionError('');
        setUsingFifty(true);
        try {
            const res = await requestFiftyFifty(session.drillId, { questionId: currentQ.id });
            setFiftyUsed(true);
            setEliminatedByQ((prev) => ({
                ...prev,
                [currentQ.id]: Array.isArray(res.eliminatedIndices) ? res.eliminatedIndices : []
            }));
            playSfx('fifty');
            triggerPopup('50:50 CAST!', 'charge');
        } catch (err) {
            if (err?.status === 409) setFiftyUsed(true);
            setActionError(err?.detail || '50:50 could not be used.');
        } finally {
            setUsingFifty(false);
        }
    }, [
        checkingAnswer,
        currentFeedback,
        currentQ,
        fiftyUsed,
        isMcq,
        knockedOut,
        phase,
        playSfx,
        session?.drillId,
        triggerPopup,
        usingFifty
    ]);

    const handleAdvance = useCallback(() => {
        if (phase !== 'playing' || !currentFeedback || knockedOut || stageTransitioning) return;

        const buildRedemptionPool = (excludeIdx) => {
            const idToIdx = new Map(questions.map((q, idx) => [q.id, idx]));
            const poolIndices = Array.from(redemptionIdsRef.current)
                .filter((id) => !redemptionAskedIdsRef.current.has(id))
                .map((id) => idToIdx.get(id))
                .filter((idx) => typeof idx === 'number' && idx !== excludeIdx);

            return poolIndices.slice(0, MAX_REDEMPTION_QUESTIONS);
        };

        if (redemptionMode) {
            if (redemptionCursor < redemptionQueue.length - 1) {
                setRedemptionCursor((c) => c + 1);
            } else {
                handleFinishBattle(false);
            }
            return;
        }

        if (stageHp === 0) {
            if (isFinalStage) {
                handleFinishBattle(false);
            } else {
                const nextStageIndex = stageIdx + 1;
                const nextStage = stages[nextStageIndex];
                setStageIdx(nextStageIndex);
                setStageHp(nextStage?.maxHp || BASE_DAMAGE);
                setRedemptionMode(false);
                setRedemptionQueue([]);
                setRedemptionCursor(0);
                setRedemptionEpoch(0);
                redemptionIdsRef.current = new Set();
                redemptionAskedIdsRef.current = new Set();
                lastMainQuestionIdxRef.current = null;
                setCurrentIdx((prev) => Math.min(questions.length - 1, Math.max(prev + 1, nextStage?.startQ ?? prev + 1)));
            }
            return;
        }

        if (currentIdx < questions.length - 1) {
            setCurrentIdx((i) => i + 1);
        } else {
            lastMainQuestionIdxRef.current = currentIdx;
            const missedIds = questions
                .filter((q) => missedQuestionIdsRef.current.has(q.id))
                .slice(0, MAX_REDEMPTION_QUESTIONS)
                .map((q) => q.id);
            redemptionAskedIdsRef.current = new Set();
            redemptionIdsRef.current = new Set(missedIds);
            const nextPool = buildRedemptionPool(currentIdx);
            if (nextPool.length === 0) {
                handleFinishBattle(false);
                return;
            }
            setRedemptionQueue(nextPool);
            setRedemptionCursor(0);
            setRedemptionEpoch((e) => e + 1);
            setRedemptionMode(true);
            redemptionUsedRef.current = true;
            triggerPopup('REDEMPTION ROUND!', 'charge');
        }
    }, [
        currentFeedback,
        currentIdx,
        handleFinishBattle,
        isFinalStage,
        knockedOut,
        phase,
        questions,
        redemptionCursor,
        redemptionMode,
        redemptionQueue.length,
        stageHp,
        stageIdx,
        stageTransitioning,
        stages,
        triggerPopup
    ]);

    const handleNextSameSetup = useCallback(async () => {
        if (generatingNext) return;
        if (!onGenerateNextDrill) {
            onRequestFreshQuestions?.();
            return;
        }
        setActionError('');
        setGeneratingNext(true);
        try {
            await onGenerateNextDrill({
                drillId: session?.drillId,
                subjectId: session?.subjectId,
                subjectName: session?.subjectName,
                subtopic: session?.subtopic,
                fileName: session?.fileName,
                fileNames: session?.fileNames,
                format: session?.format,
                timerOn: session?.timerOn,
                countdownMinutes: session?.countdownMinutes,
                passTarget: effectivePassTarget,
                bossStages: session?.bossStages
            });
        } catch (err) {
            setActionError(err?.detail || 'Could not generate the next drill. Try again.');
        } finally {
            setGeneratingNext(false);
        }
    }, [
        effectivePassTarget,
        generatingNext,
        onGenerateNextDrill,
        onRequestFreshQuestions,
        session
    ]);

    useEffect(() => {
        const onKeyDown = (e) => {
            if (phase !== 'playing') return;
            const tag = e.target?.tagName?.toLowerCase();
            if (tag === 'input' || tag === 'textarea') return;

            if (currentFeedback && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                handleAdvance();
                return;
            }

            if (isMcq && !currentFeedback && ['1', '2', '3', '4'].includes(e.key)) {
                const idx = Number(e.key) - 1;
                if (idx < currentQ.options.length && !currentEliminated.includes(idx)) {
                    submitLiveAnswer(String.fromCharCode(65 + idx));
                }
            } else if (e.key.toLowerCase() === 'q') {
                handleUseFiftyFifty();
            } else if (e.key.toLowerCase() === 'e' && shieldCharges > 0) {
                setShieldFlash(true);
                scheduleVfx(() => setShieldFlash(false), 320);
                playSfx('shield');
                triggerPopup('SHIELD ARMED', 'shield');
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [
        currentEliminated,
        currentFeedback,
        currentQ,
        handleAdvance,
        handleUseFiftyFifty,
        isMcq,
        phase,
        playSfx,
        scheduleVfx,
        shieldCharges,
        submitLiveAnswer,
        triggerPopup
    ]);

    const formatTime = (secs) => {
        const safe = Math.max(0, secs);
        return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
    };

    if (!session || questions.length === 0) {
        return (
            <div className="game-fit w-full h-full min-h-0 overflow-hidden max-lg:min-h-[60dvh]">
                <div className="relative flex-1 min-h-0 w-full h-full rounded-2xl overflow-hidden border border-[#D8B878]/35 bg-[#070B14] text-[#FAF6EE] flex items-center justify-center p-5 max-lg:flex-none max-lg:min-h-[60dvh] max-md:p-3">
                    <img
                        src={dragonImageSrc}
                        alt="Volcanic Dragon"
                        className="absolute inset-0 w-full h-full object-contain object-center opacity-60"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/70 via-[#070B14]/45 to-[#070B14]/88" />
                    <div className="relative z-10 max-w-md w-full rounded-2xl bg-[#09152E]/88 backdrop-blur-md border border-[#D8B878]/45 p-6 text-center shadow-2xl space-y-3.5">
                        <Swords className="w-10 h-10 mx-auto text-[#D8B878]" />
                        <h2 className="text-xl font-black tracking-wide">Dragon Gauntlet Awaits</h2>
                        <p className="text-xs sm:text-sm text-[#A9B8D6] leading-relaxed">
                            Upload your notes in Match Setup and click <strong className="text-[#FAF6EE]">Boss Fight</strong> to spawn fresh AI questions across progressive dragon stages.
                        </p>
                        <button
                            type="button"
                            onClick={() => (onRequestFreshQuestions ? onRequestFreshQuestions() : onNavigate?.('generator'))}
                            className="w-full py-2.5 rounded-xl bg-gradient-to-b from-amber-400 to-orange-500 text-[#09152E] text-sm font-black shadow-lg hover:brightness-105 transition inline-flex items-center justify-center gap-2"
                        >
                            <Flame className="w-4 h-4" />
                            Open Match Setup
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    const maxStageHp = Math.max(1, currentStage.maxHp);
    const hpPct = Math.max(0, Math.min(100, Math.round((stageHp / maxStageHp) * 100)));
    const isRagePhase = phase === 'playing' && hpPct > 0 && hpPct <= 35;
    const isLowTime = phase === 'playing' && timerOn && seconds <= 30;
    const passed = lastResult ? hearts > 0 && lastResult.score >= effectivePassTarget : false;
    const isCurrentStageDead = stageHp === 0 || (phase === 'result' && passed && isFinalStage);
    const finalStarDelta = lastResult ? lastResult.starDelta ?? lastResult.starsEarned : 0;
    const isCritActive = combo >= 3;

    const popupClass =
        popup?.tone === 'crit'
            ? 'text-3xl md:text-5xl text-amber-300 drop-shadow-[0_4px_22px_rgba(245,158,11,0.95)]'
            : popup?.tone === 'miss'
                ? 'text-2xl md:text-4xl text-rose-400 drop-shadow-[0_4px_16px_rgba(244,63,94,0.9)]'
                : popup?.tone === 'shield'
                    ? 'text-xl md:text-3xl text-sky-300 drop-shadow-[0_4px_16px_rgba(56,189,248,0.9)]'
                    : popup?.tone === 'charge'
                        ? 'text-xs md:text-sm text-[#F5D78E] bg-[#09152E]/88 border border-[#D8B878]/60 px-3 py-1 rounded-full shadow-lg'
                        : 'text-3xl md:text-4xl text-amber-200 drop-shadow-[0_4px_18px_rgba(245,158,11,0.9)]';

    return (
        <div className="game-fit w-full h-full min-h-0 overflow-hidden flex flex-col max-lg:flex-none max-lg:h-auto max-lg:overflow-visible">
            <style>{BOSS_STYLES}</style>

            <div
                className={`relative flex-1 min-h-0 w-full h-full rounded-2xl overflow-hidden border flex flex-col gap-3 p-3 md:p-4 bg-[#081326] text-[#FAF6EE] select-none transition max-lg:flex-none max-lg:h-auto max-lg:overflow-visible max-md:gap-2 max-md:p-2 ${shakeArena ? 'bf-shake' : ''
                    } ${isRagePhase
                        ? 'border-red-500/80 bf-rage'
                        : 'border-[#D8B878]/60 shadow-2xl'
                    }`}
            >
                {/* Impact overlays */}
                {redFlash && <div className="absolute inset-0 bg-red-600/35 pointer-events-none z-20" />}
                {shieldFlash && (
                    <div
                        className="absolute inset-0 pointer-events-none z-20"
                        style={{
                            background: 'radial-gradient(circle at center, rgba(56,189,248,0.12) 0%, rgba(56,189,248,0.38) 100%)',
                            boxShadow: 'inset 0 0 50px rgba(56,189,248,0.65)'
                        }}
                    />
                )}

                {/* TOP ORNATE GOLD BOSS HP BAR + STAGE GAUNTLET PIPS */}
                <div className="relative z-10 w-full shrink-0">
                    <div className="flex items-end justify-between gap-2 mb-1.5 max-md:flex-wrap">
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="font-serif font-black tracking-wider text-base md:text-2xl uppercase text-[#FAF6EE] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] leading-none">
                                {currentStage.name}
                            </span>
                            <span className={`text-[9px] font-black px-1.5 py-0.5 rounded border tracking-widest ${currentStage.badgeClass}`}>
                                {currentStage.rankLabel}
                            </span>
                            {redemptionMode && stageHp > 0 && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-300 text-amber-200 tracking-widest">
                                    REDEMPTION
                                </span>
                            )}
                            {isRagePhase && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-red-600/90 text-white tracking-widest">
                                    RAGE
                                </span>
                            )}
                            {stageHp === 0 && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-400 text-[#09152E] tracking-widest">
                                    SLAIN
                                </span>
                            )}
                            <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-[#DCE6F8]/90 bg-[#09152E]/65 border border-[#D8B878]/30 px-2 py-0.5 rounded-full truncate max-w-[210px]">
                                <Folder className="w-2.5 h-2.5 text-[#D8B878] shrink-0" />
                                <span className="truncate">{session.subjectName}</span>
                            </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                            {phase === 'playing' && (
                                <div
                                    className={`flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-bold border ${isLowTime
                                        ? 'bg-rose-950/90 border-rose-500 text-rose-300 animate-pulse'
                                        : 'bg-[#09152E]/75 border-[#D8B878]/40 text-[#FAF6EE]'
                                        }`}
                                >
                                    <Clock className="w-3 h-3 text-[#D8B878]" />
                                    {formatTime(seconds)}
                                </div>
                            )}
                            <span className="font-serif font-black text-base md:text-xl text-[#FAF6EE] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)] leading-none">
                                {stageHp} / {maxStageHp}
                            </span>
                            <button
                                type="button"
                                onClick={() => setMuted((m) => !m)}
                                title={muted ? 'Unmute SFX' : 'Mute SFX'}
                                className="p-1 rounded-md bg-[#09152E]/80 border border-[#D8B878]/40 text-[#D8B878] hover:border-[#F5D78E] transition"
                            >
                                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                            </button>
                            {onExit && phase !== 'submitting' && (
                                <button
                                    type="button"
                                    onClick={onExit}
                                    className="px-2 py-0.5 rounded-md bg-[#09152E]/80 border border-[#D8B878]/40 text-[11px] font-bold hover:border-[#F5D78E] transition"
                                >
                                    Exit
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Ornate HP Frame with Gold Diamond End-Caps */}
                    <div className="relative flex items-center">
                        <span className="w-3 h-3 rotate-45 bg-[#D8B878] border border-[#09152E] shadow shrink-0 -mr-1.5 z-10" />
                        <div className="relative flex-1 h-4 md:h-5 bg-[#090F1D]/90 border-2 border-[#D8B878]/90 overflow-hidden shadow-[0_4px_16px_rgba(0,0,0,0.7)]">
                            <div
                                className="absolute inset-y-0 left-0 bg-[#FAF6EE]/80 transition-all duration-1000 ease-out"
                                style={{ width: `${hpPct}%` }}
                            />
                            <div
                                className="relative h-full transition-all duration-200 ease-out bf-hp-shimmer"
                                style={{
                                    width: `${hpPct}%`,
                                    backgroundImage: isRagePhase
                                        ? 'linear-gradient(90deg, #7f1d1d, #ef4444, #f97316, #ef4444, #7f1d1d)'
                                        : currentStage.hpGradient
                                }}
                            />
                        </div>
                        <span className="w-3 h-3 rotate-45 bg-[#D8B878] border border-[#09152E] shadow shrink-0 -ml-1.5 z-10" />
                    </div>

                    {/* Stage Progression Strip */}
                    {stages.length > 1 && (
                        <div className="mt-1.5 flex items-center gap-1.5">
                            {stages.map((st, idx) => {
                                const isDone = defeatedStages.includes(idx);
                                const isActive = idx === stageIdx;
                                return (
                                    <div
                                        key={st.id}
                                        className={`flex-1 h-1.5 rounded-full border transition-all ${isDone
                                            ? 'bg-emerald-400 border-emerald-200'
                                            : isActive
                                                ? 'bg-amber-400 border-amber-200 shadow-[0_0_8px_rgba(251,191,36,0.7)]'
                                                : 'bg-[#09152E]/80 border-[#D8B878]/30'
                                            }`}
                                        title={`${st.name} (${st.questionCount} Qs)`}
                                    />
                                );
                            })}
                            <span className="text-[9px] font-mono font-bold text-[#D8B878] shrink-0">
                                {defeatedStages.length}/{stages.length} Slain
                            </span>
                        </div>
                    )}
                </div>

                {/* PHASE: PLAYING — SIDE-BY-SIDE DRAGON ARENA (LEFT) + QUESTION PANEL (RIGHT) */}
                {phase === 'playing' && currentQ && (
                    <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch max-lg:flex-none">
                        {/* LEFT COLUMN: Framed Dragon Viewport + Bottom HUD Bar */}
                        <div className="lg:col-span-5 min-h-[220px] rounded-xl bg-[#070A10] border-2 border-[#D8B878]/75 overflow-hidden flex flex-col justify-between shadow-2xl max-lg:min-h-0">
                            <div className="relative flex-1 min-h-0 overflow-hidden flex items-center justify-center max-lg:h-[150px] max-lg:flex-none max-md:h-[120px]">
                                <img
                                    src={currentStage.imageSrc}
                                    alt=""
                                    aria-hidden="true"
                                    style={{
                                        filter:
                                            currentStage.imageFilter && currentStage.imageFilter !== 'none'
                                                ? `${currentStage.imageFilter} blur(24px)`
                                                : 'blur(24px)'
                                    }}
                                    className="absolute inset-0 w-full h-full object-cover scale-110 opacity-40 pointer-events-none"
                                />
                                <img
                                    key={currentStage.id}
                                    src={currentStage.imageSrc}
                                    alt={currentStage.name}
                                    style={{
                                        filter:
                                            !isCurrentStageDead && currentStage.imageFilter !== 'none'
                                                ? currentStage.imageFilter
                                                : undefined
                                    }}
                                    className={`relative z-[1] w-full h-full object-contain object-center pointer-events-none transition duration-200 ${isCurrentStageDead
                                        ? 'bf-dragon-dead'
                                        : stageIdx > 0 && !deathBurstPlayed
                                            ? 'bf-dragon-enter'
                                            : slashBurst > 0 && shakeArena
                                                ? 'brightness-125 contrast-110'
                                                : 'brightness-100'
                                        }`}
                                />

                                <div className="absolute inset-0 overflow-hidden pointer-events-none z-[2]">
                                    {EMBERS.map((e) => (
                                        <span
                                            key={e.id}
                                            className="bf-ember absolute bottom-4 rounded-full"
                                            style={{
                                                left: e.left,
                                                width: e.size,
                                                height: e.size,
                                                background: isRagePhase ? '#ff4d2e' : currentStage.auraColor,
                                                boxShadow: `0 0 8px ${isRagePhase ? '#ff2e00' : currentStage.auraColor}`,
                                                '--bf-dur': e.duration,
                                                '--bf-delay': e.delay,
                                                '--bf-drift': e.drift
                                            }}
                                        />
                                    ))}
                                </div>

                                {slashBurst > 0 && (
                                    <div key={slashBurst} className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                                        <div
                                            className={`bf-hit-ring absolute w-24 h-24 rounded-full border-4 ${critBurst ? 'border-amber-300 shadow-[0_0_28px_rgba(251,191,36,0.9)]' : 'border-orange-400'
                                                }`}
                                        />
                                        <div
                                            className={`bf-slash w-60 h-2 rounded-full ${critBurst
                                                ? 'bg-gradient-to-r from-transparent via-amber-200 to-transparent shadow-[0_0_22px_#fbbf24]'
                                                : 'bg-gradient-to-r from-transparent via-orange-200 to-transparent shadow-[0_0_16px_#f97316]'
                                                }`}
                                        />
                                    </div>
                                )}

                                {isCurrentStageDead && deathBurstPlayed && (
                                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
                                        <div className="bf-death-ring absolute w-36 h-36 rounded-full border-amber-300 shadow-[0_0_50px_rgba(251,191,36,0.9)]" />
                                        <span className="bf-slain-banner font-serif font-black text-2xl md:text-3xl text-amber-200 uppercase drop-shadow-[0_4px_24px_rgba(245,158,11,0.95)]">
                                            {isFinalStage ? 'Dragon Slain' : `${currentStage.name} Slain`}
                                        </span>
                                    </div>
                                )}

                                {stageTransitioning && !isFinalStage && (
                                    <div className="absolute inset-0 flex items-center justify-center z-20">
                                        <div className="px-3.5 py-1 rounded-full bg-[#09152E]/90 border border-[#F5D78E]/70 text-[10px] font-black tracking-widest uppercase text-[#F5D78E] animate-pulse">
                                            Next Dragon Rising…
                                        </div>
                                    </div>
                                )}

                                {popup && (
                                    <div
                                        key={popup.id}
                                        className={`bf-pop absolute inset-x-0 top-[20%] text-center font-serif font-black italic tracking-wide z-20 ${popupClass}`}
                                    >
                                        {popup.text}
                                    </div>
                                )}
                            </div>

                            {/* Bottom HUD Strip: Hearts, Combo, 50:50, Shield */}
                            <div className="px-3 py-2 bg-[#07101F]/95 border-t border-[#D8B878]/45 flex items-center justify-between gap-2 shrink-0">
                                <div className="flex items-center gap-2">
                                    <div className="flex items-center gap-0.5" title="Hearts">
                                        {[0, 1, 2].map((i) => (
                                            <Heart
                                                key={i}
                                                className={`w-4 h-4 transition-all ${i < hearts
                                                    ? 'text-rose-500 fill-rose-500 drop-shadow-[0_0_5px_rgba(244,63,94,0.8)]'
                                                    : 'text-slate-600 scale-90'
                                                    }`}
                                            />
                                        ))}
                                    </div>

                                    <div
                                        className={`px-2 py-0.5 rounded border text-[10px] font-black tracking-wide leading-none flex items-center gap-1 ${isCritActive
                                            ? 'bg-amber-500/25 border-amber-300 text-amber-200 shadow-[0_0_8px_rgba(251,191,36,0.45)]'
                                            : 'bg-[#1D2433] border-[#D8B878]/65 text-[#F5D78E]'
                                            }`}
                                    >
                                        {isCritActive && <Zap className="w-3 h-3 text-amber-300" />}
                                        COMBO x{Math.max(1, combo)}
                                    </div>
                                </div>

                                <div className="flex items-center gap-1.5">
                                    <button
                                        type="button"
                                        disabled={!isMcq || fiftyUsed || usingFifty || checkingAnswer || Boolean(currentFeedback) || knockedOut}
                                        onClick={handleUseFiftyFifty}
                                        title={isMcq ? 'Eliminate 2 wrong options once per battle (Q)' : 'MCQ only'}
                                        className={`px-2.5 py-1 rounded border flex items-center gap-1 text-[10px] font-black transition relative ${isMcq && !fiftyUsed && !currentFeedback && !knockedOut
                                            ? 'bg-[#111E36] border-[#D8B878]/80 text-[#FAF6EE] hover:border-[#F5D78E] hover:brightness-110'
                                            : 'bg-slate-900/70 border-slate-700 text-slate-500 opacity-45 cursor-not-allowed'
                                            }`}
                                    >
                                        <span className="text-[8px] text-[#F5D78E] font-bold">Q</span>
                                        <Sparkles className="w-3 h-3 text-amber-400" />
                                        <span>{usingFifty ? '..' : '50:50'}</span>
                                    </button>

                                    <button
                                        type="button"
                                        onClick={() => {
                                            if (shieldCharges > 0) {
                                                setShieldFlash(true);
                                                scheduleVfx(() => setShieldFlash(false), 320);
                                                playSfx('shield');
                                                triggerPopup('SHIELD ARMED', 'shield');
                                            }
                                        }}
                                        title="Auto-blocks your first missed hit (E)"
                                        className={`px-2.5 py-1 rounded border flex items-center gap-1 text-[10px] font-black relative transition ${shieldCharges > 0
                                            ? 'bg-[#111E36] border-[#D8B878]/80 text-amber-200 hover:border-[#F5D78E] hover:brightness-110'
                                            : 'bg-slate-900/70 border-slate-700 text-slate-500 opacity-45'
                                            }`}
                                    >
                                        <span className="text-[8px] text-[#F5D78E] font-bold">E</span>
                                        <Shield className="w-3 h-3 text-amber-300" />
                                        <span>x{shieldCharges}</span>
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* RIGHT COLUMN: High-Readability Question & Stacked Options Panel */}
                        <div className="lg:col-span-7 min-h-0 rounded-xl bg-[#0A1526]/95 border-2 border-[#D8B878]/80 p-4 md:p-5 shadow-2xl flex flex-col justify-between gap-3 overflow-y-auto game-scroll max-lg:flex-none max-lg:overflow-visible max-md:p-3">
                            <div className="space-y-3">
                                {actionError && (
                                    <div className="px-3 py-1.5 rounded-lg bg-rose-950/92 border border-rose-500/60 text-rose-200 text-xs font-bold flex items-center justify-between gap-2">
                                        <span className="flex items-center gap-1.5 truncate">
                                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                            <span className="truncate">{actionError}</span>
                                        </span>
                                        {(allAnswered || (timerOn && seconds === 0)) && (
                                            <button
                                                type="button"
                                                onClick={() => handleFinishBattle(timerOn && seconds === 0)}
                                                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black shrink-0"
                                            >
                                                Retry Submit
                                            </button>
                                        )}
                                    </div>
                                )}

                                <div className="flex items-start justify-between gap-3">
                                    <div className="space-y-1.5 flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            {redemptionMode && (
                                                <span className="px-2 py-0.5 rounded bg-amber-500/25 border border-amber-300/70 text-[10px] font-black text-amber-200 uppercase">
                                                    Redemption
                                                </span>
                                            )}
                                            <span className="text-[11px] font-mono font-bold text-[#D8B878]">
                                                {redemptionMode
                                                    ? `Redemption ${redemptionCursor + 1} / ${Math.max(1, redemptionQueue.length)}`
                                                    : `Question ${activeQuestionIndex + 1} / ${questions.length}`}
                                            </span>
                                        </div>
                                        <h3 className="text-base sm:text-lg md:text-xl font-bold text-[#FAF6EE] leading-snug">
                                            {currentQ.question}
                                        </h3>
                                    </div>
                                </div>

                                {currentDiagramSrc && (
                                    <div className="rounded-xl bg-[#07101F] border border-[#D8B878]/50 p-2 flex items-center justify-center max-h-44">
                                        <img
                                            src={currentDiagramSrc}
                                            alt="Material diagram"
                                            className="max-h-40 w-auto object-contain rounded-lg"
                                        />
                                    </div>
                                )}

                                {showFullExplanation && currentFeedback?.explanation && (
                                    <div className="rounded-lg bg-[#09152E] border border-[#D8B878]/65 px-3 py-2 text-xs text-[#FAF6EE] flex items-start justify-between gap-2">
                                        <span className="leading-relaxed">{currentFeedback.explanation}</span>
                                        <button
                                            type="button"
                                            onClick={() => setShowFullExplanation(false)}
                                            className="text-[10px] font-black text-[#D8B878] hover:underline shrink-0"
                                        >
                                            Hide
                                        </button>
                                    </div>
                                )}

                                {isMcq ? (
                                    <div className="flex flex-col gap-2">
                                        {currentQ.options.map((opt, idx) => {
                                            const letter = String.fromCharCode(65 + idx);
                                            const isEliminated = currentEliminated.includes(idx);
                                            const chosenLetter = redemptionMode
                                                ? (currentFeedback?.studentAnswer || '')
                                                : (currentFeedback?.studentAnswer || userAnswers[currentQ.id] || '');
                                            const isChosen = chosenLetter.toUpperCase() === letter;
                                            const isRight = currentFeedback?.correctLetter === letter;

                                            let btnStyle =
                                                'bg-[#132238]/95 border-[#D8B878]/45 text-[#FAF6EE] hover:border-[#F5D78E] hover:bg-[#1B3152]';
                                            if (isEliminated && !currentFeedback) {
                                                btnStyle =
                                                    'opacity-25 line-through cursor-not-allowed bg-slate-900/70 border-slate-800 text-slate-400';
                                            } else if (currentFeedback) {
                                                if (isRight) {
                                                    btnStyle = 'bg-amber-500/25 border-[#F5D78E] text-amber-100 shadow-[0_0_12px_rgba(245,215,142,0.4)]';
                                                } else if (isChosen) {
                                                    btnStyle = 'bg-rose-900/80 border-rose-400 text-rose-100';
                                                } else {
                                                    btnStyle = 'bg-[#101C30]/55 border-slate-700/60 text-slate-400';
                                                }
                                            }

                                            return (
                                                <button
                                                    key={`${currentFeedbackKey}-${idx}`}
                                                    type="button"
                                                    disabled={isEliminated || checkingAnswer || Boolean(currentFeedback) || knockedOut || stageTransitioning}
                                                    onClick={() => submitLiveAnswer(letter)}
                                                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg border text-left text-sm md:text-base font-medium transition ${btnStyle}`}
                                                >
                                                    <span className="w-6 h-6 rounded bg-[#09152E] border border-[#D8B878]/70 flex items-center justify-center text-xs font-black text-[#F5D78E] shrink-0">
                                                        {letter}
                                                    </span>
                                                    <span className="leading-snug whitespace-normal break-words">{opt}</span>
                                                </button>
                                            );
                                        })}
                                    </div>
                                ) : (
                                    <div className="flex gap-2">
                                        <input
                                            type="text"
                                            disabled={checkingAnswer || Boolean(currentFeedback) || knockedOut || stageTransitioning}
                                            value={currentFeedback ? currentFeedback.studentAnswer : draftText}
                                            onChange={(e) => setDraftText(e.target.value)}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    if (currentFeedback) handleAdvance();
                                                    else if (draftText.trim()) submitLiveAnswer(draftText.trim());
                                                }
                                            }}
                                            placeholder="Type your answer and press Enter..."
                                            className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#132238] border border-[#D8B878]/50 text-sm text-[#FAF6EE] placeholder:text-[#7F92B8] focus:outline-none focus:border-[#F5D78E] disabled:opacity-60"
                                        />
                                        {!currentFeedback && (
                                            <button
                                                type="button"
                                                disabled={checkingAnswer || !draftText.trim() || knockedOut || stageTransitioning}
                                                onClick={() => submitLiveAnswer(draftText.trim())}
                                                className="px-4 py-2.5 rounded-lg bg-gradient-to-b from-amber-400 to-orange-500 text-[#09152E] text-sm font-black disabled:opacity-40"
                                            >
                                                {checkingAnswer ? '…' : 'Strike!'}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            {currentFeedback && (
                                <div
                                    className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-3 text-xs max-md:flex-wrap ${currentFeedback.isCorrect
                                        ? 'bg-emerald-950/85 border-emerald-400/60 text-emerald-100'
                                        : 'bg-rose-950/85 border-rose-400/60 text-rose-100'
                                        }`}
                                >
                                    <div className="flex items-center gap-2 min-w-0 flex-1">
                                        {currentFeedback.isCorrect ? (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                                        ) : currentFeedback.shieldUsed ? (
                                            <Shield className="w-4 h-4 text-sky-400 shrink-0" />
                                        ) : (
                                            <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                                        )}
                                        <span className="font-black shrink-0">
                                            {currentFeedback.isCorrect
                                                ? 'Hit!'
                                                : currentFeedback.shieldUsed
                                                    ? 'Blocked!'
                                                    : 'Missed!'}
                                        </span>
                                        {!currentFeedback.isCorrect && (
                                            <span className="truncate text-[#FAF6EE]/90">
                                                Correct: <strong>{currentFeedback.correctAnswer}</strong>
                                            </span>
                                        )}
                                        {currentFeedback.explanation && (
                                            <button
                                                type="button"
                                                onClick={() => setShowFullExplanation((v) => !v)}
                                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#F5D78E] hover:underline shrink-0"
                                            >
                                                <HelpCircle className="w-3.5 h-3.5" />
                                                Why?
                                            </button>
                                        )}
                                    </div>

                                    {knockedOut ? (
                                        <span className="text-[11px] font-black text-rose-300 animate-pulse shrink-0">
                                            KO…
                                        </span>
                                    ) : stageTransitioning ? (
                                        <span className="text-[11px] font-black text-amber-300 animate-pulse shrink-0">
                                            Next Dragon…
                                        </span>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={handleAdvance}
                                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-gradient-to-b from-[#F5D78E] to-[#D8B878] text-[#09152E] text-xs font-black hover:brightness-105 shrink-0"
                                        >
                                            {stageHp === 0 && !redemptionMode ? (
                                                isFinalStage ? (
                                                    <>
                                                        <Swords className="w-3.5 h-3.5" /> Finish
                                                    </>
                                                ) : (
                                                    <>
                                                        Next Dragon <ChevronRight className="w-3.5 h-3.5" />
                                                    </>
                                                )
                                            ) : (
                                                <>
                                                    {redemptionMode ? 'Redeem' : 'Next'} <ChevronRight className="w-3.5 h-3.5" />
                                                </>
                                            )}
                                        </button>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                {/* PHASE: SUBMITTING */}
                {phase === 'submitting' && (
                    <div className="relative z-10 flex-1 flex items-center justify-center max-lg:flex-none max-lg:py-10">
                        <div className="rounded-xl bg-[#09152E]/92 backdrop-blur-md border border-[#D8B878]/50 px-6 py-3 text-center shadow-2xl">
                            <div className="text-xs font-black text-[#D8B878] animate-pulse">
                                Saving battle record &amp; updating stars…
                            </div>
                        </div>
                    </div>
                )}

                {/* PHASE: RESULT */}
                {phase === 'result' && lastResult && (
                    <div className="relative z-10 flex-1 min-h-0 flex items-center justify-center max-lg:flex-none max-lg:items-stretch">
                        <div className="max-w-2xl w-full mx-auto rounded-2xl bg-[#09152E]/95 backdrop-blur-md border-2 border-[#D8B878]/70 p-4 shadow-2xl flex flex-col gap-3 max-h-full overflow-hidden max-lg:max-h-none max-lg:overflow-visible max-md:p-3">
                            {actionError && (
                                <div className="px-2.5 py-1 rounded-lg bg-rose-950/92 border border-rose-500/60 text-rose-200 text-[10px] font-bold flex items-center gap-1.5 shrink-0">
                                    <AlertCircle className="w-3 h-3 shrink-0" />
                                    <span>{actionError}</span>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center gap-3 shrink-0">
                                {rankInfo?.currentTier && <RankCrest tierName={rankInfo.currentTier.name} size="md" />}
                                <div className="flex-1 min-w-[160px]">
                                    <div className="flex items-center gap-2">
                                        <Trophy className={`w-5 h-5 ${passed ? 'text-[#D8B878]' : 'text-slate-400'}`} />
                                        <h2 className="text-lg md:text-xl font-black tracking-wide leading-tight">
                                            {passed ? 'GAUNTLET CLEARED!' : 'FALLEN IN BATTLE'}
                                        </h2>
                                    </div>
                                    <p className="text-[11px] text-[#A9B8D6] truncate">
                                        {lastResult.topic} • {lastResult.subtopic} • {defeatedStages.length}/{stages.length} Dragons Slain
                                    </p>
                                </div>
                                <div className="flex flex-col items-center gap-0.5">
                                    <div className="flex items-center gap-0.5">
                                        {[1, 2, 3].map((star) => (
                                            <Star
                                                key={star}
                                                className={`w-6 h-6 ${star <= lastResult.starsEarned
                                                    ? 'text-amber-400 fill-amber-400'
                                                    : 'text-slate-600'
                                                    }`}
                                            />
                                        ))}
                                    </div>
                                    {lastResult.streakEvent && (
                                        <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-amber-500/20 text-[#F5D78E] border border-[#D8B878]/45">
                                            {lastResult.streakEvent}
                                        </span>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 text-center shrink-0">
                                <div className="p-2 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                                    <div className="text-[9px] uppercase font-bold text-[#A9B8D6]">Correct</div>
                                    <div className="text-sm md:text-base font-black font-mono">
                                        {lastResult.correct}/{lastResult.total}
                                    </div>
                                </div>
                                <div className="p-2 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                                    <div className="text-[9px] uppercase font-bold text-[#A9B8D6]">Score</div>
                                    <div className={`text-sm md:text-base font-black font-mono ${passed ? 'text-emerald-400' : 'text-rose-400'}`}>
                                        {lastResult.score}%
                                    </div>
                                </div>
                                <div className="p-2 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                                    <div className="text-[9px] uppercase font-bold text-[#A9B8D6]">Damage</div>
                                    <div className="text-sm md:text-base font-black font-mono text-amber-300">{totalDamage}</div>
                                </div>
                                <div className="p-2 rounded-xl bg-[#0D1F44] border border-[#D8B878]/25">
                                    <div className="text-[9px] uppercase font-bold text-[#A9B8D6]">Time</div>
                                    <div className="text-sm md:text-base font-black font-mono">{lastResult.timeSpent}</div>
                                </div>
                                <div className="p-2 rounded-xl bg-amber-500/15 border border-[#D8B878]/45">
                                    <div className="text-[9px] uppercase font-bold text-[#F5D78E]">Stars</div>
                                    <div className={`text-sm md:text-base font-black font-mono ${finalStarDelta < 0 ? 'text-rose-400' : 'text-amber-300'}`}>
                                        {finalStarDelta > 0 ? `+${finalStarDelta}` : finalStarDelta}
                                    </div>
                                </div>
                            </div>

                            {showReview && review.length > 0 && (
                                <div className="flex-1 min-h-0 max-h-36 overflow-y-auto game-scroll space-y-1.5 pr-1 max-lg:flex-none max-lg:max-h-64">
                                    {review.map((item, idx) => (
                                        <div
                                            key={item.questionId}
                                            className="p-2.5 rounded-lg bg-[#0D1F44] border border-white/10 text-[11px] space-y-0.5"
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <span className="font-bold text-[#FAF6EE]">
                                                    Q{idx + 1}. {item.question}
                                                </span>
                                                {item.isCorrect ? (
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                                                ) : (
                                                    <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                                                )}
                                            </div>
                                            <div className="text-[#A9B8D6] flex flex-wrap gap-x-3">
                                                <span>
                                                    Yours:{' '}
                                                    <strong className={item.isCorrect ? 'text-emerald-300' : 'text-rose-300'}>
                                                        {item.userAnswer || 'Blank'}
                                                    </strong>
                                                </span>
                                                <span>
                                                    Correct: <strong className="text-[#F5D78E]">{item.correctAnswer}</strong>
                                                </span>
                                            </div>
                                            {item.explanation && <div className="text-[#A9B8D6]/85">{item.explanation}</div>}
                                        </div>
                                    ))}
                                </div>
                            )}

                            <div className="flex flex-wrap justify-center gap-2 pt-2 border-t border-[#D8B878]/20 shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setShowReview((v) => !v)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0D1F44] border border-[#D8B878]/35 text-[11px] font-bold hover:border-[#D8B878]"
                                >
                                    <Eye className="w-3.5 h-3.5 text-[#D8B878]" />
                                    {showReview ? 'Hide Review' : 'Review Answers'}
                                </button>
                                <button
                                    type="button"
                                    disabled={generatingNext}
                                    onClick={handleNextSameSetup}
                                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-gradient-to-b from-amber-400 to-orange-500 text-[#09152E] text-[11px] font-black hover:brightness-105 disabled:opacity-60"
                                >
                                    <RotateCcw className={`w-3.5 h-3.5 ${generatingNext ? 'animate-spin' : ''}`} />
                                    {generatingNext ? 'Generating…' : 'Next Drill'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => (onRequestFreshQuestions ? onRequestFreshQuestions() : onNavigate?.('generator'))}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0D1F44] border border-[#D8B878]/35 text-[11px] font-bold hover:border-[#D8B878]"
                                >
                                    <Flame className="w-3.5 h-3.5 text-[#D8B878]" />
                                    Change Subject
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onNavigate?.('records')}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0D1F44] border border-[#D8B878]/35 text-[11px] font-bold hover:border-[#D8B878]"
                                >
                                    <Folder className="w-3.5 h-3.5 text-[#D8B878]" />
                                    Records
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}