import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CameraOff,
  Footprints,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Undo2,
  X,
} from 'lucide-react';
import {
  CornerTimestamp,
  FloorPlanData,
  Point2D,
  ProjectConfig,
} from '../types';
import {
  applyManualWallLength,
  closeFloorPlanCleanly,
  computeFloorPlanMetrics,
  normalizeDegrees,
  round2,
  snapAngleTo90,
  vertexLabel,
} from '../lib/geometry';
import {
  clampNumber,
  lerpAngleDeg,
  normalizeSignedDegrees,
  projectFloorPoint,
  projectFloorSegment,
} from '../lib/arProjection';
import { FloorZonesManager } from './FloorZonesManager';

interface MeasureModeProps {
  config: ProjectConfig;
  floorNumber: number;
  floorName: string;
  anchorNote: string;
  referenceTileM: number | null;
  ceilingHeightM: number;
  zones: string[];
  plan: FloorPlanData;
  onChangePlan: (next: FloorPlanData) => void;
  onChangeZones: (nextZones: string[]) => void;
  onUpdateFloorMeta: (patch: {
    name?: string;
    anchorNote?: string;
    referenceTileM?: number | null;
    ceilingHeightM?: number;
  }) => void;
  onContinueToVideo: () => void;
}

interface MotionPermissionConstructor {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface OrientationEventWithWebkit extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

async function requestMotionAndOrientationPermissions(): Promise<{
  motion: 'granted' | 'denied' | 'unsupported';
  orientation: 'granted' | 'denied' | 'unsupported';
}> {
  let motion: 'granted' | 'denied' | 'unsupported' = 'unsupported';
  let orientation: 'granted' | 'denied' | 'unsupported' = 'unsupported';

  if (typeof window !== 'undefined' && 'DeviceMotionEvent' in window) {
    const ctor = window.DeviceMotionEvent as unknown as MotionPermissionConstructor;
    if (typeof ctor.requestPermission === 'function') {
      try {
        motion = (await ctor.requestPermission()) === 'granted' ? 'granted' : 'denied';
      } catch {
        motion = 'denied';
      }
    } else {
      motion = 'granted';
    }
  }

  if (typeof window !== 'undefined' && 'DeviceOrientationEvent' in window) {
    const ctor = window.DeviceOrientationEvent as unknown as MotionPermissionConstructor;
    if (typeof ctor.requestPermission === 'function') {
      try {
        orientation = (await ctor.requestPermission()) === 'granted' ? 'granted' : 'denied';
      } catch {
        orientation = 'denied';
      }
    } else {
      orientation = 'granted';
    }
  }

  return { motion, orientation };
}

function getHeadingDegrees(event: DeviceOrientationEvent): number | null {
  const webkitEvent = event as OrientationEventWithWebkit;
  if (
    typeof webkitEvent.webkitCompassHeading === 'number' &&
    Number.isFinite(webkitEvent.webkitCompassHeading)
  ) {
    return webkitEvent.webkitCompassHeading;
  }
  if (typeof event.alpha === 'number' && Number.isFinite(event.alpha)) {
    return (360 - event.alpha) % 360;
  }
  return null;
}

export const MeasureMode: React.FC<MeasureModeProps> = ({
  config,
  floorNumber,
  floorName,
  anchorNote,
  referenceTileM,
  ceilingHeightM,
  zones,
  plan,
  onChangePlan,
  onChangeZones,
  onUpdateFloorMeta,
  onContinueToVideo,
}) => {
  const containerRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const dragStartRef = useRef<{ x: number; yaw: number } | null>(null);

  const [viewport, setViewport] = useState({ width: 390, height: 640 });
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraUnavailable, setCameraUnavailable] = useState(false);

  const [sensorStatus, setSensorStatus] = useState<'idle' | 'active' | 'no-sensors'>('idle');
  const [liveSteps, setLiveSteps] = useState(0);
  const [liveHeadingDeg, setLiveHeadingDeg] = useState<number | null>(null);
  const [referenceHeadingDeg, setReferenceHeadingDeg] = useState<number | null>(null);
  const [currentDirDeg, setCurrentDirDeg] = useState<number>(0); // Relative 0=right, 90=down, 180=left, 270=up
  const [displayYawDeg, setDisplayYawDeg] = useState<number>(0);
  const [livePitchDeg, setLivePitchDeg] = useState<number>(-20);
  const [manualYawOffsetDeg, setManualYawOffsetDeg] = useState<number>(0);
  const [hasMotionData, setHasMotionData] = useState(false);
  const [hasOrientationData, setHasOrientationData] = useState(false);

  // Live points dropped automatically on screen while moving
  const [trailPoints, setTrailPoints] = useState<Point2D[]>([]);
  const [lastDroppedIdx, setLastDroppedIdx] = useState<number | null>(null);

  const [isPlanExpanded, setIsPlanExpanded] = useState(false);
  const [editingWallIndex, setEditingWallIndex] = useState<number | null>(null);
  const [editWallInput, setEditWallInput] = useState('');

  // Gravity filter & peak detection refs
  const gravityRef = useRef<{ x: number; y: number; z: number }>({ x: 0, y: 0, z: 9.81 });
  const lastStepTimeRef = useRef(0);
  const aboveThresholdRef = useRef(false);
  const headingRef = useRef<number | null>(null);
  const smoothedYawRef = useRef<number | null>(null);
  const smoothedPitchRef = useRef<number>(-20);
  const dropTimerRef = useRef<number | null>(null);

  const hasStarted = plan.vertices.length > 0;
  const isWalking = hasStarted && !plan.isClosed;
  const metrics = useMemo(() => computeFloorPlanMetrics(plan), [plan]);

  // Observe container viewport size for accurate AR overlay projection
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    ro?.observe(el);
    window.addEventListener('resize', update);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (dropTimerRef.current !== null) {
        window.clearTimeout(dropTimerRef.current);
      }
    };
  }, []);

  const triggerPinDropPulse = useCallback((idx: number) => {
    setLastDroppedIdx(idx);
    if (dropTimerRef.current !== null) {
      window.clearTimeout(dropTimerRef.current);
    }
    dropTimerRef.current = window.setTimeout(() => {
      setLastDroppedIdx(null);
      dropTimerRef.current = null;
    }, 900);
  }, []);

  // Start rear camera as live background
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initCamera = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        if (active) setCameraUnavailable(true);
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
        setCameraUnavailable(false);
      } catch {
        if (active) {
          setCameraReady(false);
          setCameraUnavailable(true);
        }
      }
    };
    void initCamera();
    return () => {
      active = false;
      stopCamera();
    };
  }, [stopCamera]);

  const makeTimestampEntry = (label: string): CornerTimestamp => {
    return {
      label,
      timeSec: 0,
      iso: new Date().toISOString(),
    };
  };

  // Compute active travel angle in degrees (strict 90° orthogonal when snapTo90 is ON)
  const effectiveAngleDeg = useMemo(() => {
    if (plan.snapTo90) {
      return snapAngleTo90(currentDirDeg);
    }
    if (liveHeadingDeg !== null && referenceHeadingDeg !== null) {
      return normalizeDegrees(liveHeadingDeg - referenceHeadingDeg);
    }
    return normalizeDegrees(currentDirDeg);
  }, [plan.snapTo90, currentDirDeg, liveHeadingDeg, referenceHeadingDeg]);

  const liveDistanceM = round2(liveSteps * plan.strideLengthM);

  const liveEndPoint: Point2D | null = useMemo(() => {
    if (!isWalking || plan.vertices.length === 0 || liveSteps === 0) return null;
    const anchor = plan.vertices[plan.vertices.length - 1];
    const rad = (effectiveAngleDeg * Math.PI) / 180;
    return {
      x: round2(anchor.x + liveDistanceM * Math.cos(rad)),
      y: round2(anchor.y + liveDistanceM * Math.sin(rad)),
    };
  }, [isWalking, plan.vertices, liveSteps, effectiveAngleDeg, liveDistanceM]);

  // Observer current floor position (moves live step-by-step)
  const observerPos: Point2D = useMemo(() => {
    if (liveEndPoint) return liveEndPoint;
    if (plan.vertices.length > 0) {
      return plan.vertices[plan.vertices.length - 1];
    }
    return { x: 0, y: 0 };
  }, [liveEndPoint, plan.vertices]);

  // Record a new breadcrumb point automatically every time the user moves a step
  useEffect(() => {
    if (!isWalking || liveSteps <= 0 || !liveEndPoint) return;
    setTrailPoints((prev) => {
      const last = prev[prev.length - 1];
      if (last && Math.hypot(liveEndPoint.x - last.x, liveEndPoint.y - last.y) < 0.2) {
        return prev;
      }
      const next = [...prev, liveEndPoint];
      return next.length > 160 ? next.slice(next.length - 160) : next;
    });
  }, [isWalking, liveSteps, liveEndPoint]);

  // Subscribe to DeviceMotion (pedometer with gravity filter) while walking
  useEffect(() => {
    if (!isWalking || sensorStatus !== 'active') return;

    let gotMotion = false;

    const onMotion = (event: DeviceMotionEvent) => {
      const now = performance.now();
      let lx = 0;
      let ly = 0;
      let lz = 0;

      if (
        event.acceleration &&
        event.acceleration.x !== null &&
        event.acceleration.y !== null &&
        event.acceleration.z !== null
      ) {
        lx = event.acceleration.x;
        ly = event.acceleration.y;
        lz = event.acceleration.z;
      } else if (
        event.accelerationIncludingGravity &&
        event.accelerationIncludingGravity.x !== null &&
        event.accelerationIncludingGravity.y !== null &&
        event.accelerationIncludingGravity.z !== null
      ) {
        const ax = event.accelerationIncludingGravity.x;
        const ay = event.accelerationIncludingGravity.y;
        const az = event.accelerationIncludingGravity.z;
        const alpha = 0.85;
        gravityRef.current = {
          x: alpha * gravityRef.current.x + (1 - alpha) * ax,
          y: alpha * gravityRef.current.y + (1 - alpha) * ay,
          z: alpha * gravityRef.current.z + (1 - alpha) * az,
        };
        lx = ax - gravityRef.current.x;
        ly = ay - gravityRef.current.y;
        lz = az - gravityRef.current.z;
      } else {
        return;
      }

      gotMotion = true;
      setHasMotionData(true);

      const mag = Math.hypot(lx, ly, lz);
      const PEAK_HIGH = 1.65;
      const PEAK_LOW = 0.9;
      const REFRACTORY_MS = 380;

      if (mag > PEAK_HIGH && !aboveThresholdRef.current) {
        if (now - lastStepTimeRef.current > REFRACTORY_MS) {
          lastStepTimeRef.current = now;
          aboveThresholdRef.current = true;
          setLiveSteps((prev) => prev + 1);
          if ('vibrate' in navigator) {
            try {
              navigator.vibrate(10);
            } catch {
              // Ignore
            }
          }
        }
      } else if (mag < PEAK_LOW) {
        aboveThresholdRef.current = false;
      }
    };

    window.addEventListener('devicemotion', onMotion, true);

    const timer = window.setTimeout(() => {
      if (!gotMotion) {
        setHasMotionData(false);
        setSensorStatus('no-sensors');
      }
    }, 1500);

    return () => {
      window.removeEventListener('devicemotion', onMotion, true);
      window.clearTimeout(timer);
    };
  }, [isWalking, sensorStatus]);

  // Keep DeviceOrientation active after start so on-screen markers stay anchored as you pan
  useEffect(() => {
    if (!hasStarted) return;

    const onOrientation = (event: DeviceOrientationEvent) => {
      const heading = getHeadingDegrees(event);
      if (heading !== null) {
        setHasOrientationData(true);
        headingRef.current = heading;
        setLiveHeadingDeg(heading);
        setReferenceHeadingDeg((prev) => (prev === null ? heading : prev));

        const smoothed =
          smoothedYawRef.current === null
            ? heading
            : lerpAngleDeg(smoothedYawRef.current, heading, 0.25);
        smoothedYawRef.current = smoothed;
        setDisplayYawDeg(smoothed);
      }

      if (typeof event.beta === 'number' && Number.isFinite(event.beta)) {
        const rawPitch = clampNumber(event.beta - 90, -58, 32);
        const smoothedPitch = smoothedPitchRef.current + (rawPitch - smoothedPitchRef.current) * 0.2;
        smoothedPitchRef.current = smoothedPitch;
        setLivePitchDeg(smoothedPitch);
      }
    };

    window.addEventListener('deviceorientation', onOrientation, true);
    return () => {
      window.removeEventListener('deviceorientation', onOrientation, true);
    };
  }, [hasStarted]);

  // Keep camera yaw aligned cleanly with turn buttons when no compass sensor is active
  const cameraYawDeg = useMemo(() => {
    if (hasOrientationData && referenceHeadingDeg !== null) {
      return normalizeDegrees(displayYawDeg - referenceHeadingDeg + manualYawOffsetDeg);
    }
    return normalizeDegrees(effectiveAngleDeg + manualYawOffsetDeg);
  }, [hasOrientationData, displayYawDeg, referenceHeadingDeg, effectiveAngleDeg, manualYawOffsetDeg]);

  const handleToggleSnapTo90 = () => {
    const nextSnap = !plan.snapTo90;
    if (nextSnap) {
      setCurrentDirDeg((prev) => snapAngleTo90(prev));
    }
    onChangePlan({ ...plan, snapTo90: nextSnap, updatedAt: Date.now() });
  };

  const handleStartPointA = async () => {
    const perms = await requestMotionAndOrientationPermissions();
    if (perms.motion === 'granted' || perms.orientation === 'granted') {
      setSensorStatus('active');
    } else {
      setSensorStatus('no-sensors');
    }

    setLiveSteps(0);
    setCurrentDirDeg(0);
    setManualYawOffsetDeg(0);
    smoothedYawRef.current = headingRef.current;
    setReferenceHeadingDeg(headingRef.current);
    setTrailPoints([{ x: 0, y: 0 }]);
    triggerPinDropPulse(0);

    const ts = makeTimestampEntry('A');
    onChangePlan({
      ...plan,
      vertices: [{ x: 0, y: 0 }],
      isClosed: false,
      manualWallOverrides: {},
      cornerTimestamps: [ts],
      updatedAt: Date.now(),
    });
  };

  const handleMarkCorner = useCallback(() => {
    if (!isWalking) return;
    const anchor = plan.vertices[plan.vertices.length - 1];
    const rad = (effectiveAngleDeg * Math.PI) / 180;
    const stepDist = liveDistanceM > 0.1 ? liveDistanceM : plan.strideLengthM;

    const nextPoint: Point2D = {
      x: round2(anchor.x + stepDist * Math.cos(rad)),
      y: round2(anchor.y + stepDist * Math.sin(rad)),
    };

    const nextIdx = plan.vertices.length;
    const ts = makeTimestampEntry(vertexLabel(nextIdx));

    // When snapping to 90°, default the next wall to a clean +90° clockwise turn
    // (ignoring noisy compass drift; user can override instantly with ↰ 90° Izq / ↱ 90° Der)
    if (plan.snapTo90) {
      setCurrentDirDeg((prev) => snapAngleTo90(prev + 90));
    } else if (liveHeadingDeg !== null && referenceHeadingDeg !== null) {
      setCurrentDirDeg(normalizeDegrees(liveHeadingDeg - referenceHeadingDeg));
    }

    setLiveSteps(0);
    setManualYawOffsetDeg(0);
    setTrailPoints((prev) => [...prev, nextPoint]);
    triggerPinDropPulse(nextIdx);
    onChangePlan({
      ...plan,
      vertices: [...plan.vertices, nextPoint],
      cornerTimestamps: [...(plan.cornerTimestamps || []), ts],
      updatedAt: Date.now(),
    });
  }, [
    isWalking,
    plan,
    effectiveAngleDeg,
    liveDistanceM,
    liveHeadingDeg,
    referenceHeadingDeg,
    onChangePlan,
    triggerPinDropPulse,
  ]);

  const handleContinueToVideo = () => {
    if (!plan.isClosed && plan.vertices.length >= 3) {
      setLiveSteps(0);
      const closedTs = makeTimestampEntry('CIERRE_A');
      const closedPlan = closeFloorPlanCleanly({
        ...plan,
        cornerTimestamps: [...(plan.cornerTimestamps || []), closedTs],
      });
      onChangePlan(closedPlan);
    }
    onContinueToVideo();
  };

  const handleUndo = () => {
    if (plan.vertices.length === 0) return;
    setEditingWallIndex(null);

    if (plan.isClosed) {
      const nextOverrides = { ...plan.manualWallOverrides };
      delete nextOverrides[plan.vertices.length - 1];
      onChangePlan({
        ...plan,
        isClosed: false,
        manualWallOverrides: nextOverrides,
        cornerTimestamps: (plan.cornerTimestamps || []).filter((t) => t.label !== 'CIERRE_A'),
        updatedAt: Date.now(),
      });
      return;
    }

    if (liveSteps > 0) {
      setLiveSteps(0);
      setTrailPoints(plan.vertices);
      return;
    }

    const nextVerts = plan.vertices.slice(0, -1);
    const nextOverrides = { ...plan.manualWallOverrides };
    delete nextOverrides[nextVerts.length - 1];
    if (plan.snapTo90 && nextVerts.length >= 1) {
      setCurrentDirDeg((prev) => snapAngleTo90(prev - 90));
    }
    setTrailPoints(nextVerts);
    onChangePlan({
      ...plan,
      vertices: nextVerts,
      manualWallOverrides: nextOverrides,
      cornerTimestamps: (plan.cornerTimestamps || []).slice(0, Math.max(0, nextVerts.length)),
      updatedAt: Date.now(),
    });
  };

  const handleReset = () => {
    setEditingWallIndex(null);
    setLiveSteps(0);
    setCurrentDirDeg(0);
    setManualYawOffsetDeg(0);
    setReferenceHeadingDeg(null);
    smoothedYawRef.current = null;
    setTrailPoints([]);
    setLastDroppedIdx(null);
    setSensorStatus('idle');
    setIsPlanExpanded(false);
    onChangePlan({
      ...plan,
      vertices: [],
      isClosed: false,
      manualWallOverrides: {},
      cornerTimestamps: [],
      updatedAt: Date.now(),
    });
  };

  const handleAdjustStride = (delta: number) => {
    const next = round2(Math.min(1.1, Math.max(0.45, plan.strideLengthM + delta)));
    onChangePlan({ ...plan, strideLengthM: next, updatedAt: Date.now() });
  };

  const handleOpenWallEdit = (wallIndex: number, currentLen: number) => {
    setEditingWallIndex(wallIndex);
    setEditWallInput(currentLen.toFixed(2));
  };

  const handleSaveWallEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editingWallIndex === null) return;
    const parsed = parseFloat(editWallInput.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0.05) return;
    const updated = applyManualWallLength(plan, editingWallIndex, parsed);
    onChangePlan(updated);
    setEditingWallIndex(null);
  };

  const buildSvgPoints = useCallback(
    (viewW: number, viewH: number, pad: number) => {
      const allPts = [...plan.vertices];
      if (liveEndPoint) allPts.push(liveEndPoint);
      if (allPts.length === 0) return { mapped: [] as Point2D[], liveMapped: null as Point2D | null };
      if (allPts.length === 1) {
        return { mapped: [{ x: viewW / 2, y: viewH / 2 }], liveMapped: null };
      }

      const minX = Math.min(...allPts.map((p) => p.x));
      const maxX = Math.max(...allPts.map((p) => p.x));
      const minY = Math.min(...allPts.map((p) => p.y));
      const maxY = Math.max(...allPts.map((p) => p.y));
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const scale = Math.min((viewW - pad * 2) / spanX, (viewH - pad * 2) / spanY);
      const ox = pad + (viewW - pad * 2 - spanX * scale) / 2;
      const oy = pad + (viewH - pad * 2 - spanY * scale) / 2;
      const toSvg = (p: Point2D): Point2D => ({
        x: ox + (p.x - minX) * scale,
        y: oy + (p.y - minY) * scale,
      });

      return {
        mapped: plan.vertices.map(toSvg),
        liveMapped: liveEndPoint ? toSvg(liveEndPoint) : null,
      };
    },
    [plan.vertices, liveEndPoint],
  );

  const miniSvg = useMemo(() => buildSvgPoints(220, 160, 24), [buildSvgPoints]);
  const fullSvg = useMemo(() => buildSvgPoints(600, 380, 64), [buildSvgPoints]);

  // Compute AR projection of placed walls, trail points, active line & corner pins
  const arOverlay = useMemo(() => {
    const pose = {
      pos: observerPos,
      yawDeg: cameraYawDeg,
      pitchDeg: livePitchDeg,
      viewW: viewport.width,
      viewH: viewport.height,
    };

    const wallSegments: Array<{
      index: number;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      midX: number;
      midY: number;
      label: string;
    }> = [];

    for (let i = 0; i < plan.vertices.length - 1; i++) {
      const seg = projectFloorSegment(plan.vertices[i], plan.vertices[i + 1], pose);
      if (seg) {
        wallSegments.push({
          index: i,
          ...seg,
          label: `${Math.hypot(
            plan.vertices[i + 1].x - plan.vertices[i].x,
            plan.vertices[i + 1].y - plan.vertices[i].y,
          ).toFixed(1)}m`,
        });
      }
    }
    if (plan.isClosed && plan.vertices.length >= 3) {
      const last = plan.vertices[plan.vertices.length - 1];
      const first = plan.vertices[0];
      const seg = projectFloorSegment(last, first, pose);
      if (seg) {
        wallSegments.push({
          index: plan.vertices.length - 1,
          ...seg,
          label: `${Math.hypot(first.x - last.x, first.y - last.y).toFixed(1)}m`,
        });
      }
    }

    // Active walking line from last placed corner to look-ahead cursor dot on the floor
    let activeSegment: { x1: number; y1: number; x2: number; y2: number; midX: number; midY: number } | null = null;
    let cursorDot: { sx: number; sy: number; scale: number } | null = null;
    if (isWalking && plan.vertices.length > 0) {
      const anchor = plan.vertices[plan.vertices.length - 1];
      const rad = (effectiveAngleDeg * Math.PI) / 180;
      const aheadPt: Point2D = {
        x: observerPos.x + Math.cos(rad) * 1.4,
        y: observerPos.y + Math.sin(rad) * 1.4,
      };
      activeSegment = projectFloorSegment(anchor, aheadPt, pose);
      const projAhead = projectFloorPoint(aheadPt, pose);
      if (projAhead.onScreen) {
        cursorDot = { sx: projAhead.sx, sy: projAhead.sy, scale: projAhead.scale };
      }
    }

    // Projected breadcrumb trail dots dropped automatically as the user walks
    const trailDots: Array<{ key: string; sx: number; sy: number; r: number }> = [];
    trailPoints.forEach((tp, idx) => {
      const proj = projectFloorPoint(tp, pose);
      if (!proj.onScreen || proj.horizontalDist < 0.35) return;
      trailDots.push({
        key: `trail-${idx}`,
        sx: proj.sx,
        sy: proj.sy,
        r: Math.max(3, 5.5 * proj.scale),
      });
    });

    // Placed corner pins (on-screen 3D projection, near-standing anchor, or edge indicator)
    const onScreenPins: Array<{
      idx: number;
      label: string;
      sx: number;
      sy: number;
      distM: number;
      scale: number;
      isStandingHere: boolean;
    }> = [];
    const edgePins: Array<{
      idx: number;
      label: string;
      side: 'left' | 'right';
      distM: number;
      y: number;
    }> = [];

    plan.vertices.forEach((pt, idx) => {
      const proj = projectFloorPoint(pt, pose);
      const isLatestStanding = idx === plan.vertices.length - 1 && proj.horizontalDist < 0.55;

      if (isLatestStanding) {
        // Pin sits cleanly in lower-center view right when the user marks the spot
        onScreenPins.push({
          idx,
          label: vertexLabel(idx),
          sx: viewport.width / 2,
          sy: viewport.height * 0.54,
          distM: proj.horizontalDist,
          scale: 1,
          isStandingHere: true,
        });
        return;
      }

      if (proj.onScreen && proj.horizontalDist >= 0.45) {
        onScreenPins.push({
          idx,
          label: vertexLabel(idx),
          sx: clampNumber(proj.sx, 28, viewport.width - 28),
          sy: clampNumber(proj.sy, 80, viewport.height - 190),
          distM: proj.horizontalDist,
          scale: proj.scale,
          isStandingHere: false,
        });
      } else if (proj.horizontalDist >= 0.45) {
        const rel = normalizeSignedDegrees(proj.relBearingDeg);
        const side: 'left' | 'right' = rel < 0 ? 'left' : 'right';
        edgePins.push({
          idx,
          label: vertexLabel(idx),
          side,
          distM: proj.horizontalDist,
          y: clampNumber(viewport.height * 0.44 + (idx % 3) * 38, 120, viewport.height - 230),
        });
      }
    });

    return { wallSegments, activeSegment, cursorDot, trailDots, onScreenPins, edgePins };
  }, [
    observerPos,
    cameraYawDeg,
    livePitchDeg,
    viewport.width,
    viewport.height,
    plan.vertices,
    plan.isClosed,
    isWalking,
    effectiveAngleDeg,
    trailPoints,
  ]);

  const handleCameraPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hasOrientationData || !hasStarted) return;
    dragStartRef.current = { x: e.clientX, yaw: manualYawOffsetDeg };
  };

  const handleCameraPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || hasOrientationData) return;
    const dx = e.clientX - dragStartRef.current.x;
    setManualYawOffsetDeg(dragStartRef.current.yaw - dx * 0.25);
  };

  const handleCameraPointerUp = () => {
    dragStartRef.current = null;
  };

  return (
    <main
      ref={containerRef}
      className="relative flex-1 flex flex-col min-h-[calc(100dvh-108px)] bg-[#111111] overflow-hidden touch-pan-y"
    >
      {/* Live Camera Background Layer */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
          cameraReady ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Dark subtle fallback backdrop when no camera */}
      {!cameraReady ? (
        <div className="absolute inset-0 bg-gradient-to-b from-[#171717] via-[#262626] to-[#111111] flex items-center justify-center pointer-events-none">
          {cameraUnavailable ? (
            <div className="text-center px-6 -mt-20 space-y-1.5 opacity-65">
              <CameraOff className="w-8 h-8 text-white mx-auto" />
              <p className="text-xs text-white/80">Sin cámara</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Touch-pan drag layer when no compass sensor is active */}
      <div
        onPointerDown={handleCameraPointerDown}
        onPointerMove={handleCameraPointerMove}
        onPointerUp={handleCameraPointerUp}
        onPointerCancel={handleCameraPointerUp}
        className="absolute inset-0 z-[2]"
      />

      {/* Measured scrim for crisp overlay legibility */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[3] bg-gradient-to-b from-black/45 via-transparent to-black/75"
      />

      {/* Live AR On-Screen Point Markers & Movement Trail Overlay */}
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        className="pointer-events-none absolute inset-0 z-[4] w-full h-full"
      >
        {/* Completed wall segments projected on floor */}
        {arOverlay.wallSegments.map((seg) => (
          <g key={`ar-wall-${seg.index}`}>
            <line
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke="#FFFFFF"
              strokeWidth="4"
              strokeOpacity="0.92"
              strokeLinecap="round"
            />
            <line
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke="#FF5A1F"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Active walking line extending live as you move */}
        {arOverlay.activeSegment ? (
          <line
            x1={arOverlay.activeSegment.x1}
            y1={arOverlay.activeSegment.y1}
            x2={arOverlay.activeSegment.x2}
            y2={arOverlay.activeSegment.y2}
            stroke="#FF5A1F"
            strokeWidth="3"
            strokeDasharray="8 6"
            strokeOpacity="0.9"
            strokeLinecap="round"
          />
        ) : null}

        {/* Breadcrumb dots dropped automatically while moving */}
        {arOverlay.trailDots.map((dot) => (
          <g key={dot.key}>
            <circle
              cx={dot.sx}
              cy={dot.sy}
              r={dot.r + 3}
              fill="#FF5A1F"
              fillOpacity="0.28"
            />
            <circle
              cx={dot.sx}
              cy={dot.sy}
              r={dot.r}
              fill="#FFFFFF"
              stroke="#FF5A1F"
              strokeWidth="2"
            />
          </g>
        ))}

        {/* Live forward moving target dot on floor */}
        {arOverlay.cursorDot ? (
          <g>
            <circle
              cx={arOverlay.cursorDot.sx}
              cy={arOverlay.cursorDot.sy}
              r={12 * arOverlay.cursorDot.scale}
              fill="#FF5A1F"
              fillOpacity="0.25"
              stroke="#FF5A1F"
              strokeWidth="2"
            />
            <circle
              cx={arOverlay.cursorDot.sx}
              cy={arOverlay.cursorDot.sy}
              r={4.5}
              fill="#FF5A1F"
              stroke="#FFFFFF"
              strokeWidth="2"
            />
          </g>
        ) : null}

        {/* Placed corner pins projected live on screen */}
        {arOverlay.onScreenPins.map((pin) => {
          const isDropped = lastDroppedIdx === pin.idx;
          const r = pin.isStandingHere ? 16 : clampNumber(14 * pin.scale, 10, 17);
          return (
            <g key={`ar-pin-${pin.idx}`} transform={`translate(${pin.sx}, ${pin.sy})`}>
              {isDropped || pin.isStandingHere ? (
                <circle
                  r={r + 10}
                  fill="#FF5A1F"
                  fillOpacity={isDropped ? '0.45' : '0.25'}
                >
                  {isDropped ? (
                    <animate
                      attributeName="r"
                      from={String(r + 2)}
                      to={String(r + 26)}
                      dur="0.7s"
                      repeatCount="1"
                    />
                  ) : null}
                  {isDropped ? (
                    <animate
                      attributeName="fill-opacity"
                      from="0.65"
                      to="0"
                      dur="0.7s"
                      repeatCount="1"
                    />
                  ) : null}
                </circle>
              ) : null}
              <circle
                r={r}
                fill={pin.idx === 0 ? '#FF5A1F' : '#111111'}
                stroke="#FFFFFF"
                strokeWidth="2.5"
              />
              <text
                y="1"
                textAnchor="middle"
                dominantBaseline="middle"
                fill="#FFFFFF"
                fontSize={Math.max(10, Math.round(r * 0.82))}
                fontWeight="700"
              >
                {pin.label}
              </text>
              {!pin.isStandingHere ? (
                <g transform={`translate(0, ${r + 13})`}>
                  <rect
                    x="-22"
                    y="-9"
                    width="44"
                    height="18"
                    rx="6"
                    fill="rgba(17,17,17,0.78)"
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth="1"
                  />
                  <text
                    y="0.5"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="#FFFFFF"
                    fontSize="10"
                    fontWeight="700"
                    fontFamily="'IBM Plex Mono', monospace"
                  >
                    {pin.distM.toFixed(1)}m
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>

      {/* Off-screen edge indicators so you never lose track of placed corners */}
      {arOverlay.edgePins.map((ep) => (
        <div
          key={`edge-${ep.idx}`}
          aria-hidden="true"
          style={{ top: `${ep.y}px` }}
          className={`pointer-events-none absolute z-[5] px-2.5 py-1 rounded-full bg-[#111111]/85 border border-white/30 text-white text-[11px] font-mono font-bold flex items-center gap-1 shadow-md ${
            ep.side === 'left' ? 'left-2' : 'right-2'
          }`}
        >
          {ep.side === 'left' ? <span className="text-[#FF5A1F]">←</span> : null}
          <span>{ep.label}</span>
          <span className="text-white/70">{ep.distM.toFixed(1)}m</span>
          {ep.side === 'right' ? <span className="text-[#FF5A1F]">→</span> : null}
        </div>
      ))}

      {/* Subtle Center Crosshair Reticle to aim at the next corner */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[4] flex items-center justify-center -translate-y-12"
      >
        <div className="relative w-12 h-12">
          <span className="absolute top-1/2 left-0 right-0 h-[1.5px] -translate-y-1/2 bg-white/75 rounded-full shadow-sm" />
          <span className="absolute left-1/2 top-0 bottom-0 w-[1.5px] -translate-x-1/2 bg-white/75 rounded-full shadow-sm" />
          <span className="absolute top-1/2 left-1/2 w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#FF5A1F] bg-transparent" />
        </div>
      </div>

      {/* Top-Right Compact Mini 2D Floor Plan */}
      <div className="relative z-10 flex items-start justify-end p-3 sm:p-4">
        <button
          type="button"
          onClick={() => setIsPlanExpanded(true)}
          aria-label="Ampliar y editar plano 2D"
          className="relative w-[104px] sm:w-[132px] rounded-xl bg-white/90 backdrop-blur-md border border-white/70 shadow-lg overflow-hidden text-left cursor-pointer active:scale-[0.98] transition-transform shrink-0"
        >
          <div className="px-2 py-1 flex items-center justify-between border-b border-slate-200/80">
            <span className="text-[9px] font-bold text-[#111111] tabular-nums truncate">
              {plan.isClosed
                ? `${metrics.areaSqM.toFixed(1)} m²`
                : `${plan.vertices.length} ptos`}
            </span>
            <Maximize2 className="w-2.5 h-2.5 text-slate-500 shrink-0" />
          </div>

          <div className="aspect-[220/160] w-full">
            <svg viewBox="0 0 220 160" className="w-full h-full block">
              {plan.isClosed && miniSvg.mapped.length >= 3 ? (
                <polygon
                  points={miniSvg.mapped.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="rgba(10, 25, 47, 0.08)"
                />
              ) : null}

              {metrics.walls.map((wall) => {
                const a = miniSvg.mapped[wall.index];
                const b = miniSvg.mapped[(wall.index + 1) % miniSvg.mapped.length];
                if (!a || !b) return null;
                return (
                  <g key={`mini-w-${wall.index}`}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke="#0A192F"
                      strokeWidth="3"
                      strokeLinecap="round"
                    />
                    <text
                      x={(a.x + b.x) / 2}
                      y={(a.y + b.y) / 2 - 5}
                      textAnchor="middle"
                      fill="#0A192F"
                      fontSize="9"
                      fontWeight="700"
                      fontFamily="'IBM Plex Mono', monospace"
                    >
                      {wall.lengthM.toFixed(1)}m
                    </text>
                  </g>
                );
              })}

              {isWalking && miniSvg.mapped.length > 0 && miniSvg.liveMapped ? (
                <line
                  x1={miniSvg.mapped[miniSvg.mapped.length - 1].x}
                  y1={miniSvg.mapped[miniSvg.mapped.length - 1].y}
                  x2={miniSvg.liveMapped.x}
                  y2={miniSvg.liveMapped.y}
                  stroke="#FF5A1F"
                  strokeWidth="3"
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
              ) : null}

              {miniSvg.mapped.map((pt, idx) => (
                <circle
                  key={`mini-v-${idx}`}
                  cx={pt.x}
                  cy={pt.y}
                  r="5.5"
                  fill={idx === 0 ? '#FF5A1F' : '#111111'}
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
              ))}

              {isWalking && miniSvg.liveMapped ? (
                <circle
                  cx={miniSvg.liveMapped.x}
                  cy={miniSvg.liveMapped.y}
                  r="4"
                  fill="#FFFFFF"
                  stroke="#FF5A1F"
                  strokeWidth="2"
                />
              ) : null}

              {!hasStarted ? (
                <text
                  x="110"
                  y="82"
                  textAnchor="middle"
                  fill="#64748B"
                  fontSize="11"
                  fontWeight="600"
                >
                  Mini plano 2D
                </text>
              ) : null}
            </svg>
          </div>
        </button>
      </div>

      {/* Spacer pushes controls to natural thumb zone */}
      <div className="flex-1" />

      {/* Bottom Translucent Measurement Controls */}
      <section className="relative z-10 px-3 sm:px-4 pt-3 pb-safe bg-gradient-to-t from-[#111111] via-[#111111]/95 to-transparent space-y-2.5">
        <div className="max-w-xl mx-auto space-y-2.5">
          {/* Live distance + direction readout */}
          {isWalking ? (
            <div className="flex items-center justify-between gap-2 bg-black/50 backdrop-blur-md border border-white/15 rounded-2xl px-4 py-2.5 text-white">
              <div className="flex items-baseline gap-2">
                <span className="font-mono text-2xl sm:text-3xl font-bold tabular-nums">
                  {liveDistanceM.toFixed(1)}
                  <span className="text-sm text-white/70 ml-1">m</span>
                </span>
                <span className="text-xs text-white/65 tabular-nums">
                  ({vertexLabel(plan.vertices.length - 1)}→{vertexLabel(plan.vertices.length)})
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs text-white/80 tabular-nums">
                <span className="flex items-center gap-1">
                  <Footprints className="w-3.5 h-3.5" />
                  {liveSteps}
                </span>
                <span className="font-mono">
                  {Math.round(effectiveAngleDeg)}°
                </span>
              </div>
            </div>
          ) : null}

          {/* Primary Action Buttons */}
          {!hasStarted ? (
            <button
              type="button"
              onClick={handleStartPointA}
              className="w-full min-h-[54px] px-5 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer"
            >
              <MapPin className="w-5 h-5" />
              <span>Marcar Punto A</span>
            </button>
          ) : !plan.isClosed ? (
            <button
              type="button"
              onClick={handleMarkCorner}
              className="w-full min-h-[54px] px-5 rounded-xl bg-white hover:bg-slate-100 text-[#111111] text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer"
            >
              <MapPin className="w-5 h-5 shrink-0" />
              <span>
                Marcar Esquina ({vertexLabel(plan.vertices.length)})
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleContinueToVideo}
              className="w-full min-h-[52px] px-5 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <span>Siguiente: Video</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}

          {/* Secondary Compact Controls Row */}
          <div className="flex items-center justify-between gap-2 text-xs text-white/80">
            <div className="flex items-center gap-1.5">
              {hasStarted ? (
                <>
                  <button
                    type="button"
                    onClick={handleUndo}
                    className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Deshacer</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    aria-label="Reiniciar medición"
                    className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-red-500/40 text-white font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Reiniciar</span>
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-1.5 bg-white/10 rounded-xl px-2 min-h-[44px]">
                  <span className="text-[11px] text-white/75 pl-1">Zancada:</span>
                  <button
                    type="button"
                    onClick={() => handleAdjustStride(-0.02)}
                    aria-label="Reducir zancada"
                    className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {plan.strideLengthM.toFixed(2)}m
                  </span>
                  <button
                    type="button"
                    onClick={() => handleAdjustStride(0.02)}
                    aria-label="Aumentar zancada"
                    className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {!plan.isClosed ? (
              <button
                type="button"
                onClick={handleContinueToVideo}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Siguiente: Video</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      </section>

      {/* Expanded Interactive 2D Plan Modal (Edit walls + Snap toggle) */}
      {isPlanExpanded ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Plano 2D editable"
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div className="w-full max-w-2xl max-h-[92dvh] bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-[#0A192F] truncate">
                  Plano 2D — {config.name.trim() || 'Espacio'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsPlanExpanded(false)}
                aria-label="Cerrar plano ampliado"
                className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 text-[#0A192F] flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {/* Snap 90° Switch */}
              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                <span className="text-sm font-semibold text-[#0A192F]">
                  Esquinas a 90°
                </span>
                <input
                  type="checkbox"
                  checked={plan.snapTo90}
                  onChange={handleToggleSnapTo90}
                  className="w-5 h-5 accent-[#0A192F] shrink-0 cursor-pointer"
                />
              </label>

              {/* Full Interactive SVG Plan */}
              <div className="rounded-xl border border-slate-200 bg-white overflow-hidden aspect-[600/380]">
                <svg viewBox="0 0 600 380" className="w-full h-full block">
                  <defs>
                    <pattern
                      id="lopez-full-grid"
                      width="30"
                      height="30"
                      patternUnits="userSpaceOnUse"
                    >
                      <path
                        d="M 30 0 L 0 0 0 30"
                        fill="none"
                        stroke="#F1F5F9"
                        strokeWidth="1"
                      />
                    </pattern>
                  </defs>
                  <rect width="600" height="380" fill="url(#lopez-full-grid)" />

                  {plan.isClosed && fullSvg.mapped.length >= 3 ? (
                    <polygon
                      points={fullSvg.mapped.map((p) => `${p.x},${p.y}`).join(' ')}
                      fill="rgba(10, 25, 47, 0.055)"
                    />
                  ) : null}

                  {metrics.walls.map((wall) => {
                    const a = fullSvg.mapped[wall.index];
                    const b = fullSvg.mapped[(wall.index + 1) % fullSvg.mapped.length];
                    if (!a || !b) return null;
                    const midX = (a.x + b.x) / 2;
                    const midY = (a.y + b.y) / 2;
                    const isSelected = editingWallIndex === wall.index;

                    return (
                      <g
                        key={`full-w-${wall.index}`}
                        onClick={() => handleOpenWallEdit(wall.index, wall.lengthM)}
                        className="cursor-pointer"
                      >
                        <line
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke="transparent"
                          strokeWidth="26"
                        />
                        <line
                          x1={a.x}
                          y1={a.y}
                          x2={b.x}
                          y2={b.y}
                          stroke={isSelected ? '#2563EB' : '#0A192F'}
                          strokeWidth={isSelected ? '6' : '4.5'}
                          strokeLinecap="round"
                        />
                        <g transform={`translate(${midX}, ${midY})`}>
                          <rect
                            x="-36"
                            y="-13"
                            width="72"
                            height="26"
                            rx="7"
                            fill={isSelected ? '#0A192F' : '#FFFFFF'}
                            stroke={wall.manualOverride ? '#16A34A' : '#0A192F'}
                            strokeWidth="1.5"
                          />
                          <text
                            x="0"
                            y="1"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            fill={isSelected ? '#FFFFFF' : '#0A192F'}
                            fontSize="11.5"
                            fontWeight="600"
                            fontFamily="'IBM Plex Mono', monospace"
                          >
                            {wall.lengthM.toFixed(2)} m
                          </text>
                        </g>
                      </g>
                    );
                  })}

                  {fullSvg.mapped.map((pt, idx) => (
                    <g key={`full-v-${idx}`}>
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r="13"
                        fill={idx === 0 ? '#22C55E' : '#0A192F'}
                        stroke="#FFFFFF"
                        strokeWidth="3"
                      />
                      <text
                        x={pt.x}
                        y={pt.y + 1}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fill={idx === 0 ? '#052E16' : '#FFFFFF'}
                        fontSize="11"
                        fontWeight="700"
                      >
                        {vertexLabel(idx)}
                      </text>
                    </g>
                  ))}

                  {plan.isClosed && fullSvg.mapped.length >= 3 ? (
                    <text
                      x={
                        fullSvg.mapped.reduce((s, p) => s + p.x, 0) /
                        fullSvg.mapped.length
                      }
                      y={
                        fullSvg.mapped.reduce((s, p) => s + p.y, 0) /
                        fullSvg.mapped.length
                      }
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#0A192F"
                      fontSize="20"
                      fontWeight="700"
                    >
                      {metrics.areaSqM.toFixed(2)} m²
                    </text>
                  ) : null}
                </svg>
              </div>

              {/* Manual Wall Editor */}
              {editingWallIndex !== null ? (
                <form
                  onSubmit={handleSaveWallEdit}
                  className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center gap-2"
                >
                  <span className="text-xs font-bold text-[#0A192F] whitespace-nowrap">
                    Pared {metrics.walls[editingWallIndex]?.fromLabel}-
                    {metrics.walls[editingWallIndex]?.toLabel}
                  </span>
                  <div className="relative flex-1 min-w-0">
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.1"
                      value={editWallInput}
                      onChange={(e) => setEditWallInput(e.target.value)}
                      className="w-full min-h-[44px] pl-3 pr-8 rounded-xl border border-slate-300 bg-white font-mono text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#0A192F]"
                      autoFocus
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                      m
                    </span>
                  </div>
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl bg-[#0A192F] text-white text-xs font-semibold cursor-pointer"
                  >
                    Guardar
                  </button>
                </form>
              ) : null}

              {/* Metrics Strip */}
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] text-slate-500">Ancho</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#0A192F] tabular-nums">
                    {metrics.widthM.toFixed(2)}m
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] text-slate-500">Largo</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#0A192F] tabular-nums">
                    {metrics.lengthM.toFixed(2)}m
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] text-slate-500">Perímetro</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#0A192F] tabular-nums">
                    {metrics.perimeterM.toFixed(2)}m
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="block text-[10px] text-slate-500">Área</span>
                  <span className="font-mono text-xs sm:text-sm font-bold text-[#0A192F] tabular-nums">
                    {plan.isClosed ? `${metrics.areaSqM.toFixed(2)}m²` : '—'}
                  </span>
                </div>
              </div>

              {/* Per-floor zones & reference metadata */}
              <div className="pt-3 border-t border-slate-200 space-y-4">
                <FloorZonesManager
                  floorNumber={floorNumber}
                  zones={zones}
                  onChangeZones={onChangeZones}
                  compact
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                  <div className="space-y-1">
                    <label
                      htmlFor={`floor-name-${floorNumber}`}
                      className="block text-xs font-semibold text-[#0A192F]"
                    >
                      Nombre del nivel
                    </label>
                    <input
                      id={`floor-name-${floorNumber}`}
                      type="text"
                      value={floorName}
                      onChange={(e) => onUpdateFloorMeta({ name: e.target.value })}
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-[#0A192F] focus:outline-none focus:border-[#0A192F]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label
                        htmlFor={`floor-ceiling-${floorNumber}`}
                        className="block text-xs font-semibold text-[#0A192F]"
                      >
                        Techo (m)
                      </label>
                      <input
                        id={`floor-ceiling-${floorNumber}`}
                        type="number"
                        inputMode="decimal"
                        step="0.05"
                        min="1.5"
                        max="15"
                        value={ceilingHeightM}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          if (Number.isFinite(val) && val >= 1.5 && val <= 15) {
                            onUpdateFloorMeta({ ceilingHeightM: val });
                          }
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white font-mono text-sm font-semibold text-[#0A192F] focus:outline-none focus:border-[#0A192F]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`floor-tile-${floorNumber}`}
                        className="block text-xs font-semibold text-[#0A192F]"
                      >
                        Loseta (m)
                      </label>
                      <input
                        id={`floor-tile-${floorNumber}`}
                        type="number"
                        inputMode="decimal"
                        step="0.05"
                        min="0"
                        max="5"
                        value={referenceTileM ?? ''}
                        placeholder="0.60"
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (!raw) {
                            onUpdateFloorMeta({ referenceTileM: null });
                            return;
                          }
                          const val = parseFloat(raw);
                          if (Number.isFinite(val) && val > 0) {
                            onUpdateFloorMeta({ referenceTileM: val });
                          }
                        }}
                        className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white font-mono text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#0A192F]"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor={`floor-anchor-${floorNumber}`}
                    className="block text-xs font-semibold text-[#0A192F]"
                  >
                    Anclaje / escalera
                  </label>
                  <input
                    id={`floor-anchor-${floorNumber}`}
                    type="text"
                    value={anchorNote}
                    onChange={(e) => onUpdateFloorMeta({ anchorNote: e.target.value })}
                    placeholder="Ej. Hueco de escalera en pared norte"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-sm text-[#0A192F] placeholder:text-slate-400 focus:outline-none focus:border-[#0A192F]"
                  />
                </div>
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlanExpanded(false)}
                className="flex-1 min-h-[46px] rounded-xl border border-slate-300 text-sm font-semibold text-[#0A192F] hover:bg-slate-50 cursor-pointer"
              >
                Seguir midiendo
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlanExpanded(false);
                  handleContinueToVideo();
                }}
                className="flex-1 min-h-[46px] rounded-xl bg-[#0A192F] text-white text-sm font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>Siguiente: Video</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
};
