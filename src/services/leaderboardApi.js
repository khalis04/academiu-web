const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// Keep true while testing UI; switch to false once your friend's FastAPI routes are ready
const USE_MOCK_DATA = false;

const MOCK_GLOBAL_DATA = {
    season_name: 'Season 1 • Active Arena',
    leaderboard: [
        { position: 1, user_id: 'u1', username: 'AimanHakim', rank_tier: 'Mythic', stars: 1520, current_streak: 14 },
        { position: 2, user_id: 'u2', username: 'NabilZulkifli', rank_tier: 'Legend', stars: 1390, current_streak: 9 },
        { position: 3, user_id: 'u3', username: 'IndahPermata', rank_tier: 'Legend', stars: 1310, current_streak: 7 },
        { position: 4, user_id: 'u4', username: 'HaniSofea', rank_tier: 'Grandmaster', stars: 1180, current_streak: 6 },
        { position: 5, user_id: 'u5', username: 'FarisDanial', rank_tier: 'Grandmaster', stars: 1095, current_streak: 4 },
        { position: 6, user_id: 'u6', username: 'AisyahNur', rank_tier: 'Master', stars: 980, current_streak: 5 },
        { position: 7, user_id: 'u7', username: 'SyafiqAzman', rank_tier: 'Master', stars: 910, current_streak: 3 },
        { position: 8, user_id: 'u8', username: 'AmirulRaziq', rank_tier: 'Epic', stars: 840, current_streak: 2 },
    ],
    current_user: {
        position: 24,
        user_id: 'me',
        username: 'KhalisFikri',
        rank_tier: 'Epic',
        stars: 640,
        current_streak: 5,
        stars_to_next: 25,
    },
};

const MOCK_SUBJECTS = [
    'Object-Oriented Programming',
    'Database Systems',
    'Artificial Intelligence',
    'Data Communication & Networking',
];

function getAuthHeaders() {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token');
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
}

export async function fetchAvailableSubjects() {
    if (USE_MOCK_DATA) return MOCK_SUBJECTS;

    const res = await fetch(`${API_BASE_URL}/api/leaderboard/subjects`, {
        headers: getAuthHeaders(),
    });
    if (!res.ok) throw new Error('Failed to load subjects');
    return res.json();
}

export async function fetchLeaderboard(mode = 'global', subjectName = '', limit = 20) {
    if (USE_MOCK_DATA) {
        await new Promise((r) => setTimeout(r, 250));
        if (mode === 'subject' && subjectName) {
            return {
                ...MOCK_GLOBAL_DATA,
                season_name: subjectName,
                leaderboard: MOCK_GLOBAL_DATA.leaderboard.map((player, idx) => ({
                    ...player,
                    stars: Math.max(120, player.stars - (idx + 1) * 95),
                })),
                current_user: {
                    ...MOCK_GLOBAL_DATA.current_user,
                    position: 11,
                    stars: 310,
                    stars_to_next: 15,
                },
            };
        }
        return MOCK_GLOBAL_DATA;
    }

    const endpoint =
        mode === 'subject'
            ? `${API_BASE_URL}/api/leaderboard/subject/${encodeURIComponent(subjectName)}?limit=${limit}`
            : `${API_BASE_URL}/api/leaderboard/global?limit=${limit}`;

    const res = await fetch(endpoint, { headers: getAuthHeaders() });
    if (!res.ok) throw new Error('Failed to fetch leaderboard data');
    return res.json();
}