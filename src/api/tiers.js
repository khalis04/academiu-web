// Tier display colours (Tailwind classes). Unknown tier names get the default style,
// or the next colour in the rotating palette.
const TIER_COLORS = {
    Warrior: { accent: 'text-amber-800', badgeBg: 'bg-amber-100 border-amber-300' },
    Elite: { accent: 'text-slate-700', badgeBg: 'bg-slate-100 border-slate-300' },
    Master: { accent: 'text-amber-700', badgeBg: 'bg-amber-50 border-amber-300' },
    Grandmaster: { accent: 'text-sky-700', badgeBg: 'bg-sky-50 border-sky-300' },
    Epic: { accent: 'text-emerald-700', badgeBg: 'bg-emerald-50 border-emerald-300' },
    Legend: { accent: 'text-orange-700', badgeBg: 'bg-orange-50 border-orange-300' },
    Mythic: { accent: 'text-purple-700', badgeBg: 'bg-purple-50 border-purple-300' },
};

const DEFAULT_COLORS = { accent: 'text-slate-700', badgeBg: 'bg-slate-100 border-slate-300' };
const PALETTE = Object.values(TIER_COLORS);

let fallbackIndex = 0;
const fallbackCache = new Map();

function fallbackFor(name) {
    if (!fallbackCache.has(name)) {
        fallbackCache.set(name, PALETTE[fallbackIndex % PALETTE.length]);
        fallbackIndex += 1;
    }
    return fallbackCache.get(name);
}

export function tierColors(name) {
    return TIER_COLORS[name] || fallbackFor(name) || DEFAULT_COLORS;
}

// Adds accent and badgeBg to config tiers (which only carry name and min).
export function decorateTiers(tiers) {
    return (tiers || []).map((tier) => ({ ...tier, ...tierColors(tier.name) }));
}
