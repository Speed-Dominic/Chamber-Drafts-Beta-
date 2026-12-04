import type { WorkItem } from './types';

const DB_NAME = 'chamber_draft_workplan_v1';
const DB_VERSION = 1;
const STORE_NAME = 'workplan_items';
const FALLBACK_STORAGE_KEY = 'chamber-workplan-items-v1';
const NOTIFIED_DATE_KEY = 'chamber-workplan-notified-date';

function readLocalFallback(): WorkItem[] {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalFallback(items: WorkItem[]): void {
  try {
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function openWorkplanDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Workplan DB'));
  });
}

export async function loadWorkplanItems(): Promise<WorkItem[]> {
  try {
    const db = await openWorkplanDb();
    const items = await new Promise<WorkItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error || new Error('Failed to read workplan items'));
    });
    db.close();
    if (items.length === 0) {
      const fallback = readLocalFallback();
      if (fallback.length > 0) {
        await saveAllWorkplanItems(fallback);
        return fallback;
      }
    }
    return items.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  } catch {
    const fallback = readLocalFallback();
    return fallback.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }
}

export async function saveWorkplanItem(item: WorkItem): Promise<void> {
  const existingFallback = readLocalFallback();
  const nextFallback = existingFallback.some((x) => x.id === item.id)
    ? existingFallback.map((x) => (x.id === item.id ? item : x))
    : [item, ...existingFallback];
  writeLocalFallback(nextFallback);

  try {
    const db = await openWorkplanDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save workplan item'));
    });
    db.close();
  } catch {
    // Fallback already updated
  }
}

export async function saveAllWorkplanItems(items: WorkItem[]): Promise<void> {
  writeLocalFallback(items);
  try {
    const db = await openWorkplanDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to sync workplan store'));
    });
    db.close();
  } catch {
    // Fallback already updated
  }
}

export async function deleteWorkplanItem(id: string): Promise<void> {
  const existingFallback = readLocalFallback();
  writeLocalFallback(existingFallback.filter((x) => x.id !== id));

  try {
    const db = await openWorkplanDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete workplan item'));
    });
    db.close();
  } catch {
    // Fallback already updated
  }
}

export function getNotifiedStampToday(todayKey: string): string | null {
  try {
    return localStorage.getItem(`${NOTIFIED_DATE_KEY}:${todayKey}`);
  } catch {
    return null;
  }
}

export function setNotifiedStampToday(todayKey: string, stamp: string): void {
  try {
    localStorage.setItem(`${NOTIFIED_DATE_KEY}:${todayKey}`, stamp);
  } catch {
    // Ignore storage errors
  }
}
