export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:5000';
export const SOCKET_URL = import.meta.env.VITE_SOCKET_URL ?? API_URL;

export function authHeaders(json = false) {
    const token = localStorage.getItem('token');
    return {
        ...(json ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
}

async function request(method, path, body) {
    const url = path.startsWith('http') ? path : `${API_URL}${path}`;
    const hasBody = body !== undefined;
    const resp = await fetch(url, {
        method,
        headers: authHeaders(hasBody),
        credentials: 'include',
        ...(hasBody ? { body: JSON.stringify(body) } : {}),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
        const err = new Error(data.error || `Request failed (${resp.status})`);
        err.response = { status: resp.status, data };
        throw err;
    }
    return { data, status: resp.status };
}

export const api = {
    get: (path) => request('GET', path),
    post: (path, body) => request('POST', path, body),
    put: (path, body) => request('PUT', path, body),
    delete: (path) => request('DELETE', path),
};

export function userHandle(u) {
    if (!u?.username) return '';
    return u.discriminator ? `${u.username}#${u.discriminator}` : u.username;
}

export function profilePath(u) {
    const handle = userHandle(u);
    return handle ? `/profile/${encodeURIComponent(handle)}` : '/dashboard';
}
