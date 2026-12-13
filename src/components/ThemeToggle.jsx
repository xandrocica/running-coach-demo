import React, { useState } from 'react';
import { useTheme, PALETTES } from '../context/ThemeContext';

export default function ThemeToggle({ showPalettePicker = false, size = 'md' }) {
  const { isDark, toggleDarkMode, palette, setPalette } = useTheme();
  const [showPalettes, setShowPalettes] = useState(false);

  return (
    <div className="relative inline-flex items-center gap-1.5">
      {/* Pulsante Toggle Dark / Light */}
      <button
        type="button"
        onClick={toggleDarkMode}
        className={`rounded-xl transition-all cursor-pointer flex items-center justify-center text-muted hover:text-main active:scale-95 ${
          size === 'sm'
            ? 'w-8 h-8 hover:bg-card-elevated'
            : 'p-2 min-h-[44px] min-w-[44px] hover:bg-card-elevated'
        }`}
        title={isDark ? 'Passa a Tema Chiaro' : 'Passa a Tema Scuro'}
        aria-label={isDark ? 'Attiva tema chiaro' : 'Attiva tema scuro'}
      >
        {isDark ? (
          // Icona Sole (giallo/ambra morbido)
          <svg className="w-5 h-5 text-amber-400 animate-fadeIn" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
            />
          </svg>
        ) : (
          // Icona Luna (blu/slate morbido)
          <svg className="w-5 h-5 text-muted animate-fadeIn" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"
            />
          </svg>
        )}
      </button>

      {/* Selettore rapido della palette (opzionale) */}
      {showPalettePicker && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowPalettes(!showPalettes)}
            className="w-7 h-7 rounded-full border-2 border-border shadow-xs cursor-pointer transition-transform active:scale-95 flex items-center justify-center"
            style={{ backgroundColor: PALETTES[palette]?.previewColor || '#DC2626' }}
            title={`Palette: ${PALETTES[palette]?.name}`}
            aria-label="Cambia palette cromatica"
          />

          {showPalettes && (
            <div className="absolute right-0 bottom-full mb-2 p-2 card-inner border border-border rounded-2xl shadow-xl flex items-center gap-2 z-50 animate-fadeIn">
              {Object.values(PALETTES).map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    setPalette(p.id);
                    setShowPalettes(false);
                  }}
                  className={`w-6 h-6 rounded-full transition-all cursor-pointer ${
                    palette === p.id
                      ? 'ring-2 ring-offset-2 ring-primary scale-110'
                      : 'hover:scale-105 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: p.previewColor }}
                  title={p.name}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
