import { describe, it, expect } from 'vitest';
import {
  parsePacerCSV,
  PacerSessionSchema,
  normalizePacerType,
  parseBooleanFlag,
  normalizeDateStr,
  VALID_PACER_TYPES,
  CSV_TEMPLATE_EXAMPLE
} from './pacerParser';
import {
  formatSecondsToTime,
  parseTimeToSeconds,
  MonthlyRunalyzeSchema,
  fetchRunalyzeMetrics
} from './runalyze';

describe('Pacer Parser & Zod Validation', () => {
  describe('Parsing CSV corretto (virgola e punto e virgola)', () => {
    it('esegue il parsing corretto di un CSV separato da virgola con intestazioni italiane', () => {
      const csv = `data,tipo,km,min,chiave,rpe,descrizione
2026-10-15,Corsa facile,10,50,0,3,Fondo lento rigenerante
2026-10-16,Intervals,12,65,si,8,Ripetute 5x1000m recupero 2'
2026-10-17,Riposo,0,0,false,1,Giorno di recupero
2026-10-18,Lungo,21.5,120,sì,6,Lungo domenicale`;

      const result = parsePacerCSV(csv);

      expect(result.totalCount).toBe(4);
      expect(result.validCount).toBe(4);
      expect(result.errors).toHaveLength(0);
      expect(result.valid).toHaveLength(4);

      expect(result.valid[0]).toEqual({
        date: '2026-10-15',
        type: 'facile',
        target_km: 10,
        target_min: 50,
        is_key_session: false,
        expected_rpe: 3,
        description: 'Fondo lento rigenerante'
      });

      expect(result.valid[1]).toEqual({
        date: '2026-10-16',
        type: 'ripetute',
        target_km: 12,
        target_min: 65,
        is_key_session: true,
        expected_rpe: 8,
        description: "Ripetute 5x1000m recupero 2'"
      });

      expect(result.valid[2].type).toBe('riposo');
      expect(result.valid[2].is_key_session).toBe(false);

      expect(result.valid[3].type).toBe('lungo');
      expect(result.valid[3].target_km).toBe(21.5);
      expect(result.valid[3].is_key_session).toBe(true);
    });

    it('esegue il parsing corretto di un CSV separato da punto e virgola con intestazioni inglesi e virgole decimali', () => {
      const csv = `Date;Type;Target_KM;Target_Min;Key;Expected_RPE;Description
2026-11-01;Recovery;8,5;45;no;2;Gambe leggere
2026-11-03;Threshold;14,2;70;1;7;Medio a ritmo maratona
2026-11-05;Test 30;6;30;true;9;"Test comparativo; percorso standard"`;

      const result = parsePacerCSV(csv);

      expect(result.totalCount).toBe(3);
      expect(result.validCount).toBe(3);
      expect(result.errors).toHaveLength(0);

      expect(result.valid[0].type).toBe('facile');
      expect(result.valid[0].target_km).toBe(8.5);
      expect(result.valid[0].is_key_session).toBe(false);

      expect(result.valid[1].type).toBe('soglia');
      expect(result.valid[1].target_km).toBe(14.2);
      expect(result.valid[1].is_key_session).toBe(true);

      expect(result.valid[2].type).toBe('test');
      expect(result.valid[2].target_km).toBe(6);
      expect(result.valid[2].is_key_session).toBe(true);
      expect(result.valid[2].description).toBe('Test comparativo; percorso standard');
    });

    it('esegue il parsing del template di esempio senza errori se disponibile', () => {
      if (CSV_TEMPLATE_EXAMPLE) {
        const result = parsePacerCSV(CSV_TEMPLATE_EXAMPLE);
        expect(result.validCount).toBeGreaterThan(0);
        expect(result.errors).toHaveLength(0);
      }
    });

    it('gestisce righe vuote e spazi bianchi senza errori', () => {
      const csv = `
data,tipo,km,min,chiave,rpe,descrizione

2026-10-20, Corsa facile , 10 , 55 , no , 4 , Test spazi

`;
      const result = parsePacerCSV(csv);
      expect(result.validCount).toBe(1);
      expect(result.valid[0].type).toBe('facile');
      expect(result.valid[0].target_km).toBe(10);
      expect(result.valid[0].target_min).toBe(55);
      expect(result.valid[0].description).toBe('Test spazi');
    });

    it('supporta date in formato italiano DD/MM/YYYY convertendole in YYYY-MM-DD', () => {
      const csv = `data,tipo,km
15/10/2026,facile,10
01-11-2026,lungo,20`;

      const result = parsePacerCSV(csv);
      expect(result.validCount).toBe(2);
      expect(result.valid[0].date).toBe('2026-10-15');
      expect(result.valid[1].date).toBe('2026-11-01');
    });

    it('normalizza date singole da formato italiano o YYYY-MM-DD', () => {
      expect(normalizeDateStr('15/10/2026')).toBe('2026-10-15');
      expect(normalizeDateStr('5-1-2026')).toBe('2026-01-05');
      expect(normalizeDateStr('2026-10-15')).toBe('2026-10-15');
      expect(normalizeDateStr('')).toBe('');
      expect(normalizeDateStr(null)).toBe('');
    });

    it('ritorna array vuoti se il CSV è vuoto o composto da soli spazi', () => {
      expect(parsePacerCSV('')).toEqual({ valid: [], errors: [], totalCount: 0, validCount: 0 });
      expect(parsePacerCSV('   \n  ')).toEqual({ valid: [], errors: [], totalCount: 0, validCount: 0 });
    });
  });

  describe('Mappatura semantica dei tipi sessione', () => {
    it('mappa correttamente i sinonimi comuni alle categorie di dominio', () => {
      expect(normalizePacerType('Corsa facile')).toBe('facile');
      expect(normalizePacerType('Fondo lento')).toBe('facile');
      expect(normalizePacerType('FL')).toBe('facile');
      expect(normalizePacerType('Recovery')).toBe('facile');
      expect(normalizePacerType('Corsa rigenerante')).toBe('facile');

      expect(normalizePacerType('Soglia')).toBe('soglia');
      expect(normalizePacerType('Threshold')).toBe('soglia');
      expect(normalizePacerType('Fondo Medio')).toBe('soglia');
      expect(normalizePacerType('FM')).toBe('soglia');

      expect(normalizePacerType('Lungo')).toBe('lungo');
      expect(normalizePacerType('Long Run')).toBe('lungo');
      expect(normalizePacerType('Lunghissimo')).toBe('lungo');

      expect(normalizePacerType('Riposo')).toBe('riposo');
      expect(normalizePacerType('Rest')).toBe('riposo');
      expect(normalizePacerType('Recupero passivo')).toBe('riposo');

      expect(normalizePacerType('Intervals')).toBe('ripetute');
      expect(normalizePacerType('Ripetute 400m')).toBe('ripetute');
      expect(normalizePacerType('Fartlek collinare')).toBe('ripetute');

      expect(normalizePacerType('Tempo run')).toBe('tempo');
      expect(normalizePacerType('Ritmo gara')).toBe('tempo');

      expect(normalizePacerType('Gara 10k')).toBe('gara');
      expect(normalizePacerType('Race')).toBe('gara');

      expect(normalizePacerType('Test 30')).toBe('test');
      expect(normalizePacerType('T1')).toBe('test');
      expect(normalizePacerType('T2')).toBe('test');

      expect(normalizePacerType('Palestra')).toBe('altro');
      expect(normalizePacerType('Cross training')).toBe('altro');
    });

    it('mantiene invariati i tipi enum validi', () => {
      VALID_PACER_TYPES.forEach((type) => {
        expect(normalizePacerType(type)).toBe(type);
      });
    });
  });

  describe('Riconoscimento flag chiave (is_key_session)', () => {
    it('riconosce tutte le varianti affermative come true', () => {
      expect(parseBooleanFlag('true')).toBe(true);
      expect(parseBooleanFlag('1')).toBe(true);
      expect(parseBooleanFlag('si')).toBe(true);
      expect(parseBooleanFlag('sì')).toBe(true);
      expect(parseBooleanFlag('yes')).toBe(true);
      expect(parseBooleanFlag('Y')).toBe(true);
      expect(parseBooleanFlag(true)).toBe(true);
    });

    it('riconosce valori negativi o nulli come false', () => {
      expect(parseBooleanFlag('false')).toBe(false);
      expect(parseBooleanFlag('0')).toBe(false);
      expect(parseBooleanFlag('no')).toBe(false);
      expect(parseBooleanFlag('')).toBe(false);
      expect(parseBooleanFlag(null)).toBe(false);
      expect(parseBooleanFlag(undefined)).toBe(false);
      expect(parseBooleanFlag(false)).toBe(false);
    });
  });

  describe('Rilevazione errori Zod', () => {
    it('rileva date invalide o malformate', () => {
      const csv = `data,tipo,km
2026-99-99,facile,10
data-non-valida,lungo,15`;

      const result = parsePacerCSV(csv);
      expect(result.validCount).toBe(0);
      expect(result.errors).toHaveLength(2);
      expect(result.errors[0].rowNumber).toBe(2);
      expect(result.errors[0].message.toLowerCase()).toContain('data');
      expect(result.errors[1].rowNumber).toBe(3);
    });

    it('rileva RPE fuori scala (min 1, max 10)', () => {
      const csv = `data,tipo,rpe
2026-10-15,facile,0
2026-10-16,soglia,11
2026-10-17,ripetute,8`;

      const result = parsePacerCSV(csv);
      expect(result.validCount).toBe(1);
      expect(result.valid[0].expected_rpe).toBe(8);

      expect(result.errors).toHaveLength(2);
      expect(result.errors[0].rowNumber).toBe(2);
      expect(result.errors[0].message).toContain('expected_rpe');
      expect(result.errors[1].rowNumber).toBe(3);
      expect(result.errors[1].message).toContain('expected_rpe');
    });

    it('rileva tipi sessione sconosciuti o non conformi allo schema', () => {
      const csv = `data,tipo
2026-10-15,sport_totalmente_inventato_xyz`;

      const result = parsePacerCSV(csv);
      expect(result.validCount).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('Tipo sessione non valido');
    });

    it('rileva target_km o target_min negativi', () => {
      const parsedKm = PacerSessionSchema.safeParse({
        date: '2026-10-15',
        type: 'facile',
        target_km: -5
      });
      expect(parsedKm.success).toBe(false);

      const parsedMin = PacerSessionSchema.safeParse({
        date: '2026-10-15',
        type: 'facile',
        target_min: -30
      });
      expect(parsedMin.success).toBe(false);
    });

    it('segnala errore se le intestazioni non contengono colonne riconoscibili', () => {
      const csv = `colonna_inutile,altra_colonna
valore1,valore2`;

      const result = parsePacerCSV(csv);
      expect(result.validCount).toBe(0);
      expect(result.errors).toHaveLength(1);
      expect(result.errors[0].message).toContain('Intestazioni CSV non riconosciute');
    });
  });
});

describe('Runalyze Helpers & Schemas', () => {
  describe('formatSecondsToTime', () => {
    it('converte 3225 secondi in "53:45"', () => {
      expect(formatSecondsToTime(3225)).toBe('53:45');
    });

    it('converte 6300 secondi in "01:45:00"', () => {
      expect(formatSecondsToTime(6300)).toBe('01:45:00');
    });

    it('converte 300 secondi in "05:00"', () => {
      expect(formatSecondsToTime(300)).toBe('05:00');
    });

    it('gestisce valori null, undefined o negativi con "00:00"', () => {
      expect(formatSecondsToTime(0)).toBe('00:00');
      expect(formatSecondsToTime(null)).toBe('00:00');
      expect(formatSecondsToTime(undefined)).toBe('00:00');
      expect(formatSecondsToTime(-100)).toBe('00:00');
    });
  });

  describe('parseTimeToSeconds', () => {
    it('converte "53:45" in 3225 secondi', () => {
      expect(parseTimeToSeconds('53:45')).toBe(3225);
    });

    it('converte "01:45:00" in 6300 secondi', () => {
      expect(parseTimeToSeconds('01:45:00')).toBe(6300);
    });

    it('converte "1:45:00" in 6300 secondi', () => {
      expect(parseTimeToSeconds('1:45:00')).toBe(6300);
    });

    it('è invertibile rispetto a formatSecondsToTime per tempi standard', () => {
      const seconds = 3225;
      const formatted = formatSecondsToTime(seconds);
      expect(parseTimeToSeconds(formatted)).toBe(seconds);

      const longRunSeconds = 6300;
      const longRunFormatted = formatSecondsToTime(longRunSeconds);
      expect(parseTimeToSeconds(longRunFormatted)).toBe(longRunSeconds);
    });

    it('ritorna 0 per input non validi o vuoti', () => {
      expect(parseTimeToSeconds('')).toBe(0);
      expect(parseTimeToSeconds(null)).toBe(0);
      expect(parseTimeToSeconds('non-un-tempo')).toBe(0);
    });
  });

  describe('MonthlyRunalyzeSchema', () => {
    it('valida con successo metriche con secondi interi', () => {
      const data = {
        month: '2026-10',
        effective_vo2max: 52.4,
        pred_10k_s: 2450,
        pred_half_s: 5400,
        note: 'Mese di carico positivo'
      };
      const parsed = MonthlyRunalyzeSchema.parse(data);
      expect(parsed.month).toBe('2026-10');
      expect(parsed.effective_vo2max).toBe(52.4);
      expect(parsed.pred_10k_s).toBe(2450);
      expect(parsed.pred_half_s).toBe(5400);
    });

    it('supporta stringhe di tempo "MM:SS" o "HH:MM:SS" convertendole automaticamente in secondi interi', () => {
      const data = {
        month: '2026-10',
        effective_vo2max: '52,4',
        pred_10k_s: '40:50', // 2450 secondi
        pred_half_s: '01:30:00' // 5400 secondi
      };
      const parsed = MonthlyRunalyzeSchema.parse(data);
      expect(parsed.effective_vo2max).toBe(52.4);
      expect(parsed.pred_10k_s).toBe(2450);
      expect(parsed.pred_half_s).toBe(5400);
    });

    it('rifiuta mesi con formato non YYYY-MM', () => {
      expect(() => {
        MonthlyRunalyzeSchema.parse({
          month: '2026-1',
          effective_vo2max: 50,
          pred_10k_s: 2500,
          pred_half_s: 5500
        });
      }).toThrow();

      expect(() => {
        MonthlyRunalyzeSchema.parse({
          month: 'ottobre-2026',
          effective_vo2max: 50,
          pred_10k_s: 2500,
          pred_half_s: 5500
        });
      }).toThrow();
    });

    it('rifiuta effective_vo2max negativo o zero', () => {
      expect(() => {
        MonthlyRunalyzeSchema.parse({
          month: '2026-10',
          effective_vo2max: -5,
          pred_10k_s: 2500,
          pred_half_s: 5500
        });
      }).toThrow();
    });
  });

  describe('fetchRunalyzeMetrics', () => {
    it('restituisce supported: false quando il feature flag VITE_RUNALYZE_AUTO_FETCH non è abilitato', async () => {
      const res = await fetchRunalyzeMetrics('token-qualsiasi');
      expect(res.supported).toBe(false);
      expect(res.message).toContain('Auto-fetch Runalyze non abilitato');
    });
  });
});
