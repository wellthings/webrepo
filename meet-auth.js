import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as fbSignOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';

const SCOPES = [
  'https://www.googleapis.com/auth/meetings.space.created'
];

let appPromise = null;
let authInstance = null;
let cachedAccessToken = null;
let currentUser = null;
let isSigningIn = false;
const listeners = new Set();

function notify() {
  const state = getState();
  listeners.forEach((fn) => {
    try { fn(state); } catch (e) {}
  });
}

async function ensureAuth() {
  if (authInstance) return authInstance;
  if (!appPromise) {
    appPromise = fetch('/firebase-applet-config.json', { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Google Meet configuration could not be loaded.');
        return res.json();
      })
      .then((cfg) => {
        const app = getApps().length ? getApp() : initializeApp(cfg);
        authInstance = getAuth(app);
        onAuthStateChanged(authInstance, (user) => {
          currentUser = user || null;
          if (!user) {
            cachedAccessToken = null;
          } else if (!cachedAccessToken && !isSigningIn) {
            cachedAccessToken = null;
          }
          notify();
        });
        return authInstance;
      });
  }
  return appPromise;
}

function getState() {
  return {
    connected: !!(currentUser && cachedAccessToken),
    hasUser: !!currentUser,
    email: (currentUser && currentUser.email) || '',
    displayName: (currentUser && currentUser.displayName) || ''
  };
}

async function signIn() {
  const auth = await ensureAuth();
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({ prompt: 'consent select_account' });

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential || !credential.accessToken) {
      throw new Error('Could not obtain Google Meet access permission. Please try again.');
    }
    currentUser = result.user;
    cachedAccessToken = credential.accessToken;
    notify();
    return getState();
  } finally {
    isSigningIn = false;
  }
}

async function signOut() {
  const auth = await ensureAuth();
  cachedAccessToken = null;
  currentUser = null;
  await fbSignOut(auth);
  notify();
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
  if (!cachedAccessToken) {
    await signIn();
  }
  if (!cachedAccessToken) {
    throw new Error('Please connect your Google account first to create a Google Meet KYC call.');
  }

  // Try OPEN access type first so applicant can join seamlessly without waiting in lobby,
  // and fall back to default {} if org policy restricts OPEN spaces.
  let res = await postCreateSpace(cachedAccessToken, { config: { accessType: 'OPEN' } });
  if (res.status === 400 || res.status === 403) {
    res = await postCreateSpace(cachedAccessToken, {});
  }

  if (res.status === 401) {
    cachedAccessToken = null;
    notify();
    throw new Error('Google Meet session expired. Please click Sign in with Google again.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.meetingUri) {
    const msg = (data && data.error && data.error.message) || 'Could not create Google Meet space.';
    throw new Error(msg);
  }

  return {
    meet_url: data.meetingUri,
    meet_code: data.meetingCode || '',
    space_name: data.name || '',
    created_by: (currentUser && currentUser.email) || ''
  };
}

function subscribe(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  try { fn(getState()); } catch (e) {}
  return () => listeners.delete(fn);
}

ensureAuth().catch(() => {});

window.IGMeet = {
  SCOPES,
  init: ensureAuth,
  getState,
  signIn,
  signOut,
  createMeetSpace,
  subscribe
};
