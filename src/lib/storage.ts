import {
  CapturedPhoto,
  CapturedVideo,
  ExtraSlotDef,
  FloorLevel,
  FloorMedia,
  FloorPlanData,
  ProjectConfig,
} from '../types';
import { DEFAULT_CEILING_HEIGHT_M, DEFAULT_STRIDE_M } from './geometry';

const CONFIG_KEY = 'lopez-capture:config:v3';
const FLOORS_KEY = 'lopez-capture:floors:v3';
const ACTIVE_FLOOR_KEY = 'lopez-capture:active-floor:v3';

export const DEFAULT_CONFIG: ProjectConfig = {
  name: '',
  spaceType: 'casa',
  captureScope: 'completa',
  floors: '1',
  zones: ['Sala'],
  ceilingHeightM: DEFAULT_CEILING_HEIGHT_M,
};

export function createEmptyFloorPlan(): FloorPlanData {
  return {
    vertices: [],
    isClosed: false,
    snapTo90: true,
    strideLengthM: DEFAULT_STRIDE_M,
    manualWallOverrides: {},
    cornerTimestamps: [],
    updatedAt: Date.now(),
  };
}

export const DEFAULT_FLOOR_PLAN: FloorPlanData = createEmptyFloorPlan();

export function createFloorLevel(
  floorNumber: number,
  options?: {
    name?: string;
    zones?: string[];
    ceilingHeightM?: number;
  },
): FloorLevel {
  const defaultName =
    floorNumber === 1 ? 'Piso 1 - Planta Baja' : `Piso ${floorNumber}`;
  const defaultZones =
    options?.zones && options.zones.length > 0
      ? options.zones
      : [floorNumber === 1 ? 'Sala' : `Zona Piso ${floorNumber}`];

  return {
    id: `floor-${floorNumber}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    floorNumber,
    name: options?.name || defaultName,
    status: 'pending',
    anchorNote: '',
    referenceTileM: null,
    ceilingHeightM: options?.ceilingHeightM || DEFAULT_CEILING_HEIGHT_M,
    zones: defaultZones,
    plan: createEmptyFloorPlan(),
    extraSlots: [],
    skippedIds: [],
  };
}

export function createEmptyFloorMedia(): FloorMedia {
  return {
    photos: {},
    walkthroughVideo: null,
    measurementVideo: null,
  };
}

export function loadSavedConfig(): ProjectConfig {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ProjectConfig>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_CONFIG;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      spaceType: parsed.spaceType === 'salon' ? 'salon' : 'casa',
      captureScope: parsed.captureScope === 'aislado' ? 'aislado' : 'completa',
      floors:
        parsed.floors === '2' || parsed.floors === '3+' || parsed.floors === '1'
          ? parsed.floors
          : '1',
      zones:
        Array.isArray(parsed.zones) && parsed.zones.length > 0
          ? parsed.zones.filter((z): z is string => typeof z === 'string' && z.trim().length > 0)
          : ['Sala'],
      ceilingHeightM:
        typeof parsed.ceilingHeightM === 'number' &&
        Number.isFinite(parsed.ceilingHeightM) &&
        parsed.ceilingHeightM > 1
          ? parsed.ceilingHeightM
          : DEFAULT_CEILING_HEIGHT_M,
    };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveConfig(config: ProjectConfig): void {
  try {
    localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage errors
  }
}

function sanitizeFloorPlan(raw: unknown): FloorPlanData {
  if (!raw || typeof raw !== 'object') return createEmptyFloorPlan();
  const parsed = raw as Partial<FloorPlanData>;
  return {
    vertices: Array.isArray(parsed.vertices)
      ? parsed.vertices.filter(
          (v): v is { x: number; y: number } =>
            Boolean(v) && typeof v.x === 'number' && typeof v.y === 'number',
        )
      : [],
    isClosed: Boolean(parsed.isClosed),
    snapTo90: typeof parsed.snapTo90 === 'boolean' ? parsed.snapTo90 : true,
    strideLengthM:
      typeof parsed.strideLengthM === 'number' && parsed.strideLengthM > 0.3
        ? parsed.strideLengthM
        : DEFAULT_STRIDE_M,
    manualWallOverrides:
      parsed.manualWallOverrides && typeof parsed.manualWallOverrides === 'object'
        ? parsed.manualWallOverrides
        : {},
    cornerTimestamps: Array.isArray(parsed.cornerTimestamps)
      ? parsed.cornerTimestamps
      : [],
    updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
  };
}

export function loadSavedFloors(): FloorLevel[] {
  try {
    const raw = localStorage.getItem(FLOORS_KEY);
    if (!raw) return [createFloorLevel(1)];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [createFloorLevel(1)];
    }

    const sanitized: FloorLevel[] = parsed
      .filter((item): item is Partial<FloorLevel> => Boolean(item) && typeof item === 'object')
      .map((item, idx) => {
        const floorNumber = idx + 1;
        return {
          id: typeof item.id === 'string' && item.id ? item.id : `floor-${floorNumber}`,
          floorNumber,
          name:
            typeof item.name === 'string' && item.name.trim()
              ? item.name
              : floorNumber === 1
                ? 'Piso 1 - Planta Baja'
                : `Piso ${floorNumber}`,
          status: item.status === 'completed' ? 'completed' : 'pending',
          anchorNote: typeof item.anchorNote === 'string' ? item.anchorNote : '',
          referenceTileM:
            typeof item.referenceTileM === 'number' &&
            Number.isFinite(item.referenceTileM) &&
            item.referenceTileM > 0
              ? item.referenceTileM
              : null,
          ceilingHeightM:
            typeof item.ceilingHeightM === 'number' &&
            Number.isFinite(item.ceilingHeightM) &&
            item.ceilingHeightM >= 1.5
              ? item.ceilingHeightM
              : DEFAULT_CEILING_HEIGHT_M,
          zones:
            Array.isArray(item.zones) && item.zones.length > 0
              ? item.zones.filter((z): z is string => typeof z === 'string' && z.trim().length > 0)
              : [floorNumber === 1 ? 'Sala' : `Zona Piso ${floorNumber}`],
          plan: sanitizeFloorPlan(item.plan),
          extraSlots: Array.isArray(item.extraSlots)
            ? item.extraSlots.filter(
                (e): e is ExtraSlotDef =>
                  Boolean(e) && typeof e.id === 'string' && typeof e.code === 'string',
              )
            : [],
          skippedIds: Array.isArray(item.skippedIds)
            ? item.skippedIds.filter((s): s is string => typeof s === 'string')
            : [],
          lastPhase:
            item.lastPhase === 2 || item.lastPhase === 3 || item.lastPhase === 1
              ? item.lastPhase
              : 1,
          blueprint:
            typeof item.blueprint === 'string' && item.blueprint.trim()
              ? item.blueprint
              : undefined,
          blueprintGeneratedAt:
            typeof item.blueprintGeneratedAt === 'number' &&
            Number.isFinite(item.blueprintGeneratedAt)
              ? item.blueprintGeneratedAt
              : undefined,
        };
      });

    return sanitized.length > 0 ? sanitized : [createFloorLevel(1)];
  } catch {
    return [createFloorLevel(1)];
  }
}

export function saveFloors(floors: FloorLevel[]): void {
  try {
    localStorage.setItem(FLOORS_KEY, JSON.stringify(floors));
  } catch {
    // Ignore storage errors
  }
}

export function loadActiveFloorId(floors: FloorLevel[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_FLOOR_KEY);
    if (saved && floors.some((f) => f.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return floors[0]?.id || 'floor-1';
}

export function saveActiveFloorId(floorId: string): void {
  try {
    localStorage.setItem(ACTIVE_FLOOR_KEY, floorId);
  } catch {
    // Ignore
  }
}

// IndexedDB v3 storage keyed strictly per floor (floorId::slotId / floorId::videoKey)
const DB_NAME = 'lopez-capture-db';
const PHOTOS_STORE = 'floor_photos';
const VIDEO_STORE = 'floor_videos';
const DB_VERSION = 3;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PHOTOS_STORE)) {
        db.createObjectStore(PHOTOS_STORE, { keyPath: 'storageKey' });
      }
      if (!db.objectStoreNames.contains(VIDEO_STORE)) {
        db.createObjectStore(VIDEO_STORE, { keyPath: 'storageKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFloorPhotoToDb(
  floorId: string,
  photo: CapturedPhoto,
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PHOTOS_STORE, 'readwrite');
      tx.objectStore(PHOTOS_STORE).put({
        storageKey: `${floorId}::${photo.slotId}`,
        floorId,
        ...photo,
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function deleteFloorPhotoFromDb(
  floorId: string,
  slotId: string,
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PHOTOS_STORE, 'readwrite');
      tx.objectStore(PHOTOS_STORE).delete(`${floorId}::${slotId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function saveFloorVideoToDb(
  floorId: string,
  kind: 'walkthrough' | 'measurement',
  video: CapturedVideo | null,
): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(VIDEO_STORE, 'readwrite');
      const store = tx.objectStore(VIDEO_STORE);
      const storageKey = `${floorId}::${kind}`;
      if (video) {
        store.put({ storageKey, floorId, kind, ...video });
      } else {
        store.delete(storageKey);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function deleteAllFloorMediaFromDb(floorId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([PHOTOS_STORE, VIDEO_STORE], 'readwrite');
      const pStore = tx.objectStore(PHOTOS_STORE);
      const vStore = tx.objectStore(VIDEO_STORE);

      const pReq = pStore.getAll();
      pReq.onsuccess = () => {
        const rows = (pReq.result as Array<{ storageKey: string; floorId: string }>) || [];
        rows.forEach((r) => {
          if (r.floorId === floorId) pStore.delete(r.storageKey);
        });
      };

      const vReq = vStore.getAll();
      vReq.onsuccess = () => {
        const rows = (vReq.result as Array<{ storageKey: string; floorId: string }>) || [];
        rows.forEach((r) => {
          if (r.floorId === floorId) vStore.delete(r.storageKey);
        });
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function loadAllFloorMediaFromDb(): Promise<Record<string, FloorMedia>> {
  const result: Record<string, FloorMedia> = {};
  try {
    const db = await openDb();
    const [photoRows, videoRows] = await Promise.all([
      new Promise<Array<CapturedPhoto & { floorId: string }>>((resolve, reject) => {
        const tx = db.transaction(PHOTOS_STORE, 'readonly');
        const req = tx.objectStore(PHOTOS_STORE).getAll();
        req.onsuccess = () => resolve((req.result as Array<CapturedPhoto & { floorId: string }>) || []);
        req.onerror = () => reject(req.error);
      }),
      new Promise<
        Array<CapturedVideo & { floorId: string; kind: 'walkthrough' | 'measurement' }>
      >((resolve, reject) => {
        const tx = db.transaction(VIDEO_STORE, 'readonly');
        const req = tx.objectStore(VIDEO_STORE).getAll();
        req.onsuccess = () =>
          resolve(
            (req.result as Array<
              CapturedVideo & { floorId: string; kind: 'walkthrough' | 'measurement' }
            >) || [],
          );
        req.onerror = () => reject(req.error);
      }),
    ]);
    db.close();

    for (const row of photoRows) {
      if (!row || !row.floorId || !row.slotId || !row.blob) continue;
      if (!result[row.floorId]) result[row.floorId] = createEmptyFloorMedia();
      result[row.floorId].photos[row.slotId] = {
        slotId: row.slotId,
        dataUrl: row.dataUrl,
        blob: row.blob,
        width: row.width,
        height: row.height,
        sizeBytes: row.sizeBytes,
        capturedAt: row.capturedAt,
        source: row.source,
      };
    }

    for (const row of videoRows) {
      if (!row || !row.floorId || !row.blob) continue;
      if (!result[row.floorId]) result[row.floorId] = createEmptyFloorMedia();
      const videoObj: CapturedVideo = {
        blob: row.blob,
        extension: row.extension,
        mimeType: row.mimeType,
        filename: row.filename,
        sizeBytes: row.sizeBytes,
        durationSec: row.durationSec,
        capturedAt: row.capturedAt,
        source: row.source,
      };
      if (row.kind === 'measurement') {
        result[row.floorId].measurementVideo = videoObj;
      } else {
        result[row.floorId].walkthroughVideo = videoObj;
      }
    }
  } catch {
    // Gracefully stay empty
  }
  return result;
}

export async function clearAllStorage(): Promise<void> {
  try {
    localStorage.removeItem(CONFIG_KEY);
    localStorage.removeItem(FLOORS_KEY);
    localStorage.removeItem(ACTIVE_FLOOR_KEY);
  } catch {
    // Ignore
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([PHOTOS_STORE, VIDEO_STORE], 'readwrite');
      tx.objectStore(PHOTOS_STORE).clear();
      tx.objectStore(VIDEO_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
