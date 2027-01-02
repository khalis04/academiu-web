import React, { useState } from 'react';
import { Check, ChevronRight, BookOpen } from 'lucide-react';

export default function ArenaModeSelect({
    initialMode = 'classic',
    selectedSubject = null,
    classicBannerSrc = '/arena-classic-bg.jpg',
    dragonBannerSrc = '/bosses/volcanic-dragon.jpg',
    onConfirm
}) {
    const [selectedId, setSelectedId] = useState(initialMode);
    const [imgErrors, setImgErrors] = useState({});

    const modes = [
        {
            id: 'classic',
            badge: 'CLASSIC',
            badgeClass: 'bg-[#F5D78E] text-[#09152E]',
            title: 'Classic Match',
            cta: 'ENTER CLASSIC MATCH',
            banner: classicBannerSrc,
            bannerPos: 'object-center',
            bullets: [
                'AI questions from your notes, optional timer',
                'Score breakdown and explanations',
                'Earn stars and climb the ranks'
            ],
            stats: [
                { label: 'Pacing', value: 'Standard' },
                { label: 'Power-ups', value: 'Off' },
                { label: 'Rewards', value: 'Stars + Rank' }
            ]
        },
        {
            id: 'boss',
            badge: 'BOSS FIGHT',
            badgeClass: 'bg-[#D96B43] text-[#FAF6EE]',
            title: 'DRAGON RAID',
            cta: 'ENTER DRAGON RAID',
            banner: dragonBannerSrc,
            bannerPos: 'object-[50%_25%]',
            bullets: [
                'Turn every correct answer into boss damage',
                'Build a 3-combo for Critical Hits (+150 DMG)',
                'Use 50:50 (Q) and Shield (E) to protect 3 hearts'
            ],
            stats: [
                { label: 'Pacing', value: 'Live HP' },
                { label: 'Bonus', value: 'Combos' },
                { label: 'Rewards', value: 'Stars + Rank' }
            ]
        }
    ];

    const active = modes.find((m) => m.id === selectedId) || modes[0];

    return (
        <div className="game-fit w-full h-full min-h-0 overflow-hidden flex flex-col justify-center">
            <div className="w-full max-w-[1160px] mx-auto px-4 py-3 flex flex-col items-center gap-4 max-md:gap-3 max-md:px-2 max-md:py-1">
                {/* Centered Header */}
                <div className="text-center space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#D8B878]">
                        The Arena
                    </div>
                    <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black tracking-wide text-[#FAF6EE]">
                        CHOOSE YOUR BATTLE
                    </h1>
                    {selectedSubject?.name && (
                        <div className="pt-1 flex justify-center">
                            <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-[#0D1F44]/95 border border-[#D8B878]/55 text-[11px] font-bold text-[#F5D78E]">
                                <BookOpen className="w-3.5 h-3.5" />
                                Locked Subject: {selectedSubject.name}
                            </span>
                        </div>
                    )}
                </div>

                {/* Two Side-by-Side Cards */}
                <div className="w-full grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                    {modes.map((m) => {
                        const isSelected = m.id === selectedId;
                        const hasError = imgErrors[m.id];

                        return (
                            <button
                                key={m.id}
                                type="button"
                                onClick={() => setSelectedId(m.id)}
                                className={`group relative min-h-[290px] sm:min-h-[340px] w-full rounded-2xl overflow-hidden text-left flex flex-col justify-end p-5 transition-all duration-200 border-2 ${isSelected
                                    ? 'border-[#F5D78E] shadow-[0_0_28px_rgba(245,215,142,0.42)] opacity-100 scale-[1.01]'
                                    : 'border-white/15 opacity-60 hover:opacity-85 hover:border-[#D8B878]/50'
                                    }`}
                            >
                                {!hasError ? (
                                    <img
                                        src={m.banner}
                                        alt={m.title}
                                        onError={() => setImgErrors((prev) => ({ ...prev, [m.id]: true }))}
                                        className={`absolute inset-0 w-full h-full object-cover ${m.bannerPos} transition-transform duration-300 group-hover:scale-105`}
                                    />
                                ) : (
                                    <div className="absolute inset-0 bg-gradient-to-b from-[#132954] via-[#0B1733] to-[#060C1A]" />
                                )}

                                <div className="absolute inset-0 bg-gradient-to-t from-[#060C1A] via-[#060C1A]/65 to-[#060C1A]/20" />

                                <div
                                    className={`absolute top-4 right-4 z-10 w-7 h-7 rounded-md border-2 flex items-center justify-center transition ${isSelected
                                        ? 'bg-[#F5D78E] border-[#F5D78E] text-[#09152E]'
                                        : 'bg-[#060C1A]/55 border-white/35 text-transparent'
                                        }`}
                                >
                                    <Check className="w-4 h-4 stroke-[3]" />
                                </div>

                                <div className="relative z-10 flex flex-col gap-3">
                                    <div>
                                        <span
                                            className={`inline-block text-[10px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-sm mb-2 ${m.badgeClass}`}
                                        >
                                            {m.badge}
                                        </span>
                                        <h2 className="text-2xl sm:text-3xl font-serif font-black tracking-wide text-[#FAF6EE] leading-none">
                                            {m.title}
                                        </h2>
                                    </div>

                                    <ul className="space-y-1 text-xs sm:text-[13px] text-[#DCE6F8] leading-snug">
                                        {m.bullets.map((line, i) => (
                                            <li key={i} className="flex items-start gap-2">
                                                <span className="mt-1.5 w-1 h-1 rounded-full bg-[#F5D78E] shrink-0" />
                                                <span>{line}</span>
                                            </li>
                                        ))}
                                    </ul>

                                    <div className="grid grid-cols-3 gap-2 pt-1">
                                        {m.stats.map((st) => (
                                            <div
                                                key={st.label}
                                                className="rounded-lg bg-[#09152E]/82 backdrop-blur-sm border border-white/15 px-2.5 py-2 text-center"
                                            >
                                                <div className="text-[10px] font-medium text-[#9BB0D4] leading-tight">
                                                    {st.label}
                                                </div>
                                                <div className="text-[11px] font-black text-[#FAF6EE] leading-tight mt-0.5">
                                                    {st.value}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </button>
                        );
                    })}
                </div>

                <button
                    type="button"
                    onClick={() => onConfirm?.(active.id)}
                    className="px-10 sm:px-14 py-3 rounded-xl bg-[#F5D78E] hover:bg-[#FBE2A4] text-[#09152E] text-xs sm:text-sm font-black uppercase tracking-wider shadow-[0_6px_24px_rgba(245,215,142,0.28)] transition inline-flex items-center justify-center gap-1.5"
                >
                    {active.cta}
                    <ChevronRight className="w-4 h-4 stroke-[3]" />
                </button>
            </div>
        </div>
    );
}