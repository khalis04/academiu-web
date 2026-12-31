// One small function per backend endpoint (see backend/docs/api.md).
import { api } from './client';

// --- auth ---
export const register = (body) => api.post('/api/auth/register', body);
export const login = (body) => api.post('/api/auth/login', body);
export const guest = () => api.post('/api/auth/guest', {});
export const logout = () => api.post('/api/auth/logout');
export const googleSignIn = (idToken) => api.post('/api/auth/google', { idToken });
export const adminGoogleVerify = (pendingToken, idToken) =>
    api.post('/api/auth/admin/google-verify', { pendingToken, idToken });

// --- me ---
export const getMe = () => api.get('/api/me');
export const updateProfile = (body) => api.patch('/api/me', body);
export const changePassword = (body) => api.put('/api/me/password', body);
export const updatePreferences = (body) => api.put('/api/me/preferences', body);

// --- config ---
export const getPublicConfig = () => api.get('/api/config/public');
export const getConfig = () => api.get('/api/config');
export const updateConfig = (body) => api.put('/api/config', body);

// --- seasons ---
export const getCurrentSeason = () => api.get('/api/seasons/current');
export const createSeason = (body) => api.post('/api/seasons', body);
export const updateSeason = (id, body) => api.patch(`/api/seasons/${id}`, body);
export const getArchivedSeasons = () => api.get('/api/seasons/archived');
export const deleteSeason = (id) => api.delete(`/api/seasons/${id}`);

// --- subjects ---
export const getSubjects = () => api.get('/api/subjects');
export const createSubject = (body) => api.post('/api/subjects', body);
export const updateSubject = (id, body) => api.patch(`/api/subjects/${id}`, body);
export const deleteSubject = (id) => api.delete(`/api/subjects/${id}`);

// --- subtopics ---
export const detectSubtopics = (files, subject) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    if (subject) form.append('subject', subject);
    return api.post('/api/subtopics/detect', form, { json: false });
};

export const verifySubtopic = (files, subtopic) => {
    const form = new FormData();
    files.forEach((file) => form.append('files', file));
    form.append('subtopic', subtopic);
    return api.post('/api/subtopics/verify', form, { json: false });
};

// --- drills ---
export const createDrill = ({
    subjectId,
    subtopic,
    format,
    timerOn,
    mode = 'classic',
    files = [],
    redoDrillId = null,
    keptPreviousFiles = []
}) => {
    const form = new FormData();
    form.append('subjectId', subjectId);
    form.append('subtopic', subtopic);
    form.append('format', format);
    form.append('timerOn', String(timerOn));
    form.append('mode', mode);

    files.forEach((file) => form.append('files', file));

    if (redoDrillId) {
        form.append('redoDrillId', String(redoDrillId));
    }
    if (keptPreviousFiles.length > 0) {
        form.append('keptPreviousFiles', JSON.stringify(keptPreviousFiles));
    }

    return api.post('/api/drills', form, { json: false });
};

export const submitDrill = (id, body) => api.post(`/api/drills/${id}/submit`, body);
export const checkDrillAnswer = (id, body) => api.post(`/api/drills/${id}/answer`, body);
export const requestFiftyFifty = (id, body) => api.post(`/api/drills/${id}/fifty-fifty`, body);
export const getDrills = (params = {}) => {
    const query = new URLSearchParams();
    if (params.subjectId) query.set('subjectId', params.subjectId);
    if (params.seasonId) query.set('seasonId', params.seasonId);
    const qs = query.toString();
    return api.get(`/api/drills${qs ? `?${qs}` : ''}`);
};
export const getDrill = (id) => api.get(`/api/drills/${id}`);
export const deleteDrill = (id) => api.delete(`/api/drills/${id}`);

// --- quests (non-AI reward claims) ---
export const getDailyQuests = (date) =>
    api.get(`/api/quests/daily${date ? `?date=${encodeURIComponent(date)}` : ''}`);

export const claimDailyQuest = ({ questKey, questDate }) =>
    api.post(`/api/quests/daily/${encodeURIComponent(questKey)}/claim`, { questDate });

// --- weaknesses ---
export const getWeaknesses = (seasonId) =>
    api.get(`/api/weaknesses${seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : ''}`);
export const getWeaknessRecords = (params = {}) => {
    const query = new URLSearchParams();
    if (params.subject) query.set('subject', params.subject);
    if (params.type) query.set('type', params.type);
    const qs = query.toString();
    return api.get(`/api/weakness-records${qs ? `?${qs}` : ''}`);
};
export const createWeaknessRecord = (body) => api.post('/api/weakness-records', body);
export const updateWeaknessRecord = (id, body) => api.patch(`/api/weakness-records/${id}`, body);
export const deleteWeaknessRecord = (id) => api.delete(`/api/weakness-records/${id}`);

// --- reports ---
export const getPerformanceReport = () => api.get('/api/reports/performance');

// --- leaderboard ---
export const getLeaderboardSubjects = () => api.get('/api/leaderboard/subjects');
export const getGlobalLeaderboard = (limit = 20) =>
    api.get(`/api/leaderboard/global?limit=${limit}`);
export const getSubjectLeaderboard = (subjectName, limit = 20) =>
    api.get(`/api/leaderboard/subject/${encodeURIComponent(subjectName)}?limit=${limit}`);
export const getFriendsLeaderboard = () => api.get('/api/leaderboard/friends');

// --- friends ---
export const getFriends = () => api.get('/api/friends');
export const searchStudents = (query) =>
    api.get(`/api/friends/search?q=${encodeURIComponent(query)}`);
export const sendFriendRequest = (identifier) =>
    api.post('/api/friends/request', { identifier });
export const acceptFriendRequest = (friendshipId) =>
    api.post(`/api/friends/${friendshipId}/accept`, {});
export const removeFriendship = (friendshipId) =>
    api.delete(`/api/friends/${friendshipId}`);

// --- admin ---
export const getAdminUsers = (params = {}) => {
    const query = new URLSearchParams();
    if (params.search) query.set('search', params.search);
    if (params.role) query.set('role', params.role);
    if (params.status) query.set('status', params.status);
    const qs = query.toString();
    return api.get(`/api/admin/users${qs ? `?${qs}` : ''}`);
};
export const updateAdminUser = (id, body) => api.patch(`/api/admin/users/${id}`, body);
export const resetUserProgress = (id) => api.post(`/api/admin/users/${id}/reset-progress`);
export const deleteAccount = (id) => api.delete(`/api/admin/users/${id}`);
export const getTelemetry = () => api.get('/api/admin/telemetry');
export const getAuditLogs = (search) =>
    api.get(`/api/admin/audit-logs${search ? `?search=${encodeURIComponent(search)}` : ''}`);
export const exportAuditLogs = () => api.get('/api/admin/audit-logs/export');