import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";

interface TechnicalViewContextValue {
  technicalView: boolean;
  setTechnicalView: (value: boolean) => void;
  toggleTechnicalView: () => void;
}

const STORAGE_KEY = "agrisense_technical_view";

const TechnicalViewContext = createContext<TechnicalViewContextValue | null>(
  null
);

function readViewParam(search: string): boolean | null {
  const view = new URLSearchParams(search).get("view");
  if (view === "technical") return true;
  if (view === "farmer") return false;
  return null;
}

function savePreference(value: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? "true" : "false");
  } catch {
    // Ignore storage failures in restricted contexts
  }
}

export function TechnicalViewProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [technicalView, setTechnicalViewState] = useState<boolean>(() => {
    const fromUrl = readViewParam(window.location.search);
    if (fromUrl !== null) {
      savePreference(fromUrl);
      return fromUrl;
    }
    try {
      return window.localStorage.getItem(STORAGE_KEY) === "true";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const fromUrl = readViewParam(location.search);
    if (fromUrl !== null) {
      setTechnicalViewState(fromUrl);
      savePreference(fromUrl);
    }
  }, [location.search]);

  const setTechnicalView = useCallback((value: boolean) => {
    setTechnicalViewState(value);
    savePreference(value);
  }, []);

  const toggleTechnicalView = useCallback(() => {
    setTechnicalViewState((prev) => {
      const next = !prev;
      savePreference(next);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ technicalView, setTechnicalView, toggleTechnicalView }),
    [technicalView, setTechnicalView, toggleTechnicalView]
  );

  return (
    <TechnicalViewContext.Provider value={value}>
      {children}
    </TechnicalViewContext.Provider>
  );
}

export function useTechnicalView(): TechnicalViewContextValue {
  const ctx = useContext(TechnicalViewContext);
  if (!ctx) {
    throw new Error(
      "useTechnicalView must be used within TechnicalViewProvider"
    );
  }
  return ctx;
}
