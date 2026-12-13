/**
 * Servizio Notifiche PWA Locali & Rituali Guidati
 * Conforme allo standard Bolt Athletic v2 e ADR-01 (Offline-First)
 * Gestisce:
 * 1. Richiesta permessi Web Notifications API
 * 2. Preferenze rituali (Check-in mattutino 07:30, Review domenicale 19:30)
 * 3. Schedulazione deterministica e invio promemoria locali
 */

import { getLocalDateStr } from './dateUtils';

const PREFS_STORAGE_KEY = 'athena_notification_preferences_v1';
const LAST_MORNING_KEY = 'athena_last_morning_notification_date';
const LAST_SUNDAY_KEY = 'athena_last_sunday_notification_date';

export const DEFAULT_NOTIFICATION_PREFS = {
  morningCheckinEnabled: true,
  morningCheckinTime: '07:30',
  sundayReviewEnabled: true,
  sundayReviewTime: '19:30'
};

/**
 * Verifica se la Web Notifications API è supportata nel contesto corrente
 * @returns {boolean}
 */
export function isNotificationSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/**
 * Restituisce lo stato attuale del permesso notifiche
 * @returns {'granted' | 'denied' | 'default' | 'unsupported'}
 */
export function getNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

/**
 * Richiede il permesso per l'invio delle notifiche
 * @returns {Promise<'granted' | 'denied' | 'default' | 'unsupported'>}
 */
export async function requestNotificationPermission() {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const permission = await Notification.requestPermission();
    return permission;
  } catch (err) {
    console.warn('Errore richiesta permessi notifiche:', err);
    return Notification.permission;
  }
}

/**
 * Recupera le preferenze dell'atleta salvate in localStorage
 * @returns {typeof DEFAULT_NOTIFICATION_PREFS}
 */
export function getNotificationPreferences() {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_NOTIFICATION_PREFS;
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_PREFS;
    return { ...DEFAULT_NOTIFICATION_PREFS, ...JSON.parse(raw) };
  } catch (err) {
    console.warn('Errore lettura preferenze notifiche:', err);
    return DEFAULT_NOTIFICATION_PREFS;
  }
}

/**
 * Salva le preferenze per i rituali
 * @param {Partial<typeof DEFAULT_NOTIFICATION_PREFS>} updates 
 * @returns {typeof DEFAULT_NOTIFICATION_PREFS}
 */
export function saveNotificationPreferences(updates) {
  const current = getNotificationPreferences();
  const merged = { ...current, ...updates };
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(merged));
    }
  } catch (err) {
    console.error('Errore salvataggio preferenze notifiche:', err);
  }
  return merged;
}

/**
 * Invia una notifica locale all'atleta (tramite Service Worker se attivo o new Notification)
 * @param {string} title 
 * @param {NotificationOptions} [options={}] 
 * @returns {Promise<boolean>} True se inviata con successo
 */
export async function sendLocalNotification(title, options = {}) {
  if (getNotificationPermission() !== 'granted') return false;

  const defaultOptions = {
    icon: '/favicon.ico',
    badge: '/favicon.ico',
    tag: 'athena-coach-reminder',
    renotify: true,
    ...options
  };

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.ready.catch(() => null);
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(title, defaultOptions);
        return true;
      }
    }

    if (typeof Notification === 'function') {
      new Notification(title, defaultOptions);
      return true;
    }
  } catch (err) {
    console.warn('Errore invio notifica locale:', err);
  }
  return false;
}

/**
 * Invia una notifica di prova immediata per confermare che il dispositivo riceve gli avvisi
 * @returns {Promise<boolean>}
 */
export async function sendTestNotification() {
  return sendLocalNotification('Athena Coach — Notifica di Prova', {
    body: 'Le notifiche per i rituali del protocollo (check-in mattutino e review domenicale) sono attive!',
    tag: 'athena-test-notification'
  });
}

/**
 * Controlla se è il momento di inviare un promemoria per il check-in o per la review domenicale
 * Funzione pura e deterministica per la verifica temporale
 * 
 * @param {Date} [currentDate=new Date()] - Data e orario di riferimento
 * @param {object} [options] - Opzioni personalizzate o mock
 * @returns {Promise<{ triggered: 'morning_checkin' | 'sunday_review' | null, reason?: string }>}
 */
export async function checkScheduledRituals(currentDate = new Date(), options = {}) {
  if (getNotificationPermission() !== 'granted') {
    return { triggered: null, reason: 'permission_not_granted' };
  }

  const prefs = options.prefs || getNotificationPreferences();
  const dateStr = getLocalDateStr(currentDate);
  const hours = currentDate.getHours();
  const minutes = currentDate.getMinutes();
  const currentTimeStr = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;

  // 1. Controllo Rituale Mattutino (Check-in rapido Daily Log)
  if (prefs.morningCheckinEnabled && prefs.morningCheckinTime) {
    const lastMorningSent = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_MORNING_KEY) : null;
    
    // Attivo tra l'orario impostato e mezzogiorno (12:00) se non ancora inviato oggi
    if (lastMorningSent !== dateStr && currentTimeStr >= prefs.morningCheckinTime && hours < 12) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LAST_MORNING_KEY, dateStr);
      }
      await sendLocalNotification('Athena Coach — Check-in del Mattino', {
        body: 'Prenditi 30 secondi per registrare come ti senti oggi (sonno, gambe, energia e dolore).',
        tag: 'athena-morning-checkin'
      });
      return { triggered: 'morning_checkin' };
    }
  }

  // 2. Controllo Rituale Domenicale (Review microciclo e decisione settimanale)
  // Domenica: currentDate.getDay() === 0
  if (prefs.sundayReviewEnabled && prefs.sundayReviewTime && currentDate.getDay() === 0) {
    const lastSundaySent = typeof localStorage !== 'undefined' ? localStorage.getItem(LAST_SUNDAY_KEY) : null;

    if (lastSundaySent !== dateStr && currentTimeStr >= prefs.sundayReviewTime) {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LAST_SUNDAY_KEY, dateStr);
      }
      await sendLocalNotification('Athena Coach — Review Domenicale', {
        body: 'È il momento di consolidare il carico della settimana e validare il prossimo microciclo.',
        tag: 'athena-sunday-review'
      });
      return { triggered: 'sunday_review' };
    }
  }

  return { triggered: null };
}

let schedulerIntervalId = null;

/**
 * Inizializza il timer periodico in background per il controllo dei rituali quando l'app è aperta
 * @param {number} [intervalMs=60000] - Intervallo di controllo (default: ogni 60 secondi)
 * @returns {() => void} Funzione di cleanup
 */
export function initRitualScheduler(intervalMs = 60000) {
  if (typeof window === 'undefined') return () => {};
  if (schedulerIntervalId) return () => clearInterval(schedulerIntervalId);

  const check = () => {
    try {
      checkScheduledRituals(new Date());
    } catch (err) {
      console.warn('Errore checkScheduledRituals:', err);
    }
  };

  // Esegui subito e poi a intervalli regolari
  check();
  schedulerIntervalId = setInterval(check, intervalMs);

  const handleVisibility = () => {
    if (document.visibilityState === 'visible') {
      check();
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    if (schedulerIntervalId) {
      clearInterval(schedulerIntervalId);
      schedulerIntervalId = null;
    }
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
