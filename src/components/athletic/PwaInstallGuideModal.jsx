import React, { useState } from 'react';
import { 
  X, 
  Share, 
  PlusSquare, 
  Smartphone, 
  MoreVertical, 
  Download, 
  Sparkles, 
  CheckCircle2, 
  Bell 
} from 'lucide-react';

export default function PwaInstallGuideModal({ isOpen, onClose }) {
  // Hook sempre chiamato prima di qualsiasi return condizionale (fix rules-of-hooks)
  const isIosDevice = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent);
  const [platform, setPlatform] = useState(isIosDevice ? 'ios' : 'android');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-fadeIn">
      <div 
        className="relative w-full max-w-[430px] max-h-[90vh] overflow-y-auto no-scrollbar rounded-3xl border shadow-2xl flex flex-col p-6 transition-colors"
        style={{ 
          background: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)'
        }}
      >
        {/* Pulsante Chiusura */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full border transition active:scale-95 cursor-pointer"
          style={{ 
            background: 'var(--bg-card)', 
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-secondary)'
          }}
          aria-label="Chiudi guida"
        >
          <X size={16} />
        </button>

        {/* Header */}
        <div className="text-center pt-2 pb-4">
          <div 
            className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center mb-2.5 shadow-md"
            style={{ background: 'linear-gradient(135deg, var(--brand-primary), #E50919)', color: '#ffffff' }}
          >
            <Smartphone size={24} />
          </div>
          <h2 className="text-xl font-black font-condensed tracking-tight" style={{ color: 'var(--text-main)' }}>
            INSTALLA ATHENA SU SMARTPHONE
          </h2>
          <p className="text-xs max-w-xs mx-auto mt-0.5" style={{ color: 'var(--text-secondary)' }}>
            Aggiungi l'icona alla schermata Home per un'esperienza nativa a tutto schermo e senza barre.
          </p>

          {/* Segmented Control iOS / Android */}
          <div 
            className="inline-flex rounded-xl p-1 border mt-4 text-xs font-bold w-full"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
          >
            <button
              type="button"
              onClick={() => setPlatform('ios')}
              className="flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5"
              style={{
                background: platform === 'ios' ? 'var(--bg-card-elevated)' : 'transparent',
                color: platform === 'ios' ? 'var(--brand-primary)' : 'var(--text-secondary)',
                boxShadow: platform === 'ios' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              <span>iPhone / iOS</span>
            </button>
            <button
              type="button"
              onClick={() => setPlatform('android')}
              className="flex-1 py-1.5 rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1.5"
              style={{
                background: platform === 'android' ? 'var(--bg-card-elevated)' : 'transparent',
                color: platform === 'android' ? 'var(--brand-primary)' : 'var(--text-secondary)',
                boxShadow: platform === 'android' ? '0 1px 3px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              <span>Android / Chrome</span>
            </button>
          </div>
        </div>

        {/* Guida iOS a 2 Step */}
        {platform === 'ios' && (
          <div className="space-y-3.5 animate-fadeIn">
            <div 
              className="p-3.5 rounded-2xl border flex items-start gap-3"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div 
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3B82F6' }}
              >
                <span className="font-condensed font-black text-sm">1</span>
              </div>
              <div className="flex-1 text-xs">
                <strong style={{ color: 'var(--text-main)' }}>Tocca il pulsante "Condividi"</strong>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  In Safari, tocca l'icona con il quadrato e la freccia verso l'alto (<Share size={12} className="inline text-blue-400" />) nella barra in basso.
                </p>
              </div>
            </div>

            <div 
              className="p-3.5 rounded-2xl border flex items-start gap-3"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div 
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10B981' }}
              >
                <span className="font-condensed font-black text-sm">2</span>
              </div>
              <div className="flex-1 text-xs">
                <strong style={{ color: 'var(--text-main)' }}>Seleziona "Aggiungi a schermata Home"</strong>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Scorri l'elenco delle opzioni e seleziona l'icona con il segno più (<PlusSquare size={12} className="inline text-emerald-400" />). Conferma toccando "Aggiungi" in alto a destra.
                </p>
              </div>
            </div>

            <div 
              className="p-3 rounded-xl border text-[11px] leading-relaxed flex items-start gap-2.5"
              style={{ 
                background: 'rgba(139, 92, 246, 0.08)', 
                borderColor: 'rgba(139, 92, 246, 0.25)',
                color: 'var(--text-main)'
              }}
            >
              <Bell size={16} className="text-purple-400 shrink-0 mt-0.5" />
              <div>
                <strong>Perché è fondamentale su iPhone:</strong>
                <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Su iOS, l'aggiunta alla schermata Home è l'unico modo per sbloccare le notifiche push del risveglio e far avviare l'app come app nativa a schermo intero.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Guida Android a 2 Step */}
        {platform === 'android' && (
          <div className="space-y-3.5 animate-fadeIn">
            <div 
              className="p-3.5 rounded-2xl border flex items-start gap-3"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div 
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#3B82F6' }}
              >
                <span className="font-condensed font-black text-sm">1</span>
              </div>
              <div className="flex-1 text-xs">
                <strong style={{ color: 'var(--text-main)' }}>Apri il menu di Chrome</strong>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Tocca l'icona con i tre puntini verticali (<MoreVertical size={12} className="inline text-blue-400" />) in alto a destra nel browser.
                </p>
              </div>
            </div>

            <div 
              className="p-3.5 rounded-2xl border flex items-start gap-3"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}
            >
              <div 
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10B981' }}
              >
                <span className="font-condensed font-black text-sm">2</span>
              </div>
              <div className="flex-1 text-xs">
                <strong style={{ color: 'var(--text-main)' }}>Seleziona "Installa app"</strong>
                <p className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                  Tocca "Installa app" o "Aggiungi a schermata Home" (<Download size={12} className="inline text-emerald-400" />). Troverai l'icona di Athena Coach tra le tue applicazioni.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Vantaggi */}
        <div className="mt-5 pt-4 border-t space-y-2 text-[11px]" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
            <span>Avvio istantaneo e funzionamento offline reale</span>
          </div>
          <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
            <span>Nessuna barra degli indirizzi o distrazione del browser</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full mt-4 py-2.5 rounded-xl text-xs font-bold text-white transition active:scale-95 cursor-pointer shadow-sm"
          style={{ background: 'var(--brand-primary)' }}
        >
          Ho capito, grazie
        </button>
      </div>
    </div>
  );
}
