import { Point2D } from '../types';

export const CAMERA_EYE_HEIGHT_M = 1.45;
export const NEAR_PLANE_M = 0.28;
const PORTRAIT_HFOV_DEG = 52;

export function normalizeSignedDegrees(deg: number): number {
  let d = deg % 360;
  if (d > 180) d -= 360;
  if (d <= -180) d += 360;
  return d;
}

export function lerpAngleDeg(current: number, target: number, factor: number): number {
  const diff = normalizeSignedDegrees(target - current);
  return current + diff * factor;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export interface CameraPose {
  /** Observer position in 2D floor coordinates (meters). */
  pos: Point2D;
  /** Observer viewing yaw in degrees (0 = +X, 90 = +Y clockwise). */
  yawDeg: number;
  /** Camera pitch in degrees (0 = level horizon, negative = tilted downward toward floor). */
  pitchDeg: number;
  /** Viewport width in CSS px. */
  viewW: number;
  /** Viewport height in CSS px. */
  viewH: number;
}

interface CamPoint3D {
  right: number;
  up: number;
  depth: number;
  horizontalDist: number;
  relBearingDeg: number;
}

function getFocalLengthPx(viewW: number, viewH: number): number {
  const baseDim = Math.min(viewW, viewH);
  return (baseDim * 0.5) / Math.tan(((PORTRAIT_HFOV_DEG * Math.PI) / 180) / 2);
}

function toCameraSpace(floorPt: Point2D, pose: CameraPose, heightOffsetM = 0): CamPoint3D {
  const dx = floorPt.x - pose.pos.x;
  const dy = floorPt.y - pose.pos.y;
  const dz = heightOffsetM - CAMERA_EYE_HEIGHT_M;

  const yawRad = (pose.yawDeg * Math.PI) / 180;
  const cosY = Math.cos(yawRad);
  const sinY = Math.sin(yawRad);

  // Horizontal forward (+F) and screen-right (+R) vectors for 0=+X, 90=+Y
  const horizFwd = dx * cosY + dy * sinY;
  const right = dx * -sinY + dy * cosY;

  const pitchRad = (pose.pitchDeg * Math.PI) / 180;
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);

  const depth = horizFwd * cosP + dz * sinP;
  const up = -horizFwd * sinP + dz * cosP;

  const horizontalDist = Math.hypot(dx, dy);
  const absBearingDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const relBearingDeg = normalizeSignedDegrees(absBearingDeg - pose.yawDeg);

  return { right, up, depth, horizontalDist, relBearingDeg };
}

export interface ProjectedPoint {
  sx: number;
  sy: number;
  depth: number;
  horizontalDist: number;
  relBearingDeg: number;
  inFront: boolean;
  onScreen: boolean;
  scale: number;
}

export function projectFloorPoint(
  floorPt: Point2D,
  pose: CameraPose,
  heightOffsetM = 0,
): ProjectedPoint {
  const cam = toCameraSpace(floorPt, pose, heightOffsetM);
  const focal = getFocalLengthPx(pose.viewW, pose.viewH);
  const inFront = cam.depth >= NEAR_PLANE_M;

  const safeDepth = inFront ? cam.depth : NEAR_PLANE_M;
  const sx = pose.viewW / 2 + (cam.right / safeDepth) * focal;
  const sy = pose.viewH / 2 - (cam.up / safeDepth) * focal;
  const pad = 20;
  const onScreen =
    inFront &&
    sx >= -pad &&
    sx <= pose.viewW + pad &&
    sy >= -pad &&
    sy <= pose.viewH + pad;

  // Perspective scale factor tuned for readable dots/pins from 1m to 10m
  const scale = clampNumber(2.8 / Math.max(0.8, safeDepth), 0.45, 1.35);

  return {
    sx,
    sy,
    depth: cam.depth,
    horizontalDist: cam.horizontalDist,
    relBearingDeg: cam.relBearingDeg,
    inFront,
    onScreen,
    scale,
  };
}

export interface ProjectedSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
}

export function projectFloorSegment(
  a: Point2D,
  b: Point2D,
  pose: CameraPose,
  heightOffsetM = 0,
): ProjectedSegment | null {
  const ca = toCameraSpace(a, pose, heightOffsetM);
  const cb = toCameraSpace(b, pose, heightOffsetM);

  if (ca.depth < NEAR_PLANE_M && cb.depth < NEAR_PLANE_M) {
    return null;
  }

  let ax = ca.right;
  let ay = ca.up;
  let az = ca.depth;
  let bx = cb.right;
  let by = cb.up;
  let bz = cb.depth;

  if (az < NEAR_PLANE_M) {
    const t = (NEAR_PLANE_M - az) / (bz - az);
    ax = ax + (bx - ax) * t;
    ay = ay + (by - ay) * t;
    az = NEAR_PLANE_M;
  } else if (bz < NEAR_PLANE_M) {
    const t = (NEAR_PLANE_M - bz) / (az - bz);
    bx = bx + (ax - bx) * t;
    by = by + (ay - by) * t;
    bz = NEAR_PLANE_M;
  }

  const focal = getFocalLengthPx(pose.viewW, pose.viewH);
  const x1 = pose.viewW / 2 + (ax / az) * focal;
  const y1 = pose.viewH / 2 - (ay / az) * focal;
  const x2 = pose.viewW / 2 + (bx / bz) * focal;
  const y2 = pose.viewH / 2 - (by / bz) * focal;

  return {
    x1,
    y1,
    x2,
    y2,
    midX: (x1 + x2) / 2,
    midY: (y1 + y2) / 2,
  };
}
