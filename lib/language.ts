"use client";

import { useSyncExternalStore } from "react";
import type { Language } from "@/lib/types";

const STORAGE_KEY = "iskra-language";
const LANGUAGES: Language[] = ["mk", "sq", "tr"];
const listeners = new Set<() => void>();

function readStoredLanguage(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return LANGUAGES.includes(stored as Language) ? (stored as Language) : "mk";
  } catch {
    return "mk";
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function getLanguage(): Language {
  return readStoredLanguage();
}

export function setLanguage(next: Language) {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {}
  for (const listener of listeners) listener();
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, readStoredLanguage, () => "mk" as Language);
}