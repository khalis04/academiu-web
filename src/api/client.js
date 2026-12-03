// fetch wrapper: base URL, Bearer token, ApiError, multipart support.
import { getToken, handleUnauthorized } from './session';

const BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');

export class ApiError extends Error {
    constructor(status, detail) {
        super(detail || `Request failed (${status})`);
        this.status = status;
        this.detail = detail;
    }
}

async function request(path, { method = 'GET', body, json = true } = {}) {
    const headers = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    let payload;
    if (body !== undefined) {
        if (json) {
            headers['Content-Type'] = 'application/json';
            payload = JSON.stringify(body);
        } else {
            // multipart: leave the content type unset so the browser adds the boundary
            payload = body;
        }
    }

    let response;
    try {
        response = await fetch(`${BASE_URL}${path}`, { method, headers, body: payload });
    } catch {
        throw new ApiError(0, 'Cannot reach the server');
    }

    let data = null;
    if (response.status !== 204) {
        try {
            data = await response.json();
        } catch {
            data = null; // not JSON (HTML error page, wrong server, proxy)
        }
    }
    const detail = typeof data?.detail === 'string' ? data.detail : '';

    if (response.status === 401) {
        // A 401 during login means wrong credentials (no token yet); only clear an existing session.
        if (getToken()) handleUnauthorized();
        throw new ApiError(401, detail || 'Invalid email or password');
    }
    if (response.status === 403) throw new ApiError(403, detail || 'You do not have permission to do this.');
    if (response.status === 429) throw new ApiError(429, detail || 'Too many requests, try again in a minute');
    if (response.status === 503) throw new ApiError(503, detail || 'The service is unavailable, try again in a minute.');
    if (!response.ok) {
        throw new ApiError(response.status, detail || `Unexpected response from the server (status ${response.status})`);
    }

    if (response.status === 204) return null;
    if (data === null) {
        throw new ApiError(response.status, 'Unexpected response from the server: not JSON');
    }
    return data;
}

export const api = {
    get: (path) => request(path),
    post: (path, body, options) => request(path, { method: 'POST', body, ...options }),
    put: (path, body, options) => request(path, { method: 'PUT', body, ...options }),
    patch: (path, body, options) => request(path, { method: 'PATCH', body, ...options }),
    delete: (path) => request(path, { method: 'DELETE' }),
};
