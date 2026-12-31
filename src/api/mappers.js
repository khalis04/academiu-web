// API JSON -> the shapes the existing components already use (audit Section 6).
import { formatDate, formatDuration } from './format';

// The backend user object already matches the frontend shape.
export const mapUser = (user) => user;

export function mapSeason(season) {
    if (!season) return null;
    return {
        id: season.id,
        name: season.name,
        durationYears: season.durationYears,
        durationMonths: season.durationMonths,
        createdAt: season.createdAt,
        endedAt: season.endedAt,
        finalStars: season.finalStars,
        finalTier: season.finalTier,
    };
}

export function mapSubject(subject) {
    return { id: subject.id, name: subject.name, creditHours: subject.creditHours };
}

export function mapDrill(drill) {
    const mode = drill.mode || 'classic';
    const purpose = drill.purpose || (mode === 'boss_fight' ? 'boss' : 'practice');
    return {
        id: drill.id,
        date: formatDate(drill.date),
        dateISO: drill.date, // kept for sorting
        topic: drill.topic || '',
        subtopic: drill.subtopic || '',
        fileName: drill.fileName || '',
        format: drill.format === 'FILL_BLANK' ? 'Fill-in-the-Blank' : 'MCQ',
        mode,
        purpose,
        isBossFight: String(mode).toLowerCase() === 'boss_fight' || String(purpose).toLowerCase() === 'boss',
        correct: drill.correct ?? 0,
        total: drill.total ?? 0,
        score: drill.score ?? 0,
        starsEarned: drill.starsEarned ?? 0,
        starDelta: drill.starDelta ?? 0,
        streakEvent: drill.streakEvent ?? null,
        timeSpent: formatDuration(drill.timeSpentSeconds),
        note: drill.note || '',
    };
}

// Archived seasons carry subjects and drills under different names than the
// frontend uses (registeredSubjects / matchHistory).
export function mapArchivedSeason(season) {
    return {
        ...mapSeason(season),
        registeredSubjects: (season.subjects || []).map(mapSubject),
        matchHistory: (season.drills || []).map(mapDrill),
    };
}

// Submit result -> the result-screen shape QuestionGenerator already renders.
export function mapDrillResult(result, context = {}) {
    const mode = result.mode || context.mode || 'classic';
    return {
        id: result.drillId,
        date: formatDate(result.date),
        dateISO: result.date,
        topic: context.topic || '',
        subtopic: context.subtopic || '',
        fileName: context.fileName || '',
        format: context.format === 'FILL_BLANK' ? 'Fill-in-the-Blank' : 'MCQ',
        mode,
        purpose: mode === 'boss_fight' ? 'boss' : 'practice',
        isBossFight: String(mode).toLowerCase() === 'boss_fight',
        correct: result.correct ?? 0,
        total: result.total ?? 0,
        score: result.score ?? 0,
        starsEarned: result.starsEarned ?? 0,
        starDelta: result.starDelta ?? 0,
        streakEvent: result.streakEvent ?? null,
        timeSpent: formatDuration(result.timeSpentSeconds),
        note: '',
    };
}