import JSZip from 'jszip';
import {
  CapturedPhoto,
  FloorLevel,
  FloorMedia,
  PhotoSlot,
  ProjectConfig,
} from '../types';
import { formatBytes } from './image';
import {
  buildDimensionsJson,
  computeFloorPlanMetrics,
  renderFloorPlanPngBlob,
  round2,
} from './geometry';
import { generatePhotoSlots, slugifyFilename } from './slots';

export interface OrderedExportItem {
  orderIndex: number;
  filename: string;
  slot: PhotoSlot;
  photo: CapturedPhoto;
}

export function buildOrderedExportItems(
  slots: PhotoSlot[],
  photos: Record<string, CapturedPhoto>,
  floorPrefix?: string,
): OrderedExportItem[] {
  const capturedSlots = slots.filter((slot) => Boolean(photos[slot.id]));
  const padLength = Math.max(2, String(capturedSlots.length).length);
  const prefix = floorPrefix ? `${floorPrefix}-` : '';

  return capturedSlots.map((slot, index) => {
    const num = String(index + 1).padStart(padLength, '0');
    return {
      orderIndex: index + 1,
      filename: `${prefix}${num}_${slot.code}.jpg`,
      slot,
      photo: photos[slot.id],
    };
  });
}

export function getFloorPrefix(floorNumber: number): string {
  return `piso-${floorNumber}`;
}

export function getFloorVideoFilename(
  floorNumber: number,
  kind: 'walkthrough' | 'measurement',
  extension: string,
): string {
  const cleanExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'webm';
  return kind === 'measurement'
    ? `piso-${floorNumber}-video-medicion.${cleanExt}`
    : `piso-${floorNumber}-video.${cleanExt}`;
}

function buildFloorJsonEntry(
  config: ProjectConfig,
  floor: FloorLevel,
  media: FloorMedia | undefined,
) {
  const prefix = getFloorPrefix(floor.floorNumber);
  const floorConfig: ProjectConfig = {
    ...config,
    zones: floor.zones,
    ceilingHeightM: floor.ceilingHeightM,
  };
  const slots = generatePhotoSlots(floorConfig, floor.extraSlots);
  const photoItems = buildOrderedExportItems(
    slots,
    media?.photos || {},
    prefix,
  );
  const metrics = computeFloorPlanMetrics(floor.plan);
  const dims = buildDimensionsJson(floorConfig, floor.plan, {
    floorNumber: floor.floorNumber,
    floorName: floor.name,
    referenceTileM: floor.referenceTileM,
    anchorNote: floor.anchorNote,
    ceilingHeightM: floor.ceilingHeightM,
  });

  const measurementVideoFile = media?.measurementVideo
    ? getFloorVideoFilename(
        floor.floorNumber,
        'measurement',
        media.measurementVideo.extension,
      )
    : null;
  const walkthroughVideoFile = media?.walkthroughVideo
    ? getFloorVideoFilename(
        floor.floorNumber,
        'walkthrough',
        media.walkthroughVideo.extension,
      )
    : null;

  const photoFilenames = photoItems.map((p) => p.filename);
  const blueprintFile =
    floor.blueprint && floor.blueprint.trim().length > 0
      ? `${prefix}-blueprint.md`
      : null;

  const mediaFiles: string[] = [];
  if (floor.plan.vertices.length >= 2) {
    mediaFiles.push(`${prefix}-plano-2d.png`);
  }
  if (measurementVideoFile) {
    mediaFiles.push(measurementVideoFile);
  }
  if (walkthroughVideoFile) {
    mediaFiles.push(walkthroughVideoFile);
  }
  if (blueprintFile) {
    mediaFiles.push(blueprintFile);
  }
  photoFilenames.forEach((f) => mediaFiles.push(f));

  return {
    floorNumber: floor.floorNumber,
    id: floor.id,
    name: floor.name,
    status: floor.status,
    zones: [...floor.zones],
    measurements: {
      widthM: metrics.widthM,
      lengthM: metrics.lengthM,
      perimeterM: metrics.perimeterM,
      areaSqM: metrics.areaSqM,
      ceilingHeightM: round2(floor.ceilingHeightM),
      referenceTileM:
        typeof floor.referenceTileM === 'number' && floor.referenceTileM > 0
          ? round2(floor.referenceTileM)
          : null,
      isClosed: floor.plan.isClosed,
      orthogonalized90: floor.plan.snapTo90,
      vertices: dims.vertices,
      walls: dims.walls,
      cornerTimestamps: floor.plan.cornerTimestamps || [],
    },
    anchorNote: floor.anchorNote,
    videos: {
      measurement: measurementVideoFile,
      walkthrough: walkthroughVideoFile,
    },
    blueprintFile,
    photos: photoFilenames,
    mediaFiles,
  };
}

export function buildSingleFloorExportJson(
  config: ProjectConfig,
  floor: FloorLevel,
  media: FloorMedia | undefined,
) {
  return {
    propertyName: config.name.trim() || 'Propiedad sin nombre',
    captureScope: config.captureScope,
    spaceType: config.spaceType,
    unit: 'meters',
    scale: '1 unidad = 1 metro',
    exportedAt: new Date().toISOString(),
    floor: buildFloorJsonEntry(config, floor, media),
  };
}

export function buildPropertyExportJson(
  config: ProjectConfig,
  floors: FloorLevel[],
  mediaByFloor: Record<string, FloorMedia>,
  options?: { onlyCompleted?: boolean },
) {
  const selectedFloors = options?.onlyCompleted
    ? floors.filter((f) => f.status === 'completed')
    : floors;

  return {
    propertyName: config.name.trim() || 'Propiedad sin nombre',
    captureScope: config.captureScope,
    spaceType: config.spaceType,
    unit: 'meters',
    scale: '1 unidad = 1 metro',
    totalFloors: selectedFloors.length,
    createdAt: new Date().toISOString(),
    floors: selectedFloors.map((floor) =>
      buildFloorJsonEntry(config, floor, mediaByFloor[floor.id]),
    ),
  };
}

export function generateManifestText(
  config: ProjectConfig,
  floors: FloorLevel[],
  mediaByFloor: Record<string, FloorMedia>,
  singleFloorMode = false,
): string {
  const typeLabel = config.spaceType === 'casa' ? 'Casa / Inmueble' : 'Salón / Evento';
  const scopeLabel =
    config.captureScope === 'aislado' ? 'Espacio aislado' : 'Construcción completa';
  const dateStr = new Date().toLocaleString('es-ES', {
    dateStyle: 'full',
    timeStyle: 'short',
  });

  const lines: string[] = [
    '===========================================',
    singleFloorMode
      ? `LOPEZ CAPTURE — PAQUETE INDIVIDUAL PISO ${floors[0]?.floorNumber ?? 1}`
      : 'LOPEZ CAPTURE — PAQUETE MULTIPISO 3D',
    '===========================================',
    '',
    `Propiedad: ${config.name.trim() || 'Sin nombre'}`,
    `Alcance: ${scopeLabel}`,
    `Tipo: ${typeLabel}`,
    `Total de pisos incluidos: ${floors.length}`,
    `Fecha: ${dateStr}`,
    '',
  ];

  floors.forEach((floor) => {
    const media = mediaByFloor[floor.id];
    const prefix = getFloorPrefix(floor.floorNumber);
    const metrics = computeFloorPlanMetrics(floor.plan);
    const floorConfig: ProjectConfig = {
      ...config,
      zones: floor.zones,
      ceilingHeightM: floor.ceilingHeightM,
    };
    const slots = generatePhotoSlots(floorConfig, floor.extraSlots);
    const items = buildOrderedExportItems(slots, media?.photos || {}, prefix);

    lines.push(
      `--- PISO ${floor.floorNumber}: ${floor.name} (${floor.status === 'completed' ? 'Completado' : 'Pendiente'}) ---`,
    );
    lines.push(`- Zonas (${floor.zones.length}): ${floor.zones.join(', ')}`);
    lines.push(`- Altura de techo: ${round2(floor.ceilingHeightM).toFixed(2)} m`);
    if (floor.referenceTileM && floor.referenceTileM > 0) {
      lines.push(`- Medida de loseta / referencia: ${round2(floor.referenceTileM).toFixed(2)} m`);
    }
    if (floor.anchorNote.trim()) {
      lines.push(`- Anclaje / alineación: ${floor.anchorNote.trim()}`);
    }
    if (floor.plan.vertices.length >= 2) {
      lines.push(
        `- Plano 2D (${floor.plan.snapTo90 ? 'ortogonalizado 90°' : 'ángulo libre'}): ancho ${metrics.widthM.toFixed(2)}m · largo ${metrics.lengthM.toFixed(2)}m · área ${metrics.areaSqM.toFixed(2)}m²`,
      );
      lines.push(`  Archivo: ${prefix}-plano-2d.png`);
    }
    if (media?.measurementVideo) {
      lines.push(
        `- Video medición: ${getFloorVideoFilename(floor.floorNumber, 'measurement', media.measurementVideo.extension)} (${formatBytes(media.measurementVideo.sizeBytes)})`,
      );
    }
    if (media?.walkthroughVideo) {
      lines.push(
        `- Video recorrido: ${getFloorVideoFilename(floor.floorNumber, 'walkthrough', media.walkthroughVideo.extension)} (${formatBytes(media.walkthroughVideo.sizeBytes)})`,
      );
    }
    if (floor.blueprint && floor.blueprint.trim()) {
      lines.push(`- Blueprint Antigravity: ${prefix}-blueprint.md`);
    }
    lines.push(`- Fotos (${items.length}):`);
    items.forEach((it) => {
      lines.push(`  · ${it.filename} (${it.photo.width}x${it.photo.height}px)`);
    });
    lines.push('');
  });

  lines.push('Archivos de datos:');
  if (singleFloorMode && floors[0]) {
    const p = getFloorPrefix(floors[0].floorNumber);
    lines.push(`- ${p}.json (datos estructurados de este nivel)`);
    lines.push(`- ${p}-manifest.txt`);
    lines.push(`- ${p}-PROMPT_MAQUETA_3D.txt`);
  } else {
    lines.push('- property.json (datos estructurados por niveles)');
    lines.push('- manifest.txt');
    lines.push('- PROMPT_MAQUETA_3D.txt');
  }
  lines.push('');
  return lines.join('\n');
}

export function generatePrompt3DText(
  config: ProjectConfig,
  floors: FloorLevel[],
  mediaByFloor: Record<string, FloorMedia>,
  singleFloorMode = false,
): string {
  const propName = config.name.trim() || 'Propiedad sin nombre';
  const typeLabel = config.spaceType === 'casa' ? 'Casa / Inmueble' : 'Salón / Evento';
  const isIsolated = config.captureScope === 'aislado' || singleFloorMode;
  const jsonFileRef =
    singleFloorMode && floors[0]
      ? `${getFloorPrefix(floors[0].floorNumber)}.json`
      : 'property.json';

  const floorSections = floors
    .map((floor) => {
      const media = mediaByFloor[floor.id];
      const prefix = getFloorPrefix(floor.floorNumber);
      const metrics = computeFloorPlanMetrics(floor.plan);
      const floorConfig: ProjectConfig = {
        ...config,
        zones: floor.zones,
        ceilingHeightM: floor.ceilingHeightM,
      };
      const slots = generatePhotoSlots(floorConfig, floor.extraSlots);
      const photoItems = buildOrderedExportItems(slots, media?.photos || {}, prefix);

      const videoNames: string[] = [];
      if (media?.measurementVideo) {
        videoNames.push(
          getFloorVideoFilename(floor.floorNumber, 'measurement', media.measurementVideo.extension),
        );
      }
      if (media?.walkthroughVideo) {
        videoNames.push(
          getFloorVideoFilename(floor.floorNumber, 'walkthrough', media.walkthroughVideo.extension),
        );
      }

      const details: string[] = [
        `  - **Piso ${floor.floorNumber}: ${floor.name}**`,
        `    · Zonas (${floor.zones.length}): ${floor.zones.map((z, i) => `\`dest-${i + 1}\` ${z}`).join(', ')}`,
        `    · Techo: ${round2(floor.ceilingHeightM).toFixed(2)} m${floor.referenceTileM ? ` · Loseta ref.: ${round2(floor.referenceTileM).toFixed(2)} m` : ''}`,
      ];
      if (floor.plan.vertices.length >= 2) {
        details.push(
          `    · Dimensiones: ${metrics.widthM.toFixed(2)}m × ${metrics.lengthM.toFixed(2)}m${floor.plan.isClosed ? ` (Área: ${metrics.areaSqM.toFixed(2)} m²)` : ''} · Plano: \`${prefix}-plano-2d.png\` (${floor.plan.snapTo90 ? 'paredes ortogonalizadas a 90°' : 'ángulo libre'})`,
        );
      }
      if (floor.anchorNote.trim()) {
        details.push(`    · Punto de alineación/anclaje: ${floor.anchorNote.trim()}`);
      }
      if (videoNames.length > 0) {
        details.push(`    · Videos: ${videoNames.map((v) => `\`${v}\``).join(', ')}`);
      }
      if (photoItems.length > 0) {
        details.push(
          `    · Fotos (${photoItems.length}): ${photoItems.map((p) => `\`${p.filename}\``).join(', ')}`,
        );
      }
      return details.join('\n');
    })
    .join('\n\n');

  const scopeDirective = singleFloorMode && floors[0]
    ? `Modélalo como un **NIVEL INDIVIDUAL** ("${floors[0].name}" de "${propName}", tipo ${typeLabel}), listo para importarse por separado o apilarse luego en el visor 3D usando su \`anchorNote\`.`
    : isIsolated
      ? `Modélalo como un **ESPACIO AISLADO** (diorama arquitectónico cerrado de "${propName}", tipo ${typeLabel}), sin inventar fachadas ni cuartos externos.`
      : `Modélalo como una **PROPIEDAD COMPLETA de ${floors.length} ${floors.length === 1 ? 'nivel' : 'niveles'}** ("${propName}", tipo ${typeLabel}), apilando cada piso verticalmente según su \`ceilingHeightM\` y alineándolos con las notas \`anchorNote\`.`;

  return `Actúa como un arquitecto y artista 3D senior especializado en escenas interactivas fotorrealistas para Three.js / WebGL. A partir del paquete adjunto de **Lopez Capture**, construye una maqueta 3D a escala real de "${propName}" compatible con **Lopez Spaces**.

1. ALCANCE Y ORGANIZACIÓN POR PISOS
- ${scopeDirective}
- Agrupa cada nivel de forma independiente (\`floor-1\`, \`floor-2\`, ...) respetando exactamente las zonas etiquetadas dentro de cada piso.

2. FUENTE ESTRICTA DE VERDAD GEOMÉTRICA (\`${jsonFileRef}\`)
- Usa \`${jsonFileRef}\` y cada \`piso-X-plano-2d.png\` como **fuente estricta de verdad geométrica** (escala **1 unidad = 1 metro real**).
- Respeta exactamente las coordenadas (x, y), longitudes de pared, altura de techo (\`ceilingHeightM\`), y si está presente usa la **medida de loseta de referencia** (\`referenceTileM\`) para calibrar escala de texturas y mobiliario.
- Las paredes marcadas con \`orthogonalized90: true\` están alineadas limpiamente a 90°; valida puertas, ventanas y esquinas reales con los videos de cada piso.

3. DESGLOSE POR NIVELES
${floorSections}

4. MATERIALES PBR Y DETALLE VISUAL
- Reproduce los materiales reales de cada piso con texturas PBR (albedo fiel, roughness y normal/bump sutil), reflejos suaves en cerámica/madera/vidrio, **zócalos**, marcos de ventanas y puertas, **cojines y muebles con volumen orgánico** e **iluminación realista con sombras suaves**. Evita cajas planas o geometrías básicas sin detalle.

5. ETIQUETADO OBLIGATORIO (LOPEZ SPACES)
- Nombra el grupo/malla del techo o losa superior exactamente como: **\`name="roof"\`**.
- Etiqueta el punto de entrada principal como: **\`entry\`**.
- Etiqueta los destinos de navegación por nivel/zona como: \`dest-1\`, \`dest-2\`, etc.

Entrega una escena limpia, optimizada, navegable a 60 FPS y completamente fiel a cada piso real.`;
}

async function appendFloorFilesToZip(
  zip: JSZip,
  config: ProjectConfig,
  floor: FloorLevel,
  media: FloorMedia | undefined,
): Promise<void> {
  const prefix = getFloorPrefix(floor.floorNumber);
  const floorConfig: ProjectConfig = {
    ...config,
    zones: floor.zones,
    ceilingHeightM: floor.ceilingHeightM,
  };

  if (floor.plan.vertices.length >= 2) {
    const planBlob = await renderFloorPlanPngBlob(floorConfig, floor.plan, {
      floorNumber: floor.floorNumber,
      floorName: floor.name,
      referenceTileM: floor.referenceTileM,
      anchorNote: floor.anchorNote,
      ceilingHeightM: floor.ceilingHeightM,
    });
    zip.file(`${prefix}-plano-2d.png`, planBlob);
  }

  if (media?.measurementVideo) {
    const fname = getFloorVideoFilename(
      floor.floorNumber,
      'measurement',
      media.measurementVideo.extension,
    );
    zip.file(fname, media.measurementVideo.blob);
  }

  if (media?.walkthroughVideo) {
    const fname = getFloorVideoFilename(
      floor.floorNumber,
      'walkthrough',
      media.walkthroughVideo.extension,
    );
    zip.file(fname, media.walkthroughVideo.blob);
  }

  if (floor.blueprint && floor.blueprint.trim()) {
    zip.file(`${prefix}-blueprint.md`, floor.blueprint.trim());
  }

  const slots = generatePhotoSlots(floorConfig, floor.extraSlots);
  const items = buildOrderedExportItems(slots, media?.photos || {}, prefix);
  for (const item of items) {
    zip.file(item.filename, item.photo.blob);
  }
}

export async function buildSingleFloorZipBlob(
  config: ProjectConfig,
  floor: FloorLevel,
  media: FloorMedia | undefined,
): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const prefix = getFloorPrefix(floor.floorNumber);

  const floorJson = buildSingleFloorExportJson(config, floor, media);
  zip.file(`${prefix}.json`, JSON.stringify(floorJson, null, 2));

  await appendFloorFilesToZip(zip, config, floor, media);

  const mediaMap: Record<string, FloorMedia> = media ? { [floor.id]: media } : {};
  zip.file(
    `${prefix}-manifest.txt`,
    generateManifestText(config, [floor], mediaMap, true),
  );
  zip.file(
    `${prefix}-PROMPT_MAQUETA_3D.txt`,
    generatePrompt3DText(config, [floor], mediaMap, true),
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });

  const filename = `${prefix}-${slugifyFilename(config.name)}.zip`;
  return { blob, filename };
}

export async function buildPropertyZipBlob(
  config: ProjectConfig,
  floors: FloorLevel[],
  mediaByFloor: Record<string, FloorMedia>,
  options?: { onlyCompleted?: boolean },
): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const selectedFloors = options?.onlyCompleted
    ? floors.filter((f) => f.status === 'completed')
    : floors;

  const propertyData = buildPropertyExportJson(config, floors, mediaByFloor, options);
  zip.file('property.json', JSON.stringify(propertyData, null, 2));

  for (const floor of selectedFloors) {
    await appendFloorFilesToZip(zip, config, floor, mediaByFloor[floor.id]);
  }

  zip.file('manifest.txt', generateManifestText(config, selectedFloors, mediaByFloor));
  zip.file(
    'PROMPT_MAQUETA_3D.txt',
    generatePrompt3DText(config, selectedFloors, mediaByFloor),
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 5 },
  });

  const filename = `lopez-capture-${slugifyFilename(config.name)}.zip`;
  return { blob, filename };
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
