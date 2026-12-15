import { useEffect, useState } from "react";

export function useLocalStorage<T>(
  key: string, defaultValue: T,
  sanitize?: (value: unknown) => T,
) {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key);
      if (stored === null) return defaultValue;
      const parsed: unknown = JSON.parse(stored);
      return sanitize ? sanitize(parsed) : (parsed as T);
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Ignore storage failures (quota, privacy mode) and keep in-memory state.
    }
  }, [key, value]);

  return [value, setValue] as const;
}