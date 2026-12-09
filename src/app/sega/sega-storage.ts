import type { StoredUserRom, StoredUserRomMeta } from './sega-types';

const DB_NAME = 'pocket-sega16-storage-v1';
const ROMS_STORE = 'roms';
const SAVES_STORE = 'savestates';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDb()) {
      reject(new Error('IndexedDB недоступен в этом браузере.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ROMS_STORE)) {
        db.createObjectStore(ROMS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(SAVES_STORE)) {
        db.createObjectStore(SAVES_STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Не удалось открыть IndexedDB.'));
  });
}

export async function listUserRomsMeta(): Promise<StoredUserRomMeta[]> {
  if (!hasIndexedDb()) return [];
  try {
    const db = await openDatabase();
    return await new Promise<StoredUserRomMeta[]>((resolve, reject) => {
      const tx = db.transaction(ROMS_STORE, 'readonly');
      const req = tx.objectStore(ROMS_STORE).getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredUserRom[]) ?? [];
        resolve(
          records.map((rec) => ({
            id: rec.id,
            title: rec.title,
            fileName: rec.fileName,
            addedAt: rec.addedAt,
            sizeBytes: rec.sizeBytes,
            system: rec.system,
            regions: rec.regions,
            slotId: rec.slotId,
          }))
        );
      };
      req.onerror = () => reject(req.error ?? new Error('Ошибка чтения списка ROM.'));
    });
  } catch {
    return [];
  }
}

export async function getUserRomBytes(id: string): Promise<Uint8Array | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDatabase();
    return await new Promise<Uint8Array | null>((resolve, reject) => {
      const tx = db.transaction(ROMS_STORE, 'readonly');
      const req = tx.objectStore(ROMS_STORE).get(id);
      req.onsuccess = () => {
        const rec = req.result as StoredUserRom | undefined;
        if (!rec?.bytes) {
          resolve(null);
          return;
        }
        resolve(rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes));
      };
      req.onerror = () => reject(req.error ?? new Error('Ошибка чтения картриджа.'));
    });
  } catch {
    return null;
  }
}

export async function saveUserRom(rom: StoredUserRom): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ROMS_STORE, 'readwrite');
    tx.objectStore(ROMS_STORE).put(rom);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Не удалось сохранить картридж.'));
  });
}

export async function deleteUserRom(id: string): Promise<void> {
  if (!hasIndexedDb()) return;
  const db = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(ROMS_STORE, 'readwrite');
    tx.objectStore(ROMS_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Не удалось удалить картридж.'));
  });
}

export async function listSavedStateIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  if (!hasIndexedDb()) return ids;
  try {
    const db = await openDatabase();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readonly');
      const req = tx.objectStore(SAVES_STORE).getAllKeys();
      req.onsuccess = () => resolve(req.result ?? []);
      req.onerror = () => reject(req.error ?? new Error('Ошибка чтения сохранений.'));
    });
    for (const key of keys) {
      if (typeof key === 'string') ids.add(key);
    }
  } catch {
    // Ignore storage access errors
  }
  return ids;
}

export async function writeSaveStateBlob(cartridgeId: string, state: Blob): Promise<boolean> {
  if (!hasIndexedDb()) return false;
  try {
    const db = await openDatabase();
    const bytes = new Uint8Array(await state.arrayBuffer());
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readwrite');
      tx.objectStore(SAVES_STORE).put({ id: cartridgeId, bytes, savedAt: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Не удалось сохранить состояние.'));
    });
    return true;
  } catch {
    return false;
  }
}

export async function readSaveStateBlob(cartridgeId: string): Promise<Blob | null> {
  if (!hasIndexedDb()) return null;
  try {
    const db = await openDatabase();
    return await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(SAVES_STORE, 'readonly');
      const req = tx.objectStore(SAVES_STORE).get(cartridgeId);
      req.onsuccess = () => {
        const rec = req.result as { bytes?: Uint8Array } | undefined;
        if (!rec?.bytes) {
          resolve(null);
          return;
        }
        const bytes = rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        resolve(new Blob([copy.buffer], { type: 'application/octet-stream' }));
      };
      req.onerror = () => reject(req.error ?? new Error('Не удалось прочитать сохранение.'));
    });
  } catch {
    return null;
  }
}
