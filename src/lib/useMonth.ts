import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { api } from './api';
import { useSession } from './session';
import type { MonthData } from './types';

/** Loads a month's summary; refreshes on changes, every 30 s while open, and when the app comes back. */
export function useMonth() {
  const { roomId, month, revision } = useSession();
  const [data, setData] = useState<MonthData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const key = useRef('');

  const load = useCallback(async () => {
    if (!roomId) return;
    const k = `${roomId}/${month}`;
    key.current = k;
    setLoading(true);
    try {
      const d = await api<MonthData>('GET', `/rooms/${roomId}/months/${month}`);
      if (key.current === k) {
        setData(d);
        setError(null);
      }
    } catch (e: any) {
      if (key.current === k) setError(e.message);
    } finally {
      if (key.current === k) setLoading(false);
    }
  }, [roomId, month]);

  useEffect(() => {
    setData((d) => (d && d.month === month ? d : null));
    load();
  }, [load, revision, month]);

  useEffect(() => {
    const timer = setInterval(load, 30_000);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [load]);

  return { data, error, loading, reload: load };
}
