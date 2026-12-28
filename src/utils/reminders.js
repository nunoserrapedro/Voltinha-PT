import { app, apiFetch } from '../firebase.js';

const PUSH_SUB_KEY = 'voltinha_push_subscribed_v1';

export function isPushSubscribedLocally() {
  try {
    return window.localStorage.getItem(PUSH_SUB_KEY) === '1';
  } catch {
    return false;
  }
}

export function isIosNonStandalone() {
  if (typeof window === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone = window.matchMedia?.('(display-mode: standalone)')?.matches || navigator.standalone === true;
  return isIos && !isStandalone;
}

/**
 * Generates and downloads a recurring daily RFC-5545 .ics calendar reminder
 * that works natively on iPhone (Apple Calendar), Android (Google Calendar), and Desktop.
 */
export function downloadDailyCalendarReminder({ hour = 20, minute = 0 } = {}) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, hour, minute, 0);
  const end = new Date(start.getTime() + 10 * 60 * 1000);

  const pad = (n) => String(n).padStart(2, '0');
  const fmtLocal = (d) =>
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
  const fmtUtc = (d) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;

  const uid = `voltinha-daily-${hour}${pad(minute)}@voltinha.pt`;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Voltinha//Lembrete Diario//PT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${fmtUtc(now)}`,
    `DTSTART;TZID=Europe/Lisbon:${fmtLocal(start)}`,
    `DTEND;TZID=Europe/Lisbon:${fmtLocal(end)}`,
    'RRULE:FREQ=DAILY',
    'SUMMARY:🧭 Voltinha de Hoje — Trivia por Portugal',
    'DESCRIPTION:7 perguntas sobre Portugal\\, 30 segundos cada! Joga agora e mantém a tua série: https://voltinha.pt',
    'URL:https://voltinha.pt',
    'BEGIN:VALARM',
    'TRIGGER:PT0M',
    'ACTION:DISPLAY',
    'DESCRIPTION:Hora da tua Voltinha diária por Portugal! 🇵🇹',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `voltinha-lembrete-${pad(hour)}h${pad(minute)}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Subscribes the user's browser/PWA to Firebase Cloud Messaging (FCM) daily reminders.
 */
export async function subscribeToDailyPush({ vapidKey = '', preferredHour = 20 } = {}) {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    throw new Error('Este navegador não suporta notificações push. Usa o Lembrete no Calendário!');
  }

  if (isIosNonStandalone()) {
    throw new Error(
      'No iPhone, toca em Partilhar → "Adicionar ao Ecrã Principal" e abre a Voltinha a partir do ícone para ativar notificações push (ou usa o Calendário em 1 toque!).'
    );
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permissão de notificações recusada. Podes ativar nas definições do navegador ou usar o Calendário.');
  }

  const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
  const supported = await isSupported().catch(() => false);
  if (!supported || !('serviceWorker' in navigator)) {
    throw new Error('Notificações em segundo plano não suportadas neste dispositivo. Usa o Lembrete no Calendário!');
  }

  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  await navigator.serviceWorker.ready;

  const cleanVapid = String(vapidKey || '').trim();
  if (!cleanVapid) {
    // Still show a friendly confirmation notification locally and inform admin to paste VAPID key if needed
    registration.showNotification('🧭 Voltinha · Notificações permitidas!', {
      body: 'Assim que o canal push estiver ligado na Curadoria, vais receber o lembrete diário.',
      icon: '/icon-192.png',
    });
    throw new Error(
      'Permissão concedida! Nota para admin: cola a Web Push VAPID key do Firebase em Mais → Curadoria → Lembretes para ativar o envio automático.'
    );
  }

  const messaging = getMessaging(app);
  const token = await getToken(messaging, {
    vapidKey: cleanVapid,
    serviceWorkerRegistration: registration,
  });

  if (!token) {
    throw new Error('Não foi possível obter o token de notificação. Tenta novamente.');
  }

  const { getPersistentGuestId } = await import('./guestStorage.js');
  await apiFetch('/api/reminders/subscribe', {
    method: 'POST',
    body: JSON.stringify({
      token,
      guestId: getPersistentGuestId(),
      preferredHour,
    }),
  });

  try {
    window.localStorage.setItem(PUSH_SUB_KEY, '1');
    window.localStorage.setItem('voltinha_push_synced_at_v1', String(Date.now()));
  } catch {
    // ignore storage errors
  }

  return { ok: true, token };
}

const PUSH_SYNCED_AT_KEY = 'voltinha_push_synced_at_v1';
const PUSH_SYNCED_UID_KEY = 'voltinha_push_synced_uid_v1';
const PUSH_RESYNC_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Silently completes or refreshes FCM subscription for browsers that already granted
 * Notification permission (e.g. early adopters who clicked "Ativar" before VAPID key
 * was configured, or guests who later signed in with Google). Never prompts the user.
 */
export async function syncExistingPushSubscription({ vapidKey = '', userUid = '' } = {}) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;
  if (isIosNonStandalone()) return false;

  const cleanVapid = String(vapidKey || '').trim();
  if (!cleanVapid || !('serviceWorker' in navigator)) return false;

  try {
    const alreadySub = isPushSubscribedLocally();
    const lastSyncedAt = Number(window.localStorage.getItem(PUSH_SYNCED_AT_KEY) || 0);
    const lastSyncedUid = window.localStorage.getItem(PUSH_SYNCED_UID_KEY) || '';
    const uidChanged = Boolean(userUid && userUid !== lastSyncedUid);
    if (alreadySub && !uidChanged && Date.now() - lastSyncedAt < PUSH_RESYNC_TTL_MS) {
      return false;
    }

    const { getMessaging, getToken, isSupported } = await import('firebase/messaging');
    const supported = await isSupported().catch(() => false);
    if (!supported) return false;

    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    await navigator.serviceWorker.ready;

    const messaging = getMessaging(app);
    const token = await getToken(messaging, {
      vapidKey: cleanVapid,
      serviceWorkerRegistration: registration,
    });
    if (!token) return false;

    const { getPersistentGuestId } = await import('./guestStorage.js');
    await apiFetch('/api/reminders/subscribe', {
      method: 'POST',
      body: JSON.stringify({
        token,
        guestId: getPersistentGuestId(),
        preferredHour: 20,
      }),
    });

    window.localStorage.setItem(PUSH_SUB_KEY, '1');
    window.localStorage.setItem(PUSH_SYNCED_AT_KEY, String(Date.now()));
    if (userUid) {
      window.localStorage.setItem(PUSH_SYNCED_UID_KEY, userUid);
    }
    return true;
  } catch {
    return false;
  }
}
