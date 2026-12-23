import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const MAX_VIDEO_BYTES = 120 * 1024 * 1024; // 120 MB
const INLINE_VIDEO_MAX_BYTES = 14 * 1024 * 1024; // 14 MB inline base64 threshold
const GEMINI_MODEL = 'gemini-helium';

const EXACT_BLUEPRINT_PROMPT = `Analiza este video recorrido de una propiedad. No escribas código. Devuélveme un Blueprint Estructurado en Markdown/JSON para reconstruirla en Three.js que incluya:
1. Orden exacto de las habitaciones y conexiones empezando desde la puerta de entrada (waypoints).
2. Proporciones relativas aproximadas (largo, ancho, altura de techo) y distribución espacial (qué queda a la izquierda, derecha o al frente).
3. Materiales, texturas y paleta de colores reales (tipo de piso, color de paredes, madera, vidrio, iluminación natural).
4. Mobiliario y elementos arquitectónicos clave (islas, escaleras, columnas, ventanas grandes) para dar realismo.`;

const SUPPORTED_VIDEO_MIMES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/3gpp',
  'video/mpeg',
  'video/avi',
  'video/x-msvideo',
]);

function normalizeVideoMimeType(raw: string | undefined): string | null {
  if (!raw) return null;
  const base = raw.split(';')[0]?.trim().toLowerCase() || '';
  if (!base.startsWith('video/')) return null;
  if (SUPPORTED_VIDEO_MIMES.has(base)) return base;
  if (base === 'video/mov') return 'video/quicktime';
  return 'video/mp4';
}

function extensionForMime(mime: string): string {
  switch (mime) {
    case 'video/webm':
      return '.webm';
    case 'video/quicktime':
      return '.mov';
    case 'video/x-m4v':
      return '.m4v';
    case 'video/3gpp':
      return '.3gp';
    default:
      return '.mp4';
  }
}

function sanitizeParam(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function writeRequestBodyToTempFile(
  req: Request,
  tempPath: string,
  maxBytes: number,
): Promise<number> {
  return new Promise((resolve, reject) => {
    let totalBytes = 0;
    let settled = false;
    const writeStream = fs.createWriteStream(tempPath);

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      writeStream.destroy();
      reject(err);
    };

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        req.pause();
        fail(new Error('PAYLOAD_TOO_LARGE'));
      }
    });

    req.on('error', (err) => fail(err));
    req.on('aborted', () => fail(new Error('UPLOAD_ABORTED')));
    writeStream.on('error', (err) => fail(err));
    writeStream.on('finish', () => {
      if (!settled) {
        settled = true;
        resolve(totalBytes);
      }
    });

    req.pipe(writeStream);
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const record = interaction as {
    output_text?: unknown;
    steps?: Array<{
      type?: string;
      content?: Array<{ type?: string; text?: string }>;
    }>;
  };
  if (typeof record.output_text === 'string' && record.output_text.trim()) {
    return record.output_text.trim();
  }
  if (Array.isArray(record.steps)) {
    const parts: string[] = [];
    for (const step of record.steps) {
      if (step && step.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block && block.type === 'text' && typeof block.text === 'string') {
            parts.push(block.text);
          }
        }
      }
    }
    return parts.join('\n').trim();
  }
  return '';
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : 'Error desconocido';
  const upper = rawMessage.toUpperCase();

  if (upper.includes('API_KEY_INVALID') || upper.includes('PERMISSION_DENIED') || upper.includes('403')) {
    return {
      status: 403,
      message:
        'No se pudo validar la clave de API. Verifica tu configuración en Settings > Secrets.',
    };
  }
  if (upper.includes('RESOURCE_EXHAUSTED') || upper.includes('429')) {
    return {
      status: 429,
      message:
        'Límite de solicitudes alcanzado temporalmente. Espera unos segundos o revisa tu plan en Settings > Secrets.',
    };
  }
  if (upper.includes('NOT_FOUND') || upper.includes('404')) {
    return {
      status: 502,
      message:
        'El modelo solicitado no respondió. Intenta nuevamente en unos momentos.',
    };
  }
  return {
    status: 502,
    message: `No se pudo analizar el video: ${rawMessage.slice(0, 220)}`,
  };
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/blueprint', async (req: Request, res: Response) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error:
          'Falta la clave de API del servidor. Configúrala en Settings > Secrets para generar Blueprints.',
      });
      return;
    }

    const mimeType = normalizeVideoMimeType(req.headers['content-type']);
    if (!mimeType) {
      res.status(400).json({
        error: 'Formato inválido. Sube un archivo de video válido (MP4, MOV o WEBM).',
      });
      return;
    }

    const propertyName = sanitizeParam(req.query.propertyName, 120);
    const floorNumber = sanitizeParam(req.query.floorNumber, 8);
    const floorName = sanitizeParam(req.query.floorName, 120);
    const zones = sanitizeParam(req.query.zones, 400);
    const measurements = sanitizeParam(req.query.measurements, 300);
    const anchorNote = sanitizeParam(req.query.anchorNote, 240);

    const tempPath = path.join(
      os.tmpdir(),
      `lopez-bp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${extensionForMime(mimeType)}`,
    );

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    let uploadedFileName: string | null = null;

    try {
      const sizeBytes = await writeRequestBodyToTempFile(req, tempPath, MAX_VIDEO_BYTES);
      if (sizeBytes === 0) {
        res.status(400).json({ error: 'El video recibido está vacío.' });
        return;
      }

      const contextLines: string[] = [];
      if (propertyName) contextLines.push(`Propiedad: ${propertyName}`);
      if (floorNumber || floorName) {
        contextLines.push(`Nivel: Piso ${floorNumber || '1'}${floorName ? ` (${floorName})` : ''}`);
      }
      if (zones) contextLines.push(`Zonas registradas por el usuario: ${zones}`);
      if (measurements) contextLines.push(`Medidas de referencia capturadas: ${measurements}`);
      if (anchorNote) contextLines.push(`Nota de alineación/escalera: ${anchorNote}`);

      const fullPrompt =
        contextLines.length > 0
          ? `${EXACT_BLUEPRINT_PROMPT}\n\nContexto adicional del levantamiento:\n${contextLines.map((l) => `- ${l}`).join('\n')}`
          : EXACT_BLUEPRINT_PROMPT;

      let videoBlock:
        | { type: 'video'; mime_type: string; data: string }
        | { type: 'video'; mime_type: string; uri: string };

      if (sizeBytes <= INLINE_VIDEO_MAX_BYTES) {
        const buffer = await fs.promises.readFile(tempPath);
        videoBlock = {
          type: 'video',
          mime_type: mimeType,
          data: buffer.toString('base64'),
        };
      } else {
        const uploaded = await ai.files.upload({
          file: tempPath,
          config: { mimeType },
        });
        if (!uploaded.name || !uploaded.uri) {
          throw new Error('No se recibió URI del archivo de video.');
        }
        uploadedFileName = uploaded.name;

        let activeFile = uploaded;
        const deadline = Date.now() + 120_000;
        while (activeFile.state === 'PROCESSING' && Date.now() < deadline) {
          await sleep(2000);
          activeFile = await ai.files.get({ name: uploadedFileName });
        }

        if (activeFile.state !== 'ACTIVE' || !activeFile.uri) {
          throw new Error(
            activeFile.state === 'FAILED'
              ? 'El procesamiento del video falló.'
              : 'Tiempo agotado procesando el video.',
          );
        }

        videoBlock = {
          type: 'video',
          mime_type: mimeType,
          uri: activeFile.uri,
        };
      }

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          videoBlock as unknown as {
            type: 'video';
            mime_type: 'video/mp4' | 'video/webm' | 'video/quicktime';
            data?: string;
            uri?: string;
          },
          { type: 'text', text: fullPrompt },
        ],
        store: false,
      });

      const blueprintText = extractInteractionText(interaction);
      if (!blueprintText) {
        res.status(502).json({
          error: 'El modelo no devolvió contenido de Blueprint. Intenta con un video más claro.',
        });
        return;
      }

      res.json({
        blueprint: blueprintText,
        model: GEMINI_MODEL,
        generatedAt: Date.now(),
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        res.status(413).json({
          error: 'El video supera el límite de 120 MB. Usa un clip más corto o comprimido.',
        });
        return;
      }
      if (err instanceof Error && err.message === 'UPLOAD_ABORTED') {
        res.status(400).json({ error: 'Se interrumpió la carga del video.' });
        return;
      }
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    } finally {
      fs.promises.unlink(tempPath).catch(() => {});
      if (uploadedFileName) {
        ai.files.delete({ name: uploadedFileName }).catch(() => {});
      }
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lopez Capture server running on http://localhost:${PORT}`);
  });
}

void createApp();
