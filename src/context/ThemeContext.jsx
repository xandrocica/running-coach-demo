import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';

const ThemeContext = createContext();

// oxlint-disable-next-line react/only-export-components
export const PALETTES = {
  crimson: {
    id: 'crimson',
    name: 'Nike Athletic Red',
    description: 'Rosso corsa energico e vibrante, ispirato all\'atletica d\'élite',
    primaryColor: '#F20D1A',
    previewColor: '#F20D1A'
  },
  cobalt: {
    id: 'cobalt',
    name: 'Electric Cobalt',
    description: 'Blu tecnologico, precisione scientifica e focus fisiologico',
    primaryColor: '#2563EB',
    previewColor: '#2563EB'
  },
  sunset: {
    id: 'sunset',
    name: 'Sunset Coral',
    description: 'Arancio corallo caldo e moderno, evoluzione dinamica dello stile corsa',
    primaryColor: '#F97316',
    previewColor: '#F97316'
  }
};

export function ThemeProvider({ children }) {
  // Modalità: 'light' | 'dark' | 'system'
  const [themeMode, setThemeModeState] = useState(() => {
    return localStorage.getItem('athena_theme_mode') || 'system';
  });

  // Palette: 'crimson' | 'cobalt' | 'sunset'
  const [palette, setPaletteState] = useState(() => {
    return localStorage.getItem('athena_theme_palette') || 'crimson';
  });

  const [systemIsDark, setSystemIsDark] = useState(() => {
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    return false;
  });

  // Listener per le preferenze di sistema del browser/OS
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e) => setSystemIsDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemIsDark);

  // Applica classe 'dark' e attributo data-palette al root HTML
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.setAttribute('data-palette', palette);
  }, [isDark, palette]);

  const setThemeMode = useCallback((mode) => {
    setThemeModeState(mode);
    localStorage.setItem('athena_theme_mode', mode);
  }, []);

  const toggleDarkMode = useCallback(() => {
    const newMode = isDark ? 'light' : 'dark';
    setThemeMode(newMode);
  }, [isDark, setThemeMode]);

  const setPalette = useCallback((newPalette) => {
    if (PALETTES[newPalette]) {
      setPaletteState(newPalette);
      localStorage.setItem('athena_theme_palette', newPalette);
    }
  }, []);

  const value = useMemo(
    () => ({
      themeMode,
      isDark,
      palette,
      palettes: PALETTES,
      setThemeMode,
      toggleDarkMode,
      setPalette,
    }),
    [themeMode, isDark, palette, setThemeMode, toggleDarkMode, setPalette]
  );

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
}

// oxlint-disable-next-line react/only-export-components
export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme deve essere utilizzato all\'interno di un ThemeProvider');
  }
  return context;
}
