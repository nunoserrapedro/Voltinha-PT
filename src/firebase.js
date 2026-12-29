import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';

const resolvedFirebaseConfig = {
  ...firebaseConfig,
  authDomain:
    typeof window !== 'undefined' && window.location.hostname === 'voltinha.pt'
      ? 'voltinha.pt'
      : firebaseConfig.authDomain,
};

export const app = initializeApp(resolvedFirebaseConfig);
export const auth = getAuth(app);

let firestorePromise = null;
export function getFirestoreDb() {
  if (!firestorePromise) {
    firestorePromise = import('firebase/firestore').then(({ getFirestore }) =>
      getFirestore(app, firebaseConfig.firestoreDatabaseId)
    );
  }
  return firestorePromise;
}

const APP_CHECK_SITE_KEY = '6Lf-PlIuAAAAAIKyc1xXlB52Q5QDfHz7YzsvtKUp';
let appCheckPromise = null;

function ensureAppCheck() {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!appCheckPromise) {
    appCheckPromise = import('firebase/app-check')
      .then(({ initializeAppCheck, ReCaptchaEnterpriseProvider, getToken }) => {
        const instance = initializeAppCheck(app, {
          provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
          isTokenAutoRefreshEnabled: true,
        });
        return { instance, getToken };
      })
      .catch((err) => {
        console.warn('[AppCheck] init skipped:', err?.message || err);
        return null;
      });
  }
  return appCheckPromise;
}

// Warm App Check gently after initial paint so reCAPTCHA never blocks first render
if (typeof window !== 'undefined') {
  const scheduleWarm = () => {
    setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => ensureAppCheck(), { timeout: 4000 });
      } else {
        ensureAppCheck();
      }
    }, 2200);
  };
  if (document.readyState === 'complete') {
    scheduleWarm();
  } else {
    window.addEventListener('load', scheduleWarm, { once: true });
  }
}

async function getSafeAppCheckToken() {
  try {
    const res = await Promise.race([
      ensureAppCheck().then((ac) => (ac ? ac.getToken(ac.instance, false) : null)),
      new Promise((resolve) => setTimeout(() => resolve(null), 1800)),
    ]);
    return res?.token || '';
  } catch {
    return '';
  }
}

export const OperationType = {
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write',
};

export function handleFirestoreError(error, operationType, path) {
  const u = auth.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: u?.uid ?? null,
      email: u?.email ?? null,
      emailVerified: u?.emailVerified ?? null,
      isAnonymous: u?.isAnonymous ?? null,
      tenantId: u?.tenantId ?? null,
      providerInfo:
        u?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function getStandaloneBrowserUrl() {
  const url = new URL(window.location.href);
  if (url.hostname === '127.0.0.1') {
    url.hostname = 'localhost';
  }
  return url.toString();
}

export function isEmbeddedPreview() {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function signInWithGoogle() {
  // Normalize 127.0.0.1 to localhost before popup auth
  const standaloneUrl = new URL(window.location.href);
  if (standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutUser() {
  await signOut(auth);
}

export async function apiFetch(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (auth.currentUser) {
    const token = await auth.currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }

  // Silently attach Firebase App Check token on AI-backed endpoints
  if (
    typeof window !== 'undefined' &&
    typeof url === 'string' &&
    (url.includes('/api/lynx-avatar') ||
      url.includes('/check') ||
      url.includes('/api/appeals') ||
      url.includes('/api/bomb/'))
  ) {
    const acToken = await getSafeAppCheckToken();
    if (acToken) {
      headers['X-Firebase-AppCheck'] = acToken;
    }
  }

  const controller = new AbortController();
  const timeoutMs = Number(options.timeoutMs) || 12000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(url, { ...options, headers, signal: options.signal || controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Ligação lenta ou interrompida — tenta novamente!');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Erro HTTP ${res.status}`);
  }
  return data;
}
