import { FloorPlanData, FloorPlanMetrics, Point2D, ProjectConfig, WallSegmentMeta } from '../types';

export const DEFAULT_STRIDE_M = 0.72;
export const DEFAULT_CEILING_HEIGHT_M = 2.7;

export function vertexLabel(index: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (index < alphabet.length) return alphabet[index];
  return `P${index + 1}`;
}

export function distanceBetween(a: Point2D, b: Point2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeFloorPlanMetrics(plan: FloorPlanData): FloorPlanMetrics {
  const { vertices, isClosed, manualWallOverrides } = plan;
  const walls: WallSegmentMeta[] = [];

  if (vertices.length >= 2) {
    const segCount = isClosed && vertices.length >= 3 ? vertices.length : vertices.length - 1;
    for (let i = 0; i < segCount; i += 1) {
      const nextIdx = (i + 1) % vertices.length;
      const computedLen = distanceBetween(vertices[i], vertices[nextIdx]);
      const override = manualWallOverrides[i];
      const hasOverride = typeof override === 'number' && Number.isFinite(override) && override > 0;
      walls.push({
        index: i,
        fromLabel: vertexLabel(i),
        toLabel: vertexLabel(nextIdx),
        lengthM: round2(hasOverride ? override : computedLen),
        manualOverride: hasOverride,
      });
    }
  }

  let widthM = 0;
  let lengthM = 0;
  if (vertices.length >= 2) {
    const xs = vertices.map((v) => v.x);
    const ys = vertices.map((v) => v.y);
    widthM = round2(Math.max(...xs) - Math.min(...xs));
    lengthM = round2(Math.max(...ys) - Math.min(...ys));
  }

  const perimeterM = round2(walls.reduce((sum, w) => sum + w.lengthM, 0));

  let areaSqM = 0;
  if (isClosed && vertices.length >= 3) {
    // Shoelace formula
    let sum = 0;
    for (let i = 0; i < vertices.length; i += 1) {
      const curr = vertices[i];
      const next = vertices[(i + 1) % vertices.length];
      sum += curr.x * next.y - next.x * curr.y;
    }
    areaSqM = round2(Math.abs(sum) / 2);
  }

  return { walls, widthM, lengthM, perimeterM, areaSqM };
}

/**
 * Adjusts a wall segment's length to newLengthM by translating subsequent vertices
 * along that wall's direction vector, preserving angles and exact wall lengths.
 */
export function applyManualWallLength(
  plan: FloorPlanData,
  wallIndex: number,
  newLengthM: number,
): FloorPlanData {
  const safeLen = Math.max(0.1, round2(newLengthM));
  const nextOverrides = { ...plan.manualWallOverrides, [wallIndex]: safeLen };
  const vertices = plan.vertices.map((p) => ({ ...p }));

  const n = vertices.length;
  if (n < 2 || wallIndex < 0 || wallIndex >= (plan.isClosed ? n : n - 1)) {
    return { ...plan, manualWallOverrides: nextOverrides, updatedAt: Date.now() };
  }

  const a = vertices[wallIndex];
  const nextIdx = (wallIndex + 1) % n;
  const b = vertices[nextIdx];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const currentLen = Math.hypot(dx, dy);

  if (currentLen > 0.001) {
    const ux = dx / currentLen;
    const uy = dy / currentLen;
    const deltaX = ux * (safeLen - currentLen);
    const deltaY = uy * (safeLen - currentLen);

    if (plan.isClosed && nextIdx === 0) {
      // Closing edge: pull current vertex instead of moving origin A
      vertices[wallIndex] = {
        x: round2(a.x - deltaX),
        y: round2(a.y - deltaY),
      };
    } else {
      for (let i = nextIdx; i < n; i += 1) {
        vertices[i] = {
          x: round2(vertices[i].x + deltaX),
          y: round2(vertices[i].y + deltaY),
        };
      }
    }
  }

  return {
    ...plan,
    vertices,
    manualWallOverrides: nextOverrides,
    updatedAt: Date.now(),
  };
}

export function normalizeDegrees(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function snapAngleTo90(deg: number): number {
  return (Math.round(deg / 90) * 90 + 360) % 360;
}

/**
 * Gently closes the polygon when closing space.
 * When snapTo90 is enabled, projects the last vertex onto the orthogonal axis
 * through vertex A so the closing wall meets A cleanly at 90° without distorting earlier walls.
 */
export function closeFloorPlanCleanly(plan: FloorPlanData): FloorPlanData {
  const n = plan.vertices.length;
  if (n < 3) {
    return { ...plan, isClosed: true, updatedAt: Date.now() };
  }

  const vertices = plan.vertices.map((p) => ({ ...p }));
  if (plan.snapTo90) {
    const start = vertices[0];
    const prev = vertices[n - 2];
    const last = vertices[n - 1];
    const segDx = Math.abs(last.x - prev.x);
    const segDy = Math.abs(last.y - prev.y);

    // If the last drawn wall is mostly horizontal, align last.x with start.x so closing wall is vertical
    // Otherwise align last.y with start.y so closing wall is horizontal.
    if (segDx >= segDy) {
      const candidateX = start.x;
      // Avoid collapsing the last wall to zero length
      if (Math.abs(candidateX - prev.x) > 0.25) {
        vertices[n - 1] = { x: round2(candidateX), y: round2(last.y) };
      }
    } else {
      const candidateY = start.y;
      if (Math.abs(candidateY - prev.y) > 0.25) {
        vertices[n - 1] = { x: round2(last.x), y: round2(candidateY) };
      }
    }

    // If this creates a near-collinear corner on the closing edge for a 4-wall room, keep clean right angles
    const finalLen = distanceBetween(vertices[n - 1], start);
    if (finalLen < 0.08 && n > 3) {
      vertices.pop();
    }
  }

  return {
    ...plan,
    vertices,
    isClosed: true,
    updatedAt: Date.now(),
  };
}

export function normalizeVerticesOrigin(vertices: Point2D[]): Point2D[] {
  if (vertices.length === 0) return [];
  const minX = Math.min(...vertices.map((v) => v.x));
  const minY = Math.min(...vertices.map((v) => v.y));
  return vertices.map((v) => ({
    x: round2(v.x - minX),
    y: round2(v.y - minY),
  }));
}

export interface FloorExportMeta {
  floorNumber?: number;
  floorName?: string;
  referenceTileM?: number | null;
  anchorNote?: string;
  ceilingHeightM?: number;
}

export function buildDimensionsJson(
  config: ProjectConfig,
  plan: FloorPlanData,
  floorMeta?: FloorExportMeta,
): Record<string, unknown> {
  const metrics = computeFloorPlanMetrics(plan);
  const normalized = normalizeVerticesOrigin(plan.vertices);
  const verticesWithLabels = normalized.map((p, idx) => ({
    label: vertexLabel(idx),
    x: p.x,
    y: p.y,
    unit: 'meters',
  }));
  const ceilingHeightM = round2(
    floorMeta?.ceilingHeightM || config.ceilingHeightM || DEFAULT_CEILING_HEIGHT_M,
  );

  return {
    app: 'Lopez Capture',
    spaceName: floorMeta?.floorName || config.name.trim() || 'Espacio sin nombre',
    ...(floorMeta?.floorNumber ? { floorNumber: floorMeta.floorNumber } : {}),
    captureScope: config.captureScope,
    spaceType: config.spaceType,
    zones: config.zones.map((z) => z.trim()).filter(Boolean),
    unit: 'meters',
    scale: '1 unidad = 1 metro',
    isClosed: plan.isClosed,
    orthogonalized90: plan.snapTo90,
    ceilingHeightM,
    referenceTileM:
      typeof floorMeta?.referenceTileM === 'number' && floorMeta.referenceTileM > 0
        ? round2(floorMeta.referenceTileM)
        : null,
    anchorNote: floorMeta?.anchorNote || '',
    strideLengthM: round2(plan.strideLengthM || DEFAULT_STRIDE_M),
    boundingBox: {
      widthM: metrics.widthM,
      lengthM: metrics.lengthM,
    },
    perimeterM: metrics.perimeterM,
    areaSqM: metrics.areaSqM,
    vertices: verticesWithLabels,
    walls: metrics.walls.map((w) => ({
      id: `${w.fromLabel}-${w.toLabel}`,
      from: w.fromLabel,
      to: w.toLabel,
      lengthM: w.lengthM,
      manualOverride: w.manualOverride,
    })),
    cornerTimestamps: plan.cornerTimestamps || [],
    updatedAt: new Date(plan.updatedAt || Date.now()).toISOString(),
  };
}

/**
 * Renders a crisp, high-resolution architectural 2D floor plan PNG (1600x1200)
 * ready for bundling inside the export .zip (e.g. piso-1-plano-2d.png).
 */
export async function renderFloorPlanPngBlob(
  config: ProjectConfig,
  plan: FloorPlanData,
  floorMeta?: FloorExportMeta,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const width = 1600;
  const height = 1200;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo generar el lienzo 2D.');
  }

  const metrics = computeFloorPlanMetrics(plan);
  const verts = plan.vertices;
  const ceilingHeightM = round2(
    floorMeta?.ceilingHeightM || config.ceilingHeightM || DEFAULT_CEILING_HEIGHT_M,
  );

  // Clean architectural white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle background grid
  ctx.strokeStyle = '#F1F5F9';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= width; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 0; gy <= height; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Title Header
  ctx.fillStyle = '#0A192F';
  ctx.font = 'bold 40px "Plus Jakarta Sans", system-ui, sans-serif';
  const baseTitle = config.name.trim() || 'Plano 2D — Lopez Capture';
  const fullTitle = floorMeta?.floorName ? `${baseTitle} — ${floorMeta.floorName}` : baseTitle;
  ctx.fillText(fullTitle, 72, 92);

  ctx.fillStyle = '#475569';
  ctx.font = '500 22px "IBM Plex Mono", ui-monospace, monospace';
  const scopeLabel =
    config.captureScope === 'aislado' ? 'ESPACIO AISLADO' : 'CONSTRUCCIÓN COMPLETA';
  const tilePart =
    typeof floorMeta?.referenceTileM === 'number' && floorMeta.referenceTileM > 0
      ? `  ·  LOSETA ${round2(floorMeta.referenceTileM)}m`
      : '';
  ctx.fillText(
    `${scopeLabel}  ·  ESCALA 1m  ·  ALTURA TECHO ${ceilingHeightM}m${tilePart}`,
    72,
    132,
  );

  // Divider line
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 160);
  ctx.lineTo(width - 72, 160);
  ctx.stroke();

  if (verts.length < 2) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 30px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Sin mediciones registradas todavía.', width / 2, height / 2);
  } else {
    // Fit bounding box into drawing viewport
    const padLeft = 140;
    const padRight = 140;
    const padTop = 230;
    const padBottom = 190;
    const drawW = width - padLeft - padRight;
    const drawH = height - padTop - padBottom;

    const minX = Math.min(...verts.map((v) => v.x));
    const maxX = Math.max(...verts.map((v) => v.x));
    const minY = Math.min(...verts.map((v) => v.y));
    const maxY = Math.max(...verts.map((v) => v.y));
    const spanX = Math.max(0.5, maxX - minX);
    const spanY = Math.max(0.5, maxY - minY);
    const scale = Math.min(drawW / spanX, drawH / spanY);

    const offsetX = padLeft + (drawW - spanX * scale) / 2;
    const offsetY = padTop + (drawH - spanY * scale) / 2;

    const toCanvas = (p: Point2D): Point2D => ({
      x: offsetX + (p.x - minX) * scale,
      y: offsetY + (p.y - minY) * scale,
    });

    const mapped = verts.map(toCanvas);

    // Polygon fill if closed
    if (plan.isClosed && mapped.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(mapped[0].x, mapped[0].y);
      for (let i = 1; i < mapped.length; i += 1) {
        ctx.lineTo(mapped[i].x, mapped[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(10, 25, 47, 0.055)';
      ctx.fill();
    }

    // Walls
    ctx.beginPath();
    ctx.moveTo(mapped[0].x, mapped[0].y);
    for (let i = 1; i < mapped.length; i += 1) {
      ctx.lineTo(mapped[i].x, mapped[i].y);
    }
    if (plan.isClosed && mapped.length >= 3) {
      ctx.closePath();
    }
    ctx.strokeStyle = '#0A192F';
    ctx.lineWidth = 8;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Wall measurement labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    metrics.walls.forEach((wall) => {
      const a = mapped[wall.index];
      const nextIdx = (wall.index + 1) % mapped.length;
      const b = mapped[nextIdx];
      const midX = (a.x + b.x) / 2;
      const midY = (a.y + b.y) / 2;

      const labelText = `${wall.lengthM.toFixed(2)} m`;
      ctx.font = 'bold 24px "IBM Plex Mono", ui-monospace, monospace';
      const textW = ctx.measureText(labelText).width;
      const pillW = textW + 26;
      const pillH = 40;

      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = '#0A192F';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(midX - pillW / 2, midY - pillH / 2, pillW, pillH, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0A192F';
      ctx.fillText(labelText, midX, midY + 1);
    });

    // Vertex nodes + labels
    mapped.forEach((pt, idx) => {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 20, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? '#22C55E' : '#0A192F';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = idx === 0 ? '#052E16' : '#FFFFFF';
      ctx.font = 'bold 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(vertexLabel(idx), pt.x, pt.y + 1);
    });

    // Center area readout when closed
    if (plan.isClosed && mapped.length >= 3) {
      const cx = mapped.reduce((s, p) => s + p.x, 0) / mapped.length;
      const cy = mapped.reduce((s, p) => s + p.y, 0) / mapped.length;
      ctx.fillStyle = '#0A192F';
      ctx.font = 'bold 34px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`${metrics.areaSqM.toFixed(2)} m²`, cx, cy);
    }
  }

  // Bottom Metrics Footer Bar
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, height - 126, width, 126);
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, height - 126);
  ctx.lineTo(width, height - 126);
  ctx.stroke();

  const stats = [
    { label: 'ANCHO MÁX.', value: `${metrics.widthM.toFixed(2)} m` },
    { label: 'LARGO MÁX.', value: `${metrics.lengthM.toFixed(2)} m` },
    { label: 'PERÍMETRO', value: `${metrics.perimeterM.toFixed(2)} m` },
    { label: 'ÁREA TOTAL', value: plan.isClosed ? `${metrics.areaSqM.toFixed(2)} m²` : 'Abierto' },
  ];

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  stats.forEach((stat, idx) => {
    const sx = 72 + idx * 365;
    ctx.fillStyle = '#64748B';
    ctx.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(stat.label, sx, height - 78);

    ctx.fillStyle = '#0A192F';
    ctx.font = 'bold 32px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(stat.value, sx, height - 38);
  });

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo exportar plano_2d.png'));
      },
      'image/png',
    );
  });
}
