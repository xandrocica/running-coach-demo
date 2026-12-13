import React, { useState, useMemo } from 'react';
import { 
  X, 
  HelpCircle, 
  BookOpen, 
  ChevronDown, 
  ChevronUp, 
  Search, 
  ShieldCheck, 
  Zap, 
  Activity, 
  Flame, 
  HeartPulse, 
  Calendar, 
  SlidersHorizontal,
  Compass,
  AlertTriangle
} from 'lucide-react';

/**
 * AthleteFAQModal - Guida & FAQ Complete di Athena Coach
 * Layout Bolt Athletic full-screen con ricerca live e progressive disclosure ad accordion
 */
export default function AthleteFAQModal({ onClose }) {
  const [searchQuery, setSearchQuery] = useState('');
  // Memorizza gli ID delle sezioni aperte (default: prima aperta)
  const [openSections, setOpenSections] = useState({ 'filosofia': true });

  const toggleSection = (id) => {
    setOpenSections(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const faqCategories = [
    {
      id: 'filosofia',
      title: '1. Filosofia & Protocollo Self-Coaching',
      badge: 'Principi Chiave',
      icon: Compass,
      color: 'var(--brand-primary)',
      items: [
        {
          q: 'A cosa serve Athena Coach e qual è la sua filosofia?',
          a: "Athena Coach è il tuo laboratorio di self-coaching basato sulla scienza dell'allenamento. La regola fondamentale è: 'L'app suggerisce con trasparenza, l'atleta decide'. Nessun algoritmo impone o modifica allenamenti a tua insaputa; Athena ti fornisce un semaforo quotidiano e motivazioni chiare, ma la decisione finale e la responsabilità sono sempre tue."
        },
        {
          q: 'Cos\'è la Triangolazione dei Dati?',
          a: 'Per evitare decisioni basate su un solo sensore, Athena incrocia sempre 3 fonti: 1) Risposta all\'allenamento precedente (S4: come hai reagito all\'ultimo carico), 2) Sensazioni soggettive al risveglio (S3: sonno, fatica muscolare ed energia), 3) Biomarcatori oggettivi (S1: HRV e S2: battiti a riposo).'
        },
        {
          q: 'Qual è la regola ferrea del Dolore Muscolo-Scheletrico (S5)?',
          a: 'Il segnale del dolore S5 ha sempre la priorità assoluta su qualsiasi altro dato: con dolore 0-2/10 si tratta di normale affaticamento (DOMS); con dolore da 3 a 4/10 scatta il divieto di svolgere uscite di qualità, ripetute o lunghi (ammessa solo corsa blanda o cyclette); con dolore pari o superiore a 5/10 si impone lo STOP totale precauzionale per prevenire infortuni.'
        }
      ]
    },
    {
      id: 'semaforo',
      title: '2. I 5 Segnali Giornalieri & Il Semaforo',
      badge: 'S1 - S5',
      icon: ShieldCheck,
      color: '#10B981',
      items: [
        {
          q: 'Cosa significano i colori del semaforo del giorno?',
          a: '🟢 VERDE: piena disponibilità fisica, puoi svolgere la seduta programmata (anche lavori di qualità). 🟡 GIALLO: affaticamento latente o biomarcatori sbilanciati, consigliata riduzione del 20-30% di volume o trasformazione in fondo lento rigenerante. 🔴 ROSSO: forte stress sistemico o sonno insufficiente, consigliato riposo totale o passeggiata al passo.'
        },
        {
          q: 'Cosa rappresentano i segnali da S1 a S5?',
          a: 'S1 (HRV): Variabilità cardiaca, indice dell\'equilibrio del sistema nervoso autonomo. S2 (RHR): Battiti a riposo, se salgono di oltre 5 bpm rispetto al tuo basale indicano mancato recupero o infezione. S3 (Sensazioni): Sonno ed energia soggettiva. S4 (Risposta carico): RPE dello sforzo rispetto a quello atteso. S5 (Dolore): Livello di dolore localizzato.'
        }
      ]
    },
    {
      id: 'metriche',
      title: '3. Come Leggere Dati e Metriche (CTL, ATL, TSB, RPE)',
      badge: 'Fisiologia',
      icon: Activity,
      color: '#3B82F6',
      items: [
        {
          q: 'Cosa indicano CTL, ATL e TSB nella schermata Dati?',
          a: 'CTL (Forma / Chronic Training Load): media ponderata del carico negli ultimi 42 giorni. Rappresenta la tua cilindrata aerobica solida. ATL (Fatica / Acute Training Load): media del carico negli ultimi 7 giorni, rappresenta la stanchezza recente. TSB (Freschezza / Bilancio): differenza tra CTL e ATL. Un TSB tra -10 e -20 indica che ti stai allenando efficacemente; un TSB positivo (+5 / +15) indica freschezza ideale per gareggiare; un TSB sotto -30 indica rischio sovrallenamento.'
        },
        {
          q: 'Cos\'è la scala RPE (1-10)?',
          a: 'RPE significa Rating of Perceived Exertion (Scala di Borg modificata). È il numero da 1 a 10 con cui quantifichi lo sforzo dell\'uscita: 1-3 molto facile, 4-5 fondo lento confortevole, 6-7 fondo medio e ritmo maratona, 8 soglia anaerobica sostenuta, 9-10 sforzo massimale all-out.'
        },
        {
          q: 'Cos\'è il Decoupling / Deriva Cardiaca (%)?',
          a: 'È il disaccoppiamento tra velocità e frequenza cardiaca tra la prima e la seconda metà di una corsa a ritmo costante. Se corri allo stesso passo ma i battiti salgono di molto nella seconda metà, c\'è deriva. Un valore sotto il 3.5% indica eccellente base aerobica; sopra il 5% indica fatica cumulativa o disidratazione.'
        }
      ]
    },
    {
      id: 'test',
      title: '4. Test 30\' e Sentinelle: Quando e Come Farli',
      badge: 'Protocollo Test',
      icon: Zap,
      color: '#F59E0B',
      items: [
        {
          q: 'Quando devo eseguire il Test 30\' All-Out?',
          a: 'Consigliato ogni 4-6 settimane oppure nella settimana di scarico di un blocco di allenamento. Non farlo mai il giorno successivo a un lungo o se hai dolore. Serve a ricalibrare il tuo Passo Soglia e la FC Soglia reale.'
        },
        {
          q: 'Come si esegue il Test 30\' sul campo?',
          a: '1) 15 minuti di riscaldamento molto blando. 2) 5 minuti di allunghi ed esercizi. 3) 30 minuti di corsa continua al ritmo più alto e costante possibile su percorso piatto. IMPORTANTE: premi il tasto LAP sul GPS al 10° minuto, per isolare gli ultimi 20 minuti su cui calcolare la FC di soglia! 4) 10 minuti di defaticamento.'
        },
        {
          q: 'Cosa sono le 3 Sentinelle (A, B, C)?',
          a: 'Sono normali sedute del tuo piano usate per misurare la tenuta: Sentinella A (Fondo lento) verifica se a parità di battiti corri più veloce; Sentinella B (Qualità) verifica la tenuta al ritmo veloce e la velocità di recupero; Sentinella C (Lungo) monitora la deriva cardiaca per accertare che la base regga la distanza.'
        }
      ]
    },
    {
      id: 'funzionalita',
      title: '5. Guida alle Funzionalità Quotidiane dell\'App',
      badge: 'Operatività',
      icon: Calendar,
      color: '#8B5CF6',
      items: [
        {
          q: 'Come si usa il Check-in Mattutino?',
          a: 'Al risveglio apri l\'app: in 20 secondi indichi qualità del sonno, livello di energia e inserisci l\'eventuale dolore (S5). L\'app incrocia i dati con HRV e FC a riposo e genera il semaforo per il tuo allenamento di oggi.'
        },
        {
          q: 'Come funziona il Diario Rapido Post-Corsa?',
          a: 'Subito dopo aver corso, registra lo sforzo percepito (RPE da 1 a 10) e se l\'uscita è stata più facile o più dura del previsto. Questo feedback alimenta il segnale S4 e permette ad Athena di capire come assimili il carico.'
        },
        {
          q: 'Come posso spostare o modificare un allenamento nel Piano?',
          a: 'Nella scheda Piano trovi i 7 giorni (LUN-DOM). Fai tap sulla seduta per aprire il pannello di gestione: puoi spostarla di +1 giorno, +2 giorni, assegnarle una nuova data o modificarne i chilometri e la descrizione con 1 solo tocco.'
        },
        {
          q: 'Come funziona la Review Domenicale con l\'AI?',
          a: 'Ogni domenica sera puoi richiedere l\'analisi settimanale: l\'assistente intelligente analizza i km percorsi, il rispetto del carico programmato, i semafori avuti e le sensazioni, dandoti un commento chiaro su cosa è successo e cosa fare la settimana successiva.'
        }
      ]
    }
  ];

  // Filtro di ricerca per domanda o risposta
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return faqCategories;
    const q = searchQuery.toLowerCase();
    return faqCategories.map(cat => ({
      ...cat,
      items: cat.items.filter(item => 
        item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
      )
    })).filter(cat => cat.items.length > 0);
  }, [searchQuery, faqCategories]);

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/80 backdrop-blur-md overflow-hidden animate-fadeIn">
      {/* Contenitore mobile-first fluido */}
      <div 
        className="relative flex flex-col w-full max-w-[430px] min-h-screen shadow-2xl overflow-hidden"
        style={{ background: 'var(--bg-app)', color: 'var(--text-main)' }}
      >
        {/* Header Sticky */}
        <header 
          className="flex items-center justify-between px-5 py-4 border-b sticky top-0 z-20 backdrop-blur-md"
          style={{ 
            background: 'var(--bg-app)', 
            borderColor: 'var(--border-subtle)' 
          }}
        >
          <div className="flex items-center gap-2.5">
            <div 
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white"
              style={{ background: 'var(--brand-primary)' }}
            >
              <BookOpen size={16} />
            </div>
            <div>
              <h2 className="font-condensed text-[19px] font-bold leading-tight">
                Guida &amp; Protocollo Athena
              </h2>
              <p className="text-[10px] font-medium text-muted">
                Tutto su semaforo, metriche, test e funzionalità
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center border transition active:scale-95 cursor-pointer"
            style={{ 
              borderColor: 'var(--border-subtle)', 
              background: 'var(--bg-card-elevated)',
              color: 'var(--text-muted)' 
            }}
            title="Chiudi guida"
          >
            <X size={16} />
          </button>
        </header>

        {/* Barra di Ricerca Veloce */}
        <div className="px-5 pt-3 pb-2">
          <div 
            className="flex items-center gap-2 px-3 py-2 rounded-xl border"
            style={{ 
              background: 'var(--bg-card)', 
              borderColor: 'var(--border-subtle)' 
            }}
          >
            <Search size={14} className="text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cerca argomento (es. TSB, dolore, semaforo, test...)"
              className="w-full text-xs bg-transparent border-none outline-none placeholder:text-muted/60"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="text-[11px] font-bold text-muted hover:text-main"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Area Scrollabile dei Capitoli */}
        <main className="flex-1 overflow-y-auto px-5 py-3 space-y-4 pb-20 no-scrollbar">
          {filteredCategories.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">
              Nessun argomento trovato per "{searchQuery}". Prova un termine diverso.
            </div>
          ) : (
            filteredCategories.map((category) => {
              const Icon = category.icon;
              const isOpen = Boolean(openSections[category.id] || searchQuery);

              return (
                <section 
                  key={category.id}
                  className="rounded-[20px] border overflow-hidden transition-all shadow-xs"
                  style={{ 
                    background: 'var(--bg-card)', 
                    borderColor: 'var(--border-subtle)' 
                  }}
                >
                  {/* Intestazione Capitolo Accordion */}
                  <button
                    onClick={() => toggleSection(category.id)}
                    className="w-full p-4 flex items-center justify-between text-left cursor-pointer active:opacity-90"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 pr-2">
                      <div 
                        className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                        style={{ 
                          background: `${category.color}15`, 
                          color: category.color 
                        }}
                      >
                        <Icon size={16} />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[9px] font-extrabold uppercase tracking-wider block" style={{ color: category.color }}>
                          {category.badge}
                        </span>
                        <h3 className="text-xs sm:text-sm font-bold truncate" style={{ color: 'var(--text-main)' }}>
                          {category.title}
                        </h3>
                      </div>
                    </div>

                    <div className="shrink-0 text-muted">
                      {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                    </div>
                  </button>

                  {/* Lista Domande e Risposte */}
                  {isOpen && (
                    <div 
                      className="px-4 pb-4 pt-1 space-y-3 border-t text-xs animate-fadeIn"
                      style={{ borderColor: 'var(--border-subtle)' }}
                    >
                      {category.items.map((item, idx) => (
                        <div 
                          key={idx}
                          className="p-3 rounded-xl border space-y-1.5"
                          style={{ 
                            background: 'var(--bg-card-elevated)', 
                            borderColor: 'var(--border-subtle)' 
                          }}
                        >
                          <h4 className="font-bold text-[12px] flex items-start gap-1.5" style={{ color: 'var(--text-main)' }}>
                            <span className="text-primary font-black shrink-0">Q:</span>
                            <span>{item.q}</span>
                          </h4>
                          <p className="text-[11px] leading-relaxed pl-4" style={{ color: 'var(--text-muted)' }}>
                            {item.a}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              );
            })
          )}

          {/* Banner di chiusura amichevole */}
          <div className="p-4 rounded-2xl text-center border" style={{ background: 'var(--bg-card)', borderColor: 'var(--border-subtle)' }}>
            <p className="text-[11px] font-semibold text-muted">
              Hai altri dubbi o vuoi analizzare un caso specifico?
            </p>
            <p className="mt-0.5 text-xs font-bold text-main">
              Usa la Review Domenicale per confrontarti con l'AI sui tuoi dati reali!
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
