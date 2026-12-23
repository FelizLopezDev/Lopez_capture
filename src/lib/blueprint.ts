import { CapturedVideo, FloorLevel } from '../types';
import { computeFloorPlanMetrics, round2 } from './geometry';
import { slugifyFilename } from './slots';
import { downloadBlobFile } from './export';

export const BLUEPRINT_EXTRACTION_PROMPT = `Analiza este video recorrido de una propiedad. No escribas código. Devuélveme un Blueprint Estructurado en Markdown/JSON para reconstruirla en Three.js que incluya:
1. Orden exacto de las habitaciones y conexiones empezando desde la puerta de entrada (waypoints).
2. Proporciones relativas aproximadas (largo, ancho, altura de techo) y distribución espacial (qué queda a la izquierda, derecha o al frente).
3. Materiales, texturas y paleta de colores reales (tipo de piso, color de paredes, madera, vidrio, iluminación natural).
4. Mobiliario y elementos arquitectónicos clave (islas, escaleras, columnas, ventanas grandes) para dar realismo.`;

export function buildBlueprintFilename(
  propertyName: string,
  floorNumber: number,
): string {
  const slug = slugifyFilename(propertyName || 'propiedad');
  return `piso-${floorNumber}-blueprint-${slug}.md`;
}

export function wrapBlueprintForAntigravity(
  propertyName: string,
  floor: FloorLevel,
  blueprint: string,
): string {
  const cleanName = propertyName.trim() || 'Propiedad sin nombre';
  const slug = slugifyFilename(cleanName);
  const metrics = computeFloorPlanMetrics(floor.plan);
  const dimsLine =
    floor.plan.vertices.length >= 2
      ? `- Medidas de referencia capturadas: ancho ${metrics.widthM.toFixed(2)} m · largo ${metrics.lengthM.toFixed(2)} m${floor.plan.isClosed ? ` · área ${metrics.areaSqM.toFixed(2)} m²` : ''} · altura de techo ${round2(floor.ceilingHeightM).toFixed(2)} m.`
      : `- Altura de techo estimada: ${round2(floor.ceilingHeightM).toFixed(2)} m.`;

  const anchorLine = floor.anchorNote.trim()
    ? `- Nota de anclaje / escalera: ${floor.anchorNote.trim()}`
    : null;

  const zonesLine =
    floor.zones.length > 0
      ? `- Zonas etiquetadas (${floor.zones.length}): ${floor.zones.map((z, i) => `\`dest-${i + 1}\` ${z}`).join(', ')}.`
      : null;

  const extraContext = [dimsLine, zonesLine, anchorLine].filter(Boolean).join('\n');

  return `# Instrucciones para Antigravity IDE — Template \`Show_room_template\`

Construye el recorrido 3D interactivo para **${cleanName}** — **Piso ${floor.floorNumber}: ${floor.name}** usando mi template \`Show_room_template\`.

## Requisitos obligatorios de integración
1. **Carpeta del espacio:** Crea la implementación dentro de \`src/spaces/${slug}/\`.
2. **Conexión al motor genérico:**
   - Punto de **inicio en la puerta de entrada** (primer waypoint).
   - **Cámara orbital centrada en \`Box3\`** (calcula el bounding box del modelo completo para encuadrar correctamente).
   - **Cambio de habitación en plano aéreo sin zoom automático** (al seleccionar un waypoint o habitación, conserva la distancia/encuadre aéreo limpio sin hacer zoom brusco).
   - Implementa y respeta los **estados \`ready\` / \`walking\`** del motor genérico.
3. **Registro:** Registra este nuevo espacio en \`registry.ts\`.
4. **Datos de referencia del levantamiento:**
${extraContext}
   - Mantén compatibilidad con las fotos reales de la galería del Showroom de este piso.

---

## Blueprint Estructurado (Extraído del video recorrido)

${blueprint.trim()}`;
}

export function downloadBlueprintMarkdown(
  propertyName: string,
  floor: FloorLevel,
  blueprint: string,
): string {
  const content = wrapBlueprintForAntigravity(propertyName, floor, blueprint);
  const filename = buildBlueprintFilename(propertyName, floor.floorNumber);
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  downloadBlobFile(blob, filename);
  return filename;
}

export interface RequestBlueprintResult {
  blueprint: string;
  model: string;
  generatedAt: number;
}

export async function requestBlueprintFromVideo(params: {
  video: CapturedVideo;
  propertyName: string;
  floor: FloorLevel;
}): Promise<RequestBlueprintResult> {
  const { video, propertyName, floor } = params;
  const metrics = computeFloorPlanMetrics(floor.plan);
  const measurementsSummary =
    floor.plan.vertices.length >= 2
      ? `ancho ${metrics.widthM.toFixed(2)}m, largo ${metrics.lengthM.toFixed(2)}m, techo ${round2(floor.ceilingHeightM).toFixed(2)}m${floor.referenceTileM ? `, loseta ${round2(floor.referenceTileM).toFixed(2)}m` : ''}`
      : `techo ${round2(floor.ceilingHeightM).toFixed(2)}m`;

  const query = new URLSearchParams({
    propertyName: propertyName.trim() || 'Propiedad',
    floorNumber: String(floor.floorNumber),
    floorName: floor.name,
    zones: floor.zones.join(', '),
    measurements: measurementsSummary,
    anchorNote: floor.anchorNote.trim(),
  });

  const mimeType = video.mimeType || video.blob.type || `video/${video.extension || 'mp4'}`;
  const response = await fetch(`/api/blueprint?${query.toString()}`, {
    method: 'POST',
    headers: {
      'Content-Type': mimeType.split(';')[0] || 'video/mp4',
    },
    body: video.blob,
  });

  let payload: { blueprint?: string; model?: string; generatedAt?: number; error?: string } = {};
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    // Non-JSON error body
  }

  if (!response.ok || !payload.blueprint) {
    throw new Error(
      payload.error || 'No se pudo generar el Blueprint. Intenta nuevamente.',
    );
  }

  return {
    blueprint: payload.blueprint,
    model: payload.model || 'gemini-helium',
    generatedAt: payload.generatedAt || Date.now(),
  };
}
