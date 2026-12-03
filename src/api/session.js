// Token storage and the unauthorized handler.
// F-D3: the token lives in localStorage under academiu_token so a refresh keeps the session.
const TOKEN_KEY = 'academiu_token';

let onUnauthorized = null;

// App.jsx registers this in Phase 2 to return to the login page with a message.
export function setUnauthorizedHandler(handler) {
    onUnauthorized = handler;
}

export function getToken() {
    try {
        return localStorage.getItem(TOKEN_KEY);
    } catch {
        return null;
    }
}

export function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
    localStorage.removeItem(TOKEN_KEY);
}

export function handleUnauthorized() {
    clearToken();
    if (onUnauthorized) onUnauthorized();
}
