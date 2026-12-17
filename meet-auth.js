// Pure Google Identity Services (GIS) + Google Meet REST API v2 helper (no Firebase SDK)
const MEET_SCOPE = 'https://www.googleapis.com/auth/meetings.space.created';
const GIS_SRC = 'https://accounts.google.com/gsi/client';

let cachedAccessToken = null;
let tokenExpiresAt = 0;
let clientIdPromise = null;
let gisLoadPromise = null;
let tokenClient = null;
let pendingResolve = null;
let pendingReject = null;
const listeners = new Set();

function getState() {
  const valid = !!(cachedAccessToken && Date.now() < tokenExpiresAt);
  return {
    connected: valid,
    hasUser: valid,
    email: valid ? 'Google Account Connected' : ''
  };
}

function notify() {
  const st = getState();
  listeners.forEach((fn) => {
    try { fn(st); } catch (e) {}
  });
}

async function resolveClientId() {
  if (window.SITE && window.SITE.googleClientId) {
    return window.SITE.googleClientId;
  }
  if (!clientIdPromise) {
    clientIdPromise = fetch('/firebase-applet-config.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : {}))
      .then((cfg) => (cfg && cfg.oAuthClientId) || '')
      .catch(() => '');
  }
  return clientIdPromise;
}

function loadGisScript() {
  if (window.google && window.google.accounts && window.google.accounts.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-ig-gis="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In script.')));
      return;
    }
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.defer = true;
    s.setAttribute('data-ig-gis', '1');
    s.onload = () => resolve();
    s.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not load Google Identity Services. Check your internet connection.'));
    };
    document.head.appendChild(s);
  });
  return gisLoadPromise;
}

async function ensureTokenClient() {
  const clientId = await resolveClientId();
  if (!clientId) {
    throw new Error('Google Client ID is not configured.');
  }
  await loadGisScript();
  if (!tokenClient) {
    tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: MEET_SCOPE,
      callback: (resp) => {
        const res = pendingResolve;
        const rej = pendingReject;
        pendingResolve = null;
        pendingReject = null;
        if (!resp || resp.error || !resp.access_token) {
          const msg = (resp && (resp.error_description || resp.error)) || 'Google authorization was cancelled.';
          if (rej) rej(new Error(msg));
          return;
        }
        cachedAccessToken = resp.access_token;
        const ttlSec = Number(resp.expires_in) || 3500;
        tokenExpiresAt = Date.now() + Math.max(60, ttlSec - 60) * 1000;
        notify();
        if (res) res(getState());
      },
      error_callback: (err) => {
        const rej = pendingReject;
        pendingResolve = null;
        pendingReject = null;
        const detail = (err && (err.message || err.type)) || 'Google popup could not open for this domain.';
        if (rej) rej(new Error(detail));
      }
    });
  }
  return tokenClient;
}

async function signIn() {
  const client = await ensureTokenClient();
  return new Promise((resolve, reject) => {
    pendingResolve = resolve;
    pendingReject = reject;
    try {
      client.requestAccessToken({ prompt: cachedAccessToken ? '' : 'consent' });
    } catch (e) {
      pendingResolve = null;
      pendingReject = null;
      reject(e);
    }
  });
}

async function signOut() {
  const tok = cachedAccessToken;
  cachedAccessToken = null;
  tokenExpiresAt = 0;
  notify();
  if (tok && window.google && window.google.accounts && window.google.accounts.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(tok, () => {});
    } catch (e) {}
  }
}

async function postCreateSpace(token, body) {
  return fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });
}

async function createMeetSpace() {
  if (!cachedAccessToken || Date.now() >= tokenExpiresAt) {
    await signIn();
  }
  if (!cachedAccessToken) {
    throw new Error('Please connect Google Meet first, or use Instant Meet Link.');
  }

  let res = await postCreateSpace(cachedAccessToken, { config: { accessType: 'OPEN' } });
  if (res.status === 400 || res.status === 403) {
    res = await postCreateSpace(cachedAccessToken, {});
  }

  if (res.status === 401) {
    cachedAccessToken = null;
    tokenExpiresAt = 0;
    notify();
    throw new Error('Google Meet permission expired. Please click Sign in with Google again.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.meetingUri) {
    const msg = (data && data.error && data.error.message) || 'Could not create Google Meet room.';
    throw new Error(msg);
  }

  return {
    meet_url: data.meetingUri,
    meet_code: data.meetingCode || '',
    space_name: data.name || '',
    created_by: 'Google Meet API'
  };
}

function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  try { fn(getState()); } catch (e) {}
  return () => listeners.delete(fn);
}

window.IGMeet = {
  SCOPES: [MEET_SCOPE],
  init: ensureTokenClient,
  getState,
  signIn,
  signOut,
  createMeetSpace,
  subscribe
};
