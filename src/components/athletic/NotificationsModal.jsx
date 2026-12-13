import React, { useState, useEffect } from 'react';
import {
  Bell,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  Sparkles,
  ShieldCheck,
  X,
  Volume2
} from 'lucide-react';
import {
  isNotificationSupported,
  getNotificationPermission,
  requestNotificationPermission,
  getNotificationPreferences,
  saveNotificationPreferences,
  sendTestNotification
} from '../../lib/notificationsService';

export default function NotificationsModal({ isOpen, onClose }) {
  const [permission, setPermission] = useState('default');
  const [prefs, setPrefs] = useState({
    morningCheckinEnabled: true,
    morningCheckinTime: '07:30',
    sundayReviewEnabled: true,
    sundayReviewTime: '19:30'
  });
  const [testSent, setTestSent] = useState(false);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setPermission(getNotificationPermission());
      setPrefs(getNotificationPreferences());
      setTestSent(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const supported = isNotificationSupported();

  const handleRequestPermission = async () => {
    setRequesting(true);
    try {
      const res = await requestNotificationPermission();
      setPermission(res);
    } finally {
      setRequesting(false);
    }
  };

  const handleToggleMorning = () => {
    const next = !prefs.morningCheckinEnabled;
    const updated = saveNotificationPreferences({ morningCheckinEnabled: next });
    setPrefs(updated);
  };

  const handleToggleSunday = () => {
    const next = !prefs.sundayReviewEnabled;
    const updated = saveNotificationPreferences({ sundayReviewEnabled: next });
    setPrefs(updated);
  };

  const handleSendTest = async () => {
    const ok = await sendTestNotification();
    if (ok) {
      setTestSent(true);
      setTimeout(() => setTestSent(false), 4000);
    } else {
      alert('Non è stato possibile inviare la notifica di prova. Verifica che i permessi siano concessi.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      <div 
        className="w-full max-w-[430px] rounded-[24px] overflow-hidden flex flex-col shadow-2xl border border-border"
        style={{ background: 'var(--bg-app)', color: 'var(--text-primary)' }}
      >
        {/* Header Modale */}
        <div 
          className="px-5 py-4 flex items-center justify-between border-b border-border"
          style={{ background: 'var(--bg-card)' }}
        >
          <div className="flex items-center gap-2.5">
            <div 
              className="w-8 h-8 rounded-xl flex items-center justify-center"
              style={{ background: 'var(--brand-primary-subtle)', color: 'var(--brand-primary)' }}
            >
              <Bell size={18} />
            </div>
            <div>
              <h2 className="font-condensed text-[19px] font-bold tracking-tight leading-tight">
                Notifiche &amp; Rituali PWA
              </h2>
              <p className="text-[10px] font-semibold" style={{ color: 'var(--text-tertiary)' }}>
                Promemoria locali per check-in e review
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center transition active:scale-95 cursor-pointer"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            aria-label="Chiudi"
          >
            <X size={16} />
          </button>
        </div>

        {/* Corpo Modale */}
        <div className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {/* Status Permesso */}
          <div 
            className="p-3.5 rounded-2xl flex items-center justify-between gap-3 border"
            style={{
              background: permission === 'granted' 
                ? 'rgba(16, 185, 129, 0.08)' 
                : permission === 'denied' 
                ? 'rgba(229, 9, 25, 0.08)' 
                : 'rgba(245, 158, 11, 0.08)',
              borderColor: permission === 'granted' 
                ? 'rgba(16, 185, 129, 0.25)' 
                : permission === 'denied' 
                ? 'rgba(229, 9, 25, 0.25)' 
                : 'rgba(245, 158, 11, 0.25)'
            }}
          >
            <div className="flex items-center gap-2.5">
              {permission === 'granted' ? (
                <CheckCircle2 size={18} className="text-emerald-500 shrink-0" />
              ) : permission === 'denied' ? (
                <XCircle size={18} className="text-rose-500 shrink-0" />
              ) : (
                <AlertTriangle size={18} className="text-amber-500 shrink-0" />
              )}
              <div>
                <p className="text-[12px] font-bold">
                  {permission === 'granted' 
                    ? 'Notifiche Abilitate' 
                    : permission === 'denied' 
                    ? 'Notifiche Bloccate dal Browser' 
                    : 'Permesso Non Ancora Concesso'}
                </p>
                <p className="text-[10px] font-medium" style={{ color: 'var(--text-tertiary)' }}>
                  {permission === 'granted'
                    ? 'Il dispositivo riceverà i promemoria locali dei rituali'
                    : permission === 'denied'
                    ? 'Abilita i permessi nelle impostazioni del tuo browser per ricevere gli avvisi'
                    : 'Tocca il bottone sotto per autorizzare gli avvisi discreti'}
                </p>
              </div>
            </div>

            {permission !== 'granted' && supported && (
              <button
                onClick={handleRequestPermission}
                disabled={requesting || permission === 'denied'}
                className="px-3 py-1.5 rounded-xl font-bold text-[11px] shrink-0 transition active:scale-95 cursor-pointer disabled:opacity-50"
                style={{
                  background: 'var(--brand-primary)',
                  color: 'var(--bg-app)'
                }}
              >
                {requesting ? 'Attesa...' : 'Abilita'}
              </button>
            )}
          </div>

          {/* Configurazione Rituali */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-bold tracking-wider uppercase" style={{ color: 'var(--text-tertiary)' }}>
              Rituali Guidati del Protocollo
            </p>

            {/* 1. Rituale Mattutino */}
            <div 
              className="p-3.5 rounded-2xl flex items-center justify-between border border-border"
              style={{ background: 'var(--bg-card)' }}
            >
              <div className="flex items-center gap-3">
                <div 
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#3B82F6' }}
                >
                  <Clock size={16} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-[13px] font-bold">Check-in Mattutino</p>
                    <span className="font-condensed text-[12px] font-bold px-1.5 py-0.5 rounded-md bg-white/5 text-secondary">
                      ore {prefs.morningCheckinTime}
                    </span>
                  </div>
                  <p className="text-[10px] font-medium mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                    Promemoria discreto per registrare sonno, gambe, energia e dolore (≤30s)
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleMorning}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer flex items-center p-0.5 shrink-0 ${
                  prefs.morningCheckinEnabled ? 'bg-emerald-500' : 'bg-neutral-700'
                }`}
                aria-label="Attiva/Disattiva Check-in Mattutino"
              >
                <div 
                  className={`w-5 h-5 rounded-full bg-white transition-transform shadow-md ${
                    prefs.morningCheckinEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`} 
                />
              </button>
            </div>

            {/* 2. Review Domenicale */}
            <div 
              className="p-3.5 rounded-2xl flex items-center justify-between border border-border"
              style={{ background: 'var(--bg-card)' }}
            >
              <div className="flex items-center gap-3">
                <div 
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: 'rgba(139, 92, 246, 0.12)', color: '#8B5CF6' }}
                >
                  <Sparkles size={16} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-[13px] font-bold">Review Domenicale</p>
                    <span className="font-condensed text-[12px] font-bold px-1.5 py-0.5 rounded-md bg-white/5 text-secondary">
                      Domenica ore {prefs.sundayReviewTime}
                    </span>
                  </div>
                  <p className="text-[10px] font-medium mt-0.5" style={{ color: 'var(--text-tertiary)' }}>
                    Promemoria per consolidare il volume settimanale e validare il prossimo blocco
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleToggleSunday}
                className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer flex items-center p-0.5 shrink-0 ${
                  prefs.sundayReviewEnabled ? 'bg-emerald-500' : 'bg-neutral-700'
                }`}
                aria-label="Attiva/Disattiva Review Domenicale"
              >
                <div 
                  className={`w-5 h-5 rounded-full bg-white transition-transform shadow-md ${
                    prefs.sundayReviewEnabled ? 'translate-x-5' : 'translate-x-0'
                  }`} 
                />
              </button>
            </div>
          </div>

          {/* Test Notifica */}
          {permission === 'granted' && (
            <div className="pt-1">
              <button
                onClick={handleSendTest}
                className="w-full min-h-[44px] rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition active:scale-[0.98] border border-border cursor-pointer"
                style={{ background: 'var(--bg-card)', color: 'var(--text-primary)' }}
              >
                <Volume2 size={15} style={{ color: 'var(--brand-primary)' }} />
                <span>Invia Notifica di Prova Subito</span>
              </button>
              {testSent && (
                <p className="text-[11px] font-semibold text-emerald-400 text-center mt-2 animate-fadeIn">
                  ✓ Notifica di prova inviata! Controlla il banner sul tuo schermo.
                </p>
              )}
            </div>
          )}

          {/* Privacy & Offline-First Note */}
          <div 
            className="p-3 rounded-xl flex items-start gap-2.5 text-[10px] leading-relaxed border border-border"
            style={{ background: 'var(--bg-elevated)', color: 'var(--text-tertiary)' }}
          >
            <ShieldCheck size={16} className="text-emerald-500 shrink-0 mt-0.5" />
            <p>
              <strong className="text-primary font-bold">100% Offline-First &amp; Privacy:</strong> Nessun dato o token di notifica viene inviato a server terzi. La schedulazione dei promemoria viene gestita interamente in locale sul tuo browser.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div 
          className="p-4 border-t border-border flex justify-end"
          style={{ background: 'var(--bg-card)' }}
        >
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl font-bold text-xs transition active:scale-95 cursor-pointer"
            style={{ background: 'var(--brand-primary)', color: 'var(--bg-app)' }}
          >
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}
