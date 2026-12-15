"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { ThemeId, ThemeMode } from "@/db/schema";

export const MODE_STORAGE_KEY = "pg_mode_override";

type ClientMode = "light" | "dark";

interface ThemeContextValue {
  themeId: ThemeId;
  mode: ClientMode;
  defaultMode: ClientMode;
  setThemeId: (id: ThemeId) => void;
  setMode: (mode: ClientMode, persistOverride?: boolean) => void;
  toggleMode: () => void;
  clearModeOverride: (fallbackMode: ClientMode) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function normalizeMode(mode: ThemeMode | ClientMode): ClientMode {
  return mode === "DARK" || mode === "dark" ? "dark" : "light";
}

export function ThemeProvider({
  initialThemeId,
  initialDefaultMode,
  children,
}: {
  initialThemeId: ThemeId;
  initialDefaultMode: ThemeMode;
  children: React.ReactNode;
}) {
  const normalizedDefault = normalizeMode(initialDefaultMode);
  const [themeId, setThemeIdState] = useState<ThemeId>(initialThemeId);
  const [mode, setModeState] = useState<ClientMode>(normalizedDefault);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(MODE_STORAGE_KEY);
      if (saved === "light" || saved === "dark") {
        setModeState(saved);
        document.documentElement.dataset.mode = saved;
      } else {
        setModeState(normalizedDefault);
        document.documentElement.dataset.mode = normalizedDefault;
      }
    } catch {
      // Ignore storage restrictions
    }
  }, [normalizedDefault]);

  useEffect(() => {
    document.documentElement.dataset.theme = themeId;
  }, [themeId]);

  useEffect(() => {
    document.documentElement.dataset.mode = mode;
  }, [mode]);

  const setThemeId = useCallback((id: ThemeId) => {
    setThemeIdState(id);
    document.documentElement.dataset.theme = id;
  }, []);

  const setMode = useCallback(
    (nextMode: ClientMode, persistOverride = true) => {
      setModeState(nextMode);
      document.documentElement.dataset.mode = nextMode;
      if (persistOverride) {
        try {
          window.localStorage.setItem(MODE_STORAGE_KEY, nextMode);
        } catch {
          // Ignore storage restrictions
        }
      }
    },
    []
  );

  const toggleMode = useCallback(() => {
    setMode(mode === "dark" ? "light" : "dark", true);
  }, [mode, setMode]);

  const clearModeOverride = useCallback((fallbackMode: ClientMode) => {
    setModeState(fallbackMode);
    document.documentElement.dataset.mode = fallbackMode;
    try {
      window.localStorage.removeItem(MODE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeId,
      mode,
      defaultMode: normalizedDefault,
      setThemeId,
      setMode,
      toggleMode,
      clearModeOverride,
    }),
    [
      themeId,
      mode,
      normalizedDefault,
      setThemeId,
      setMode,
      toggleMode,
      clearModeOverride,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within ThemeProvider");
  }
  return ctx;
}
