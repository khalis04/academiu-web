import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Sparkles, Swords, Target, Shield, CheckCircle2 } from 'lucide-react';
import './DailyQuests.css';

const KL_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kuala_Lumpur',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

const DISPLAY_DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kuala_Lumpur',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
});

function getKlDateKey(offsetDays = 0) {
    return KL_DATE_FORMATTER.format(new Date(Date.now() + offsetDays * 86400000));
}

function formatKlDisplayDate(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    if (!y || !m || !d) return dateKey;
    return DISPLAY_DATE_FORMATTER.format(new Date(Date.UTC(y, m - 1, d, 12, 0, 0)));
}

function isSameKlDay(isoOrDate, targetKey) {
    if (!isoOrDate) return false;
    const parsed = new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) return String(isoOrDate).startsWith(targetKey);
    return KL_DATE_FORMATTER.format(parsed) === targetKey;
}

function isDragonRaidSession(session) {
    if (!session || typeof session !== 'object') return false;
    if (session.isBossFight || session.isDragonRaid) return true;
    const label = [
        session.purpose,
        session.mode,
        session.arenaMode,
        session.sessionType,
        session.type,
        session.format,
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return label.includes('boss') || label.includes('raid') || label.includes('dragon');
}

function QuestArtwork({ src, alt, fallbackIcon: FallbackIcon, imgStyle }) {
    const [failed, setFailed] = useState(false);

    if (failed) {
        return (
            <div
                style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: '#0a1326',
                }}
            >
                <FallbackIcon className="w-8 h-8 text-[#e7c479] opacity-85" />
            </div>
        );
    }

    return (
        <img
            src={src}
            alt={alt}
            onError={() => setFailed(true)}
            draggable={false}
            style={imgStyle}
        />
    );
}

export default function DailyQuests({
    userId = 'default',
    matchHistory = [],
    winStreak = 0,
    passTarget = 60,
    onAwardStars,
    onClaimQuestRemote,
    onNavigate,
    isGuest = false,
}) {
    const todayKey = useMemo(() => getKlDateKey(0), []);
    const storageKey = `academiu_daily_claims_${userId}_${todayKey}`;

    const [claimedKeys, setClaimedKeys] = useState(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch {
            return [];
        }
    });
    const [claimingKey, setClaimingKey] = useState('');
    const [banner, setBanner] = useState(null);

    useEffect(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            const parsed = raw ? JSON.parse(raw) : [];
            setClaimedKeys(Array.isArray(parsed) ? parsed : []);
        } catch {
            setClaimedKeys([]);
        }
    }, [storageKey]);

    const persistClaims = (nextKeys) => {
        setClaimedKeys(nextKeys);
        try {
            localStorage.setItem(storageKey, JSON.stringify(nextKeys));
        } catch {
            // ignore storage quota errors
        }
    };

    const todaySessions = useMemo(
        () => (matchHistory || []).filter((item) => isSameKlDay(item?.date, todayKey)),
        [matchHistory, todayKey]
    );

    const streakDaysActive = useMemo(() => {
        let count = 0;
        for (let offset = 0; offset >= -4; offset -= 1) {
            const key = getKlDateKey(offset);
            const hasActivity = (matchHistory || []).some((item) => isSameKlDay(item?.date, key));
            if (hasActivity) count += 1;
            else if (offset === 0) continue;
            else break;
        }
        return Math.min(5, Math.max(count, todaySessions.length > 0 ? 1 : 0));
    }, [matchHistory, todaySessions.length]);

    const quests = useMemo(() => {
        const warmupCount = Math.min(1, todaySessions.length);
        const masteryCount = todaySessions.some((s) => Number(s?.score || 0) >= passTarget) ? 1 : 0;
        const raidCount = todaySessions.some(isDragonRaidSession) ? 1 : 0;

        return [
            {
                key: 'warmup_drill',
                rarity: 'COMMON',
                cardClass: 'dq-card--common',
                title: 'FIELD WARM-UP',
                description: 'Complete 1 Classic Match or Dragon Raid today.',
                current: warmupCount,
                target: 1,
                reward: 2,
                actionLabel: 'Enter Arena',
                actionTab: 'generator',
                artSrc: '/quests/common-mage.png',
                fallbackIcon: Swords,
            },
            {
                key: 'focus_mastery',
                rarity: 'RARE',
                cardClass: 'dq-card--rare',
                title: 'PRECISION STRIKE',
                description: `Score ${passTarget}% or higher on a completed drill.`,
                current: masteryCount,
                target: 1,
                reward: 3,
                actionLabel: 'Subject Folders',
                actionTab: 'registration',
                artSrc: '/quests/rare-target.png',
                fallbackIcon: Target,
            },
            {
                key: 'raid_push',
                rarity: 'EPIC',
                cardClass: 'dq-card--epic',
                title: 'DRAGON VANGUARD',
                description: 'Finish 1 Dragon Raid session.',
                current: raidCount,
                target: 1,
                reward: 5,
                actionLabel: 'Launch Raid',
                actionTab: 'generator',
                artSrc: '/quests/epic-dragon.png',
                fallbackIcon: Shield,
            },
        ];
    }, [todaySessions, passTarget]);

    const streakChestReady = streakDaysActive >= 5 || Number(winStreak || 0) >= 5;
    const streakChestClaimed = claimedKeys.includes('streak_chest_5d');

    const handleClaim = async (questKey, rewardStars, label) => {
        if (claimingKey || claimedKeys.includes(questKey)) return;
        setClaimingKey(questKey);
        setBanner(null);

        try {
            if (typeof onClaimQuestRemote === 'function' && !isGuest) {
                const res = await onClaimQuestRemote({ questKey, questDate: todayKey });
                const nextKeys = Array.from(new Set([...claimedKeys, questKey]));
                persistClaims(nextKeys);
                const awarded = res?.starsAwarded ?? rewardStars;
                setBanner({ type: 'ok', text: `Claimed +${awarded} ★ from ${label}!` });
            } else {
                const nextKeys = Array.from(new Set([...claimedKeys, questKey]));
                persistClaims(nextKeys);
                onAwardStars?.(rewardStars);
                setBanner({ type: 'ok', text: `Claimed +${rewardStars} ★ from ${label}!` });
            }
        } catch (err) {
            const msg = err?.message || err?.detail || 'Could not claim quest right now.';
            if (String(msg).toLowerCase().includes('already claimed')) {
                persistClaims(Array.from(new Set([...claimedKeys, questKey])));
            }
            setBanner({ type: 'error', text: msg });
        } finally {
            setClaimingKey('');
        }
    };

    const dayLabels = ['Today', 'Day 2', 'Day 3', 'Day 4', 'Day 5'];

    return (
        <section
            className="dq-scene"
            aria-label="Daily Quests"
            style={{ height: 'calc(100dvh - 8.5rem)', overflow: 'hidden' }}
        >
            <div className="dq-circle-bg" />

            <div className="dq-inner">
                <header className="dq-header">
                    <div>
                        <h1 className="dq-title">
                            <Sparkles className="dq-spark" />
                            DAILY QUESTS
                            <Sparkles className="dq-spark" />
                        </h1>
                        <p className="dq-subtitle">Complete quests before they reset.</p>
                    </div>
                    <span className="dq-date-pill">{formatKlDisplayDate(todayKey)}</span>
                </header>

                {banner && (
                    <div
                        role="status"
                        className={`dq-banner ${banner.type === 'error' ? 'dq-banner--error' : ''}`}
                    >
                        {banner.text}
                    </div>
                )}

                <div className="dq-rail-wrap">
                    <div className="dq-rail-line" />
                    {dayLabels.map((label, idx) => {
                        const dayNum = idx + 1;
                        const active = dayNum <= Math.max(1, streakDaysActive);
                        return (
                            <div key={dayNum} className="dq-day-node">
                                <div className={`dq-diamond ${active ? 'dq-diamond--active' : ''}`}>
                                    <span>{dayNum}</span>
                                </div>
                                <span className="dq-day-label">{label}</span>
                            </div>
                        );
                    })}

                    <button
                        type="button"
                        className="dq-chest-btn"
                        disabled={!streakChestReady || streakChestClaimed || claimingKey === 'streak_chest_5d'}
                        onClick={() => handleClaim('streak_chest_5d', 8, '5-Day Streak Chest')}
                    >
                        <QuestArtwork
                            src="/quests/chest-5d.png"
                            alt="5-Day Streak Chest"
                            fallbackIcon={Flame}
                            imgStyle={{
                                width: '32px',
                                height: '24px',
                                maxWidth: '32px',
                                maxHeight: '24px',
                                objectFit: 'contain',
                                display: 'block',
                                flexShrink: 0,
                            }}
                        />
                        <span className="dq-chest-label">
                            {streakChestClaimed ? 'Claimed' : 'Chest +8 ★'}
                        </span>
                    </button>
                </div>

                <div className="dq-grid">
                    {quests.map((quest) => {
                        const isClaimed = claimedKeys.includes(quest.key);
                        const isReady = quest.current >= quest.target;
                        const isBusy = claimingKey === quest.key;
                        const pct = Math.min(100, Math.round((quest.current / quest.target) * 100));

                        return (
                            <article key={quest.key} className={`dq-card ${quest.cardClass}`}>
                                <div className="dq-rarity">{quest.rarity}</div>

                                <div className="dq-art-frame">
                                    <QuestArtwork
                                        src={quest.artSrc}
                                        alt={quest.title}
                                        fallbackIcon={quest.fallbackIcon}
                                        imgStyle={{
                                            width: '100%',
                                            height: '100%',
                                            maxWidth: '100%',
                                            maxHeight: '100%',
                                            objectFit: 'contain',
                                            display: 'block',
                                        }}
                                    />
                                </div>

                                <h2 className="dq-card-title">{quest.title}</h2>
                                <p className="dq-card-desc">{quest.description}</p>

                                <div className="dq-progress-meta">
                                    <span>Progress</span>
                                    <span>
                                        {quest.current} / {quest.target}
                                    </span>
                                </div>
                                <div className="dq-progress-track">
                                    <div className="dq-progress-fill" style={{ width: `${pct}%` }} />
                                </div>

                                <div className="dq-reward">★ +{quest.reward}</div>

                                {isClaimed ? (
                                    <button type="button" className="dq-cta dq-cta--claimed" disabled>
                                        <span className="inline-flex items-center justify-center gap-1.5">
                                            <CheckCircle2 className="w-4 h-4" />
                                            Claimed
                                        </span>
                                    </button>
                                ) : isReady ? (
                                    <button
                                        type="button"
                                        className="dq-cta"
                                        disabled={isBusy}
                                        onClick={() => handleClaim(quest.key, quest.reward, quest.title)}
                                    >
                                        {isBusy ? 'Claiming...' : `Claim +${quest.reward} Stars`}
                                    </button>
                                ) : (
                                    <button
                                        type="button"
                                        className="dq-cta"
                                        onClick={() => onNavigate?.(quest.actionTab)}
                                    >
                                        {quest.actionLabel}
                                    </button>
                                )}
                            </article>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}