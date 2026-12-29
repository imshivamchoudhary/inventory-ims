import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../services/api';

const OfflineContext = createContext(null);
const QUEUE_KEY = 'ims_offline_queue';

function loadQueue() {
  try {
    return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
  } catch {
    return [];
  }
}

export function OfflineProvider({ children }) {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [queue, setQueue] = useState(loadQueue);
  const [syncing, setSyncing] = useState(false);

  const persistQueue = (next) => {
    setQueue(next);
    localStorage.setItem(QUEUE_KEY, JSON.stringify(next));
  };

  const enqueueAction = (action) => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
      ...action,
    };
    const next = [...loadQueue(), entry];
    persistQueue(next);
    return entry;
  };

  const syncQueue = useCallback(async () => {
    const current = loadQueue();
    if (!current.length || !navigator.onLine) return { synced: 0, failed: 0 };
    setSyncing(true);
    const remaining = [];
    let synced = 0;
    for (const item of current) {
      try {
        await apiFetch(item.path, {
          method: item.method || 'POST',
          body: JSON.stringify(item.body),
        });
        synced += 1;
      } catch {
        remaining.push(item);
      }
    }
    persistQueue(remaining);
    setSyncing(false);
    return { synced, failed: remaining.length };
  }, []);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      syncQueue();
    };
    const onOffline = () => setIsOnline(false);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [syncQueue]);

  return (
    <OfflineContext.Provider
      value={{
        isOnline,
        queue,
        syncing,
        enqueueAction,
        syncQueue,
      }}
    >
      {children}
    </OfflineContext.Provider>
  );
}

export function useOffline() {
  return useContext(OfflineContext);
}
