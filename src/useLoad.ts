import { useCallback, useEffect, useState } from 'react';
import { api } from './api';

export function useLoad<T>(url: string | null, refreshKey = '') {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ url: string; attempt: number; data: T | null; error: string } | null>(null);
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    api<T>(url, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setResult({ url, attempt, data, error: '' });
    }).catch(e => {
      if (!controller.signal.aborted) setResult({ url, attempt, data: null, error: e instanceof Error ? e.message : 'No se pudo cargar la información.' });
    });
    return () => controller.abort();
  }, [url, attempt, refreshKey]);
  const retry = useCallback(() => setAttempt(n => n + 1), []);
  function updateData(update: (data: T) => T) {
    setResult(previous => previous?.data == null ? previous : { ...previous, data: update(previous.data) });
  }
  const current = result && result.url === url && result.attempt === attempt ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? '', loading: !!url && !current, retry, updateData };
}
