export type SpaceType = 'casa' | 'salon';

export type CaptureScope = 'aislado' | 'completa';

export type FloorCount = '1' | '2' | '3+';

export type FloorStatus = 'pending' | 'completed';

export type SlotCategory = 'superior' | 'esquina' | 'extra';

export type FloorPhase = 1 | 2 | 3;

export type WorkspaceTab = 'config' | 'medidor' | 'video' | 'fotos' | 'cierre' | 'exportar';

export interface ProjectConfig {
  name: string;
  spaceType: SpaceType;
  captureScope: CaptureScope;
  floors: FloorCount;
  zones: string[];
  ceilingHeightM: number;
}

export interface PhotoSlot {
  id: string;
  code: string;
  category: SlotCategory;
  groupTitle: string;
  tip: string;
  optional: boolean;
  zoneName?: string;
  isExtra?: boolean;
}

export interface ExtraSlotDef {
  id: string;
  code: string;
  tip: string;
}

export interface CapturedPhoto {
  slotId: string;
  dataUrl: string;
  blob: Blob;
  width: number;
  height: number;
  sizeBytes: number;
  capturedAt: number;
  source: 'camera' | 'native';
}

export interface CapturedVideo {
  blob: Blob;
  extension: string;
  mimeType: string;
  filename: string;
  sizeBytes: number;
  durationSec: number | null;
  capturedAt: number;
  source: 'native' | 'browser';
}

export interface Point2D {
  x: number;
  y: number;
}

export interface WallSegmentMeta {
  index: number;
  fromLabel: string;
  toLabel: string;
  lengthM: number;
  manualOverride: boolean;
}

export interface CornerTimestamp {
  label: string;
  timeSec: number;
  iso: string;
}

export interface FloorPlanData {
  vertices: Point2D[];
  isClosed: boolean;
  snapTo90: boolean;
  strideLengthM: number;
  manualWallOverrides: Record<number, number>;
  cornerTimestamps: CornerTimestamp[];
  updatedAt: number;
}

export interface FloorPlanMetrics {
  walls: WallSegmentMeta[];
  widthM: number;
  lengthM: number;
  perimeterM: number;
  areaSqM: number;
}

export interface FloorLevel {
  id: string;
  floorNumber: number;
  name: string;
  status: FloorStatus;
  anchorNote: string;
  referenceTileM: number | null;
  ceilingHeightM: number;
  zones: string[];
  plan: FloorPlanData;
  extraSlots: ExtraSlotDef[];
  skippedIds: string[];
  lastPhase?: FloorPhase;
  blueprint?: string;
  blueprintGeneratedAt?: number;
}

export interface FloorMedia {
  photos: Record<string, CapturedPhoto>;
  walkthroughVideo: CapturedVideo | null;
  measurementVideo: CapturedVideo | null;
}
