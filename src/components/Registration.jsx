import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    Folder,
    AlertCircle,
    CheckCircle2,
    Swords,
    Plus,
    ChevronLeft,
    ChevronRight,
    Sparkles
} from 'lucide-react';
import { isBookMastered } from '../utils/cosmetics';

function AutoFitBookTitle({ text, mastered = false }) {
    const containerRef = useRef(null);
    const textRef = useRef(null);
    const [fontSize, setFontSize] = useState(14);

    useLayoutEffect(() => {
        const container = containerRef.current;
        const el = textRef.current;
        if (!container || !el) return;

        const fit = () => {
            let size = 14;
            const minSize = 9.5;
            el.style.fontSize = `${size}px`;
            el.style.lineHeight = '1.2';

            while (
                size > minSize &&
                (el.scrollHeight > container.clientHeight || el.scrollWidth > container.clientWidth)
            ) {
                size -= 0.5;
                el.style.fontSize = `${size}px`;
            }
            setFontSize(size);
        };

        fit();

        if (typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(fit);
            observer.observe(container);
            return () => observer.disconnect();
        }
        window.addEventListener('resize', fit);
        return () => window.removeEventListener('resize', fit);
    }, [text]);

    return (
        <div
            ref={containerRef}
            className="w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden px-0.5"
        >
            <span
                ref={textRef}
                style={{ fontSize: `${fontSize}px`, lineHeight: 1.2 }}
                className={`font-black text-center break-words hyphens-auto w-full ${mastered
                    ? 'text-[#FFF1C2] drop-shadow-[0_1px_6px_rgba(245,215,142,0.55)]'
                    : 'text-[#F5D78E]'
                    }`}
            >
                {text}
            </span>
        </div>
    );
}

export default function Registration({
    registeredSubjects = [],
    matchHistory = [],
    passTarget = 60,
    onAddSubject,
    onDeleteSubject,
    onSelectBookForGenerator,
    onNavigate = () => { }
}) {
    const [subjectName, setSubjectName] = useState('');
    const [error, setError] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Shelf carousel scroll state
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const inputRef = useRef(null);
    const shelfRef = useRef(null);

    const updateScrollButtons = () => {
        const el = shelfRef.current;
        if (!el) return;
        const maxScroll = el.scrollWidth - el.clientWidth;
        setCanScrollLeft(el.scrollLeft > 4);
        setCanScrollRight(maxScroll > 4 && el.scrollLeft < maxScroll - 4);
    };

    useEffect(() => {
        updateScrollButtons();
        window.addEventListener('resize', updateScrollButtons);
        return () => window.removeEventListener('resize', updateScrollButtons);
    }, [registeredSubjects.length]);

    const scrollShelf = (direction) => {
        const el = shelfRef.current;
        if (!el) return;
        const step = 300;
        el.scrollBy({
            left: direction === 'left' ? -step : step,
            behavior: 'smooth'
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSuccessMsg('');

        const trimmed = subjectName.trim();
        if (!trimmed) {
            setError('Please enter a subject folder name.');
            return;
        }

        const isDuplicate = registeredSubjects.some(
            (sub) => sub.name.trim().toLowerCase() === trimmed.toLowerCase()
        );
        if (isDuplicate) {
            setError(`"${trimmed}" already exists in this season.`);
            return;
        }

        setSubmitting(true);
        try {
            await onAddSubject(trimmed, null);
            setSubjectName('');
            setSuccessMsg(`Created folder "${trimmed}".`);
            setTimeout(() => setSuccessMsg(''), 2500);

            setTimeout(() => {
                if (shelfRef.current) {
                    shelfRef.current.scrollTo({
                        left: shelfRef.current.scrollWidth,
                        behavior: 'smooth'
                    });
                    updateScrollButtons();
                }
            }, 100);
        } catch (err) {
            setError(err?.detail || 'Could not create the folder. Please try again.');
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (sub, drillCount) => {
        const warning =
            drillCount > 0
                ? `Delete "${sub.name}" and its ${drillCount} saved drill(s)?`
                : `Delete subject folder "${sub.name}"?`;

        if (!window.confirm(warning)) return;
        setError('');
        try {
            await onDeleteSubject(sub.id);
        } catch (err) {
            setError(err?.detail || 'Could not delete the folder. Please try again.');
        }
    };

    const handleBookClick = (sub) => {
        if (onSelectBookForGenerator) {
            onSelectBookForGenerator(sub);
        } else {
            onNavigate('generator');
        }
    };

    return (
        <div className="game-fit text-[#FAF6EE] max-h-[calc(100vh-96px)] overflow-y-auto pr-1 pb-24 max-lg:max-h-none max-lg:overflow-visible max-lg:pb-4">
            <div className="max-w-6xl mx-auto">
                {/* Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 shrink-0">
                    <div>
                        <h1 className="text-2xl sm:text-3xl font-black text-[#FAF6EE] tracking-tight">
                            Subject Folders
                        </h1>
                        <p className="text-xs sm:text-sm text-[#A9B8D6] mt-0.5">
                            Create and manage subject folders for your active season
                        </p>
                    </div>

                    <div className="flex items-center gap-2.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => onNavigate('records')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0D1F44] hover:bg-[#142b5c] border border-[#D8B878]/35 text-[#FAF6EE] text-xs font-bold transition"
                        >
                            <span>Vault</span>
                        </button>
                        <button
                            type="button"
                            disabled={registeredSubjects.length === 0}
                            onClick={() => onNavigate('generator')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-b from-[#E5C98F] to-[#D8B878] hover:brightness-105 text-[#09152E] text-xs font-black shadow transition disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <Swords className="w-3.5 h-3.5" />
                            <span>Start Drill</span>
                        </button>
                    </div>
                </div>

                {/* Main 2-Column Layout */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    {/* LEFT COLUMN (4 cols): Create Folder Form + 2 Stat Cards */}
                    <div className="lg:col-span-4 flex flex-col gap-4">
                        <form
                            onSubmit={handleSubmit}
                            noValidate
                            className="rounded-2xl bg-[#10244D]/90 border border-[#D8B878]/35 p-5 shadow-xl flex flex-col gap-4 max-md:p-4"
                        >
                            <div className="flex items-start gap-3">
                                <div className="w-11 h-11 rounded-xl bg-[#09152E]/85 border border-[#D8B878]/30 flex items-center justify-center shrink-0">
                                    <Folder className="w-6 h-6 text-[#D8B878] fill-[#D8B878]" />
                                </div>
                                <div>
                                    <h2 className="text-base font-black text-[#FAF6EE] leading-tight">
                                        Create Subject Folder
                                    </h2>
                                    <p className="text-[11px] text-[#A9B8D6] mt-1 leading-snug">
                                        Organize study materials and ranked drills by subject
                                    </p>
                                </div>
                            </div>

                            {error && (
                                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-rose-200 text-xs font-bold flex items-center gap-2">
                                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {successMsg && (
                                <div className="p-3 rounded-xl bg-emerald-950/70 border border-emerald-500/40 text-emerald-200 text-xs font-bold flex items-center gap-2">
                                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                                    <span>{successMsg}</span>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-extrabold text-[#FAF6EE] mb-2">
                                    Subject Name <span className="text-rose-400">*</span>
                                </label>
                                <input
                                    ref={inputRef}
                                    type="text"
                                    value={subjectName}
                                    onChange={(e) => {
                                        setSubjectName(e.target.value);
                                        if (error) setError('');
                                    }}
                                    placeholder="e.g. Data Comm & Networking, Database Systems"
                                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B1938] border border-[#D8B878]/45 text-xs font-semibold text-[#FAF6EE] placeholder:text-[#7F92B8] focus:outline-none focus:border-[#D8B878]"
                                />
                            </div>

                            <button
                                type="submit"
                                disabled={!subjectName.trim() || submitting}
                                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#0D1F44] hover:bg-[#152d61] border border-dashed border-[#D8B878]/45 text-[#FAF6EE] text-xs font-extrabold transition disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                                <span>{submitting ? 'Adding…' : '+ Add Subject Folder'}</span>
                            </button>
                        </form>

                        {/* 2 Stat Cards */}
                        <div className="grid grid-cols-2 gap-4">
                            <div className="rounded-2xl bg-[#10244D]/90 border border-[#D8B878]/35 py-5 px-3 text-center shadow-lg">
                                <div className="text-3xl font-black font-mono text-[#D8B878] leading-none">
                                    {registeredSubjects.length}
                                </div>
                                <div className="text-[10px] font-bold uppercase tracking-wider text-[#A9B8D6] mt-2 leading-tight">
                                    Active Season
                                    <br />
                                    Folders
                                </div>
                            </div>

                            <div className="rounded-2xl bg-[#10244D]/90 border border-[#D8B878]/35 py-5 px-3 text-center shadow-lg">
                                <div className="text-3xl font-black font-mono text-[#D8B878] leading-none">
                                    {matchHistory.length}
                                </div>
                                <div className="text-[10px] font-bold uppercase tracking-wider text-[#A9B8D6] mt-2 leading-tight">
                                    Total Drills
                                    <br />
                                    Saved
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* RIGHT COLUMN (8 cols): Bookshelf Carousel Display */}
                    <div className="lg:col-span-8 rounded-2xl bg-[#10244D]/90 border border-[#D8B878]/35 p-5 sm:p-6 shadow-xl min-h-[360px] flex flex-col justify-between relative max-md:p-3 max-md:min-h-0">
                        <div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-black uppercase tracking-[0.16em] text-[#D8B878]">
                                        Your Subject Folders
                                    </span>
                                    <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#D8B878]/15 border border-[#D8B878]/40 text-[10px] font-bold text-[#F5D78E]">
                                        <Sparkles className="w-2.5 h-2.5" /> Mastery Glow: 10+ Drills & Avg 80%+
                                    </span>
                                </div>
                                <span className="text-xs font-mono font-black uppercase tracking-wider text-[#D8B878]">
                                    {registeredSubjects.length} Total
                                </span>
                            </div>

                            {/* Carousel Wrapper with Left/Right Circular Arrows */}
                            <div className="relative flex items-center">
                                <button
                                    type="button"
                                    onClick={() => scrollShelf('left')}
                                    disabled={!canScrollLeft}
                                    aria-label="Scroll folders left"
                                    className={`absolute -left-2.5 sm:-left-3 z-20 w-9 h-9 rounded-full bg-[#09152E] border border-[#D8B878]/45 shadow-lg flex items-center justify-center transition ${canScrollLeft
                                        ? 'text-[#FAF6EE] hover:border-[#D8B878] hover:bg-[#132959] opacity-100 cursor-pointer'
                                        : 'text-[#A9B8D6]/35 border-white/10 opacity-40 cursor-not-allowed'
                                        }`}
                                >
                                    <ChevronLeft className="w-4 h-4" />
                                </button>

                                <div
                                    ref={shelfRef}
                                    onScroll={updateScrollButtons}
                                    className="w-full overflow-x-auto scroll-smooth px-8 pt-2 pb-3 flex items-end gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                                >
                                    {registeredSubjects.map((sub) => {
                                        const folderDrills = matchHistory.filter(
                                            (m) => m.topic.trim().toLowerCase() === sub.name.trim().toLowerCase()
                                        );
                                        const drillCount = folderDrills.length;
                                        const avgScore =
                                            drillCount > 0
                                                ? Math.round(
                                                    folderDrills.reduce((sum, m) => sum + m.score, 0) / drillCount
                                                )
                                                : null;
                                        const mastered = isBookMastered(drillCount, avgScore);

                                        return (
                                            <div key={sub.id} className="flex flex-col items-center w-32 shrink-0">
                                                {/* Mastery Pill Header */}
                                                <div className="h-5 mb-1.5 flex items-center justify-center">
                                                    {mastered && (
                                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#3a2d14] via-[#5e471c] to-[#3a2d14] border border-[#F5D78E] text-[9px] font-black uppercase tracking-wider text-[#FFF1C2] shadow-[0_0_12px_rgba(245,215,142,0.45)]">
                                                            <Sparkles className="w-2.5 h-2.5 text-[#F5D78E]" />
                                                            Mastered
                                                        </span>
                                                    )}
                                                </div>

                                                {/* Book Wrapper (allows hanging ribbon without clipping) */}
                                                <div className="relative w-32 h-44">
                                                    {/* Hanging Bookmark Ribbon for Mastered Books */}
                                                    {mastered && (
                                                        <div
                                                            aria-hidden="true"
                                                            className="absolute -bottom-3.5 left-6 z-0 w-4 h-6 bg-gradient-to-b from-[#9E2A3B] to-[#C93B4E] border-x border-[#F5D78E] shadow-md"
                                                            style={{
                                                                clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 72%, 0 100%)',
                                                            }}
                                                        />
                                                    )}

                                                    {/* 3D Maroon Hardcover Book */}
                                                    <button
                                                        type="button"
                                                        onClick={() => handleBookClick(sub)}
                                                        title={
                                                            mastered
                                                                ? `${sub.name} — Mastered Subject! Click to select in Question Generator`
                                                                : `${sub.name} — Click to select in Question Generator`
                                                        }
                                                        className={`group relative z-10 w-full h-full rounded-l-md rounded-r-xl border-r-[5px] border-b-[4px] border-[#EFE6D5] hover:-translate-y-1 transition-all flex overflow-hidden text-center cursor-pointer ${mastered
                                                            ? 'bg-gradient-to-br from-[#9C3149] via-[#7A2036] to-[#571223] ring-2 ring-[#F5D78E] shadow-[0_0_24px_rgba(245,215,142,0.48)]'
                                                            : 'bg-gradient-to-br from-[#88283E] to-[#63192B] shadow-[0_10px_20px_rgba(3,9,24,0.55)]'
                                                            }`}
                                                    >
                                                        {/* Book Spine */}
                                                        <div
                                                            className={`w-3.5 h-full border-r shrink-0 ${mastered
                                                                ? 'bg-[#3D0B17] border-[#F5D78E]/50'
                                                                : 'bg-[#4A101E] border-black/30'
                                                                }`}
                                                        />

                                                        {/* Gold Inner Frame Cover */}
                                                        <div
                                                            className={`relative flex-1 min-w-0 m-2 rounded border px-1.5 py-2.5 flex flex-col items-center justify-between gap-1.5 ${mastered
                                                                ? 'border-[#FFF1C2] bg-gradient-to-b from-[#F5D78E]/15 via-transparent to-[#F5D78E]/10'
                                                                : 'border-[#D8B878]/55'
                                                                }`}
                                                        >
                                                            <AutoFitBookTitle text={sub.name} mastered={mastered} />

                                                            <span className="text-[11px] font-bold text-[#FAF6EE]/90 shrink-0">
                                                                {drillCount} {drillCount === 1 ? 'Drill' : 'Drills'}
                                                            </span>

                                                            <span
                                                                className={`px-2.5 py-0.5 rounded text-[10px] font-black shadow-sm shrink-0 ${mastered
                                                                    ? 'bg-gradient-to-r from-[#F5D78E] to-[#FFF1C2] text-[#3D0B17]'
                                                                    : avgScore === null
                                                                        ? 'bg-[#EFE6D5] text-[#4A101E]'
                                                                        : avgScore >= passTarget
                                                                            ? 'bg-[#EFE6D5] text-emerald-800'
                                                                            : 'bg-[#EFE6D5] text-[#88283E]'
                                                                    }`}
                                                            >
                                                                {avgScore !== null ? `Avg ${avgScore}%` : 'No Drills'}
                                                            </span>
                                                        </div>
                                                    </button>
                                                </div>

                                                {/* Delete Button Beneath Book */}
                                                <button
                                                    type="button"
                                                    onClick={() => handleDelete(sub, drillCount)}
                                                    title="Delete Subject Folder"
                                                    className="mt-4 px-4 py-1.5 rounded-lg bg-[#0B1938] hover:bg-rose-950/70 border border-[#D8B878]/25 hover:border-rose-400/50 text-[11px] font-bold text-[#FAF6EE] hover:text-rose-200 transition"
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        );
                                    })}

                                    {/* Dashed "+ Add book" Placeholder Slot */}
                                    <div className="flex flex-col items-center shrink-0">
                                        <div className="h-5 mb-1.5" />
                                        <button
                                            type="button"
                                            onClick={() => inputRef.current?.focus()}
                                            className="w-32 h-44 rounded-xl border border-dashed border-[#A9B8D6]/45 hover:border-[#D8B878] bg-[#0B1938]/40 hover:bg-[#0B1938]/70 flex flex-col items-center justify-center gap-1 text-[#FAF6EE] transition"
                                        >
                                            <Plus className="w-4 h-4 text-[#D8B878]" />
                                            <span className="text-xs font-extrabold">Add book</span>
                                        </button>
                                        <div className="mt-4 h-[30px]" />
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={() => scrollShelf('right')}
                                    disabled={!canScrollRight}
                                    aria-label="Scroll folders right"
                                    className={`absolute -right-2.5 sm:-right-3 z-20 w-9 h-9 rounded-full bg-[#09152E] border border-[#D8B878]/45 shadow-lg flex items-center justify-center transition ${canScrollRight
                                        ? 'text-[#FAF6EE] hover:border-[#D8B878] hover:bg-[#132959] opacity-100 cursor-pointer'
                                        : 'text-[#A9B8D6]/35 border-white/10 opacity-40 cursor-not-allowed'
                                        }`}
                                >
                                    <ChevronRight className="w-4 h-4" />
                                </button>
                            </div>
                        </div>

                        {/* Wooden Bookshelf Plank */}
                        <div className="mt-4 pt-1">
                            <div className="h-2.5 w-full rounded-full bg-gradient-to-r from-[#6E4720] via-[#855729] to-[#6E4720] shadow-[0_4px_10px_rgba(0,0,0,0.45)]" />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}