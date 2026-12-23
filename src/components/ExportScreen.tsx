import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileJson,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  CapturedVideo,
  FloorLevel,
  FloorMedia,
  PhotoSlot,
  ProjectConfig,
} from '../types';
import {
  buildOrderedExportItems,
  buildPropertyExportJson,
  buildPropertyZipBlob,
  buildSingleFloorExportJson,
  buildSingleFloorZipBlob,
  copyTextToClipboard,
  downloadBlobFile,
  generatePrompt3DText,
  getFloorPrefix,
  getFloorVideoFilename,
} from '../lib/export';
import {
  computeFloorPlanMetrics,
  renderFloorPlanPngBlob,
} from '../lib/geometry';
import { generatePhotoSlots, slugifyFilename } from '../lib/slots';
import { formatBytes } from '../lib/image';
import { FloorZonesManager } from './FloorZonesManager';
import { BlueprintPanel } from './BlueprintPanel';

interface ExportScreenProps {
  config: ProjectConfig;
  floors: FloorLevel[];
  mediaByFloor: Record<string, FloorMedia>;
  onAddFloor: () => void;
  onRemoveFloor: (floorId: string) => void;
  onChangeFloorZones: (floorId: string, nextZones: string[]) => void;
  onSaveFloorBlueprint: (floorId: string, blueprint: string, generatedAt: number) => void;
  onUpdateFloorMeta: (
    floorId: string,
    patch: {
      name?: string;
      anchorNote?: string;
      referenceTileM?: number | null;
      ceilingHeightM?: number;
      status?: 'pending' | 'completed';
    },
  ) => void;
  onEditFloor: (floorId: string) => void;
  onRetakeFloorSlot: (floorId: string, slot: PhotoSlot) => void;
}

const FloorSummaryCard: React.FC<{
  config: ProjectConfig;
  floor: FloorLevel;
  media: FloorMedia | undefined;
  canDelete: boolean;
  onChangeZones: (nextZones: string[]) => void;
  onSaveBlueprint: (blueprint: string, generatedAt: number) => void;
  onUpdateMeta: (patch: {
    name?: string;
    anchorNote?: string;
    referenceTileM?: number | null;
    ceilingHeightM?: number;
    status?: 'pending' | 'completed';
  }) => void;
  onEditFloor: () => void;
  onDeleteFloor: () => void;
  onRetakeSlot: (slot: PhotoSlot) => void;
  onExportMessage: (msg: string, isError?: boolean) => void;
}> = ({
  config,
  floor,
  media,
  canDelete,
  onChangeZones,
  onSaveBlueprint,
  onUpdateMeta,
  onEditFloor,
  onDeleteFloor,
  onRetakeSlot,
  onExportMessage,
}) => {
  const [planUrl, setPlanUrl] = useState<string | null>(null);
  const [isExportingSingle, setIsExportingSingle] = useState(false);
  const [showZonesEditor, setShowZonesEditor] = useState(false);

  const prefix = getFloorPrefix(floor.floorNumber);
  const metrics = useMemo(() => computeFloorPlanMetrics(floor.plan), [floor.plan]);

  const floorConfig: ProjectConfig = useMemo(
    () => ({
      ...config,
      zones: floor.zones,
      ceilingHeightM: floor.ceilingHeightM,
    }),
    [config, floor.zones, floor.ceilingHeightM],
  );

  const slots = useMemo(
    () => generatePhotoSlots(floorConfig, floor.extraSlots),
    [floorConfig, floor.extraSlots],
  );
  const photoItems = useMemo(
    () => buildOrderedExportItems(slots, media?.photos || {}, prefix),
    [slots, media?.photos, prefix],
  );

  const measurementVideo = media?.measurementVideo || null;
  const walkthroughVideo = media?.walkthroughVideo || null;

  const measurementVideoUrl = useMemo(
    () => (measurementVideo ? URL.createObjectURL(measurementVideo.blob) : null),
    [measurementVideo],
  );
  const walkthroughVideoUrl = useMemo(
    () => (walkthroughVideo ? URL.createObjectURL(walkthroughVideo.blob) : null),
    [walkthroughVideo],
  );

  useEffect(() => {
    return () => {
      if (measurementVideoUrl) URL.revokeObjectURL(measurementVideoUrl);
    };
  }, [measurementVideoUrl]);

  useEffect(() => {
    return () => {
      if (walkthroughVideoUrl) URL.revokeObjectURL(walkthroughVideoUrl);
    };
  }, [walkthroughVideoUrl]);

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    if (floor.plan.vertices.length < 2) {
      setPlanUrl(null);
      return undefined;
    }
    renderFloorPlanPngBlob(floorConfig, floor.plan, {
      floorNumber: floor.floorNumber,
      floorName: floor.name,
      referenceTileM: floor.referenceTileM,
      anchorNote: floor.anchorNote,
      ceilingHeightM: floor.ceilingHeightM,
    })
      .then((blob) => {
        if (!active) return;
        url = URL.createObjectURL(blob);
        setPlanUrl(url);
      })
      .catch(() => {
        if (active) setPlanUrl(null);
      });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [
    floorConfig,
    floor.plan,
    floor.floorNumber,
    floor.name,
    floor.referenceTileM,
    floor.anchorNote,
    floor.ceilingHeightM,
  ]);

  const handleDownloadVideo = (video: CapturedVideo, kind: 'measurement' | 'walkthrough') => {
    const filename = getFloorVideoFilename(floor.floorNumber, kind, video.extension);
    downloadBlobFile(video.blob, filename);
  };

  const handleExportSingleFloorZip = async () => {
    if (isExportingSingle) return;
    setIsExportingSingle(true);
    try {
      const { blob, filename } = await buildSingleFloorZipBlob(config, floor, media);
      downloadBlobFile(blob, filename);
      onExportMessage(`Exportado solo Piso ${floor.floorNumber}: ${filename}`);
    } catch {
      onExportMessage(`No se pudo exportar Piso ${floor.floorNumber}.`, true);
    } finally {
      setIsExportingSingle(false);
    }
  };

  const handleExportSingleFloorJson = () => {
    const jsonObj = buildSingleFloorExportJson(config, floor, media);
    const blob = new Blob([JSON.stringify(jsonObj, null, 2)], {
      type: 'application/json',
    });
    const filename = `${prefix}.json`;
    downloadBlobFile(blob, filename);
    onExportMessage(`JSON individual descargado: ${filename}`);
  };

  return (
    <article
      className={`bg-white rounded-2xl border overflow-hidden ${
        floor.status === 'completed' ? 'border-[#FF5A1F]/40' : 'border-[#E5E5E5]'
      }`}
    >
      {/* Header row */}
      <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#111111] shrink-0">
              PISO {floor.floorNumber}
            </span>
            <span className="text-slate-300" aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() =>
                onUpdateMeta({
                  status: floor.status === 'completed' ? 'pending' : 'completed',
                })
              }
              className={`min-h-[44px] px-2.5 -my-2 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                floor.status === 'completed'
                  ? 'text-[#FF5A1F] hover:bg-[#FFF5F2]'
                  : 'text-slate-500 hover:text-[#111111] hover:bg-[#F5F5F4]'
              }`}
            >
              {floor.status === 'completed' ? (
                <Check className="w-3.5 h-3.5 stroke-[2.75]" />
              ) : null}
              <span>{floor.status === 'completed' ? 'Completado' : 'Pendiente'}</span>
            </button>
          </div>

          <input
            type="text"
            value={floor.name}
            onChange={(e) => onUpdateMeta({ name: e.target.value })}
            aria-label={`Nombre del piso ${floor.floorNumber}`}
            className="w-full max-w-md text-base sm:text-lg font-bold text-[#111111] bg-transparent border-b border-transparent hover:border-[#E5E5E5] focus:border-[#111111] focus:outline-none py-0.5"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleExportSingleFloorZip}
            disabled={isExportingSingle}
            className="min-h-[44px] px-3 rounded-xl bg-[#111111] hover:bg-[#262626] disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            {isExportingSingle ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            <span>Exportar solo Piso {floor.floorNumber}</span>
          </button>

          <button
            type="button"
            onClick={handleExportSingleFloorJson}
            aria-label={`Descargar JSON de Piso ${floor.floorNumber}`}
            className="min-h-[44px] px-2.5 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] text-[#111111] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">JSON</span>
          </button>

          <button
            type="button"
            onClick={onEditFloor}
            className="min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] text-xs font-semibold text-[#111111] flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>Editar</span>
          </button>

          {canDelete ? (
            <button
              type="button"
              onClick={onDeleteFloor}
              aria-label={`Eliminar Piso ${floor.floorNumber}`}
              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#E5E5E5] hover:border-red-300 hover:bg-red-50 text-slate-500 hover:text-red-600 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>

      {/* Measurements, Zones & Anchor Note */}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <div className="p-2.5 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-slate-500">Ancho</span>
            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
              {metrics.widthM.toFixed(2)} m
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-slate-500">Largo</span>
            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
              {metrics.lengthM.toFixed(2)} m
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-slate-500">Área</span>
            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
              {floor.plan.isClosed ? `${metrics.areaSqM.toFixed(2)} m²` : '—'}
            </span>
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-slate-500">Techo</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.05"
              min="1.5"
              max="15"
              value={floor.ceilingHeightM}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 1.5 && v <= 15) {
                  onUpdateMeta({ ceilingHeightM: v });
                }
              }}
              aria-label={`Altura de techo piso ${floor.floorNumber}`}
              className="w-full font-mono text-sm font-bold text-[#111111] bg-transparent focus:outline-none tabular-nums"
            />
          </div>
          <div className="p-2.5 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] col-span-2 sm:col-span-1">
            <span className="block text-[10px] text-slate-500">Loseta ref. (m)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.05"
              min="0"
              placeholder="—"
              value={floor.referenceTileM ?? ''}
              onChange={(e) => {
                const raw = e.target.value;
                if (!raw) {
                  onUpdateMeta({ referenceTileM: null });
                  return;
                }
                const v = parseFloat(raw);
                if (Number.isFinite(v) && v > 0) {
                  onUpdateMeta({ referenceTileM: v });
                }
              }}
              aria-label={`Medida de loseta piso ${floor.floorNumber}`}
              className="w-full font-mono text-sm font-bold text-[#111111] placeholder:text-slate-400 bg-transparent focus:outline-none tabular-nums"
            />
          </div>
        </div>

        {/* Floor-specific labeled zones */}
        <div className="rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              {floor.zones.map((z, idx) => (
                <span
                  key={`${z}-${idx}`}
                  className="px-2 py-1 rounded-lg bg-white border border-[#E5E5E5] text-xs font-medium text-[#111111]"
                >
                  <span className="font-mono text-[10px] text-slate-400 mr-1">
                    dest-{idx + 1}
                  </span>
                  {z}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowZonesEditor((prev) => !prev)}
              className="min-h-[44px] px-3 rounded-lg text-xs font-semibold text-[#111111] hover:bg-white border border-transparent hover:border-[#E5E5E5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {showZonesEditor ? 'Listo' : 'Editar zonas'}
            </button>
          </div>

          {showZonesEditor ? (
            <div className="pt-2 border-t border-[#E5E5E5]">
              <FloorZonesManager
                floorNumber={floor.floorNumber}
                zones={floor.zones}
                onChangeZones={onChangeZones}
                compact
              />
            </div>
          ) : null}
        </div>

        {/* Anchor note */}
        <div className="space-y-1">
          <label
            htmlFor={`summary-anchor-${floor.id}`}
            className="block text-xs font-semibold text-slate-600"
          >
            Anclaje / escalera
          </label>
          <input
            id={`summary-anchor-${floor.id}`}
            type="text"
            value={floor.anchorNote}
            onChange={(e) => onUpdateMeta({ anchorNote: e.target.value })}
            placeholder="Ej. Hueco de escalera en pared norte"
            className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] focus:bg-white focus:border-[#111111] text-sm text-[#111111] placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        {/* 2D Floor Plan & Videos Row */}
        {(planUrl || walkthroughVideoUrl || measurementVideoUrl) ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {planUrl ? (
              <div className="rounded-xl border border-[#E5E5E5] overflow-hidden bg-[#FAFAFA] flex flex-col">
                <img
                  src={planUrl}
                  alt={`${prefix}-plano-2d.png`}
                  className="w-full aspect-[4/3] object-contain bg-white"
                />
                <div className="px-3 py-2 border-t border-[#E5E5E5] flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-[#111111] truncate">
                    {prefix}-plano-2d.png
                  </span>
                </div>
              </div>
            ) : null}

            {walkthroughVideo && walkthroughVideoUrl ? (
              <div className="rounded-xl border border-[#E5E5E5] overflow-hidden bg-black flex flex-col">
                <video
                  src={walkthroughVideoUrl}
                  controls
                  playsInline
                  className="w-full aspect-[4/3] object-contain bg-black"
                />
                <div className="px-3 py-2 bg-white border-t border-[#E5E5E5] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-[#111111] truncate">
                      {getFloorVideoFilename(floor.floorNumber, 'walkthrough', walkthroughVideo.extension)}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {formatBytes(walkthroughVideo.sizeBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadVideo(walkthroughVideo, 'walkthrough')}
                    className="min-h-[44px] px-3 rounded-lg border border-[#E5E5E5] hover:bg-[#FAFAFA] text-[#111111] text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Bajar</span>
                  </button>
                </div>
              </div>
            ) : null}

            {measurementVideo && measurementVideoUrl ? (
              <div className="rounded-xl border border-[#E5E5E5] overflow-hidden bg-black flex flex-col">
                <video
                  src={measurementVideoUrl}
                  controls
                  playsInline
                  className="w-full aspect-[4/3] object-contain bg-black"
                />
                <div className="px-3 py-2 bg-white border-t border-[#E5E5E5] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-[#111111] truncate">
                      {getFloorVideoFilename(floor.floorNumber, 'measurement', measurementVideo.extension)}
                    </p>
                    <p className="text-[10px] text-slate-500 tabular-nums">
                      {formatBytes(measurementVideo.sizeBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadVideo(measurementVideo, 'measurement')}
                    className="min-h-[44px] px-3 rounded-lg border border-[#E5E5E5] hover:bg-[#FAFAFA] text-[#111111] text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Bajar</span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Photos Row */}
        {photoItems.length > 0 ? (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#525252] tabular-nums">
              Fotos del nivel ({photoItems.length})
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {photoItems.map((item) => (
                <div
                  key={item.slot.id}
                  className="rounded-xl border border-[#E5E5E5] overflow-hidden bg-white flex flex-col"
                >
                  <img
                    src={item.photo.dataUrl}
                    alt={item.filename}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-[4/3] object-cover bg-[#F5F5F4]"
                  />
                  <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                    <span className="font-mono text-[10px] font-semibold text-[#111111] break-all leading-tight">
                      {item.filename}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRetakeSlot(item.slot)}
                      className="min-h-[44px] w-full rounded-lg border border-[#E5E5E5] hover:border-[#111111] text-[11px] font-semibold text-[#111111] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Repetir</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[#737373]">Sin fotos</p>
        )}

        {/* Per-floor Blueprint for Antigravity IDE */}
        <BlueprintPanel
          propertyName={config.name}
          floor={floor}
          video={walkthroughVideo || measurementVideo}
          onSaveBlueprint={onSaveBlueprint}
        />
      </div>
    </article>
  );
};

export const ExportScreen: React.FC<ExportScreenProps> = ({
  config,
  floors,
  mediaByFloor,
  onAddFloor,
  onRemoveFloor,
  onChangeFloorZones,
  onSaveFloorBlueprint,
  onUpdateFloorMeta,
  onEditFloor,
  onRetakeFloorSlot,
}) => {
  const [isZipping, setIsZipping] = useState(false);
  const [zipFeedback, setZipFeedback] = useState<string | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const completedCount = useMemo(
    () => floors.filter((f) => f.status === 'completed').length,
    [floors],
  );

  // Default to exporting completed floors if at least 1 is completed and there are pending ones
  const [onlyCompletedExport, setOnlyCompletedExport] = useState<boolean>(
    completedCount > 0 && completedCount < floors.length,
  );

  const effectiveOnlyCompleted = onlyCompletedExport && completedCount > 0;
  const exportFloors = useMemo(
    () =>
      effectiveOnlyCompleted
        ? floors.filter((f) => f.status === 'completed')
        : floors,
    [floors, effectiveOnlyCompleted],
  );

  const totalBytes = useMemo(() => {
    let bytes = 0;
    for (const floor of exportFloors) {
      const m = mediaByFloor[floor.id];
      if (!m) continue;
      bytes += m.walkthroughVideo?.sizeBytes || 0;
      bytes += m.measurementVideo?.sizeBytes || 0;
      Object.values(m.photos).forEach((p) => {
        bytes += p.sizeBytes;
      });
    }
    return bytes;
  }, [exportFloors, mediaByFloor]);

  const promptText = useMemo(
    () => generatePrompt3DText(config, exportFloors, mediaByFloor),
    [config, exportFloors, mediaByFloor],
  );

  const handleExportMessage = (msg: string, isError = false) => {
    if (isError) {
      setZipError(msg);
      setZipFeedback(null);
    } else {
      setZipFeedback(msg);
      setZipError(null);
    }
  };

  const handleDownloadJson = () => {
    const jsonObj = buildPropertyExportJson(config, floors, mediaByFloor, {
      onlyCompleted: effectiveOnlyCompleted,
    });
    const blob = new Blob([JSON.stringify(jsonObj, null, 2)], {
      type: 'application/json',
    });
    const filename = `lopez-capture-${slugifyFilename(config.name)}-property.json`;
    downloadBlobFile(blob, filename);
    handleExportMessage(`JSON unificado descargado (${exportFloors.length} ${exportFloors.length === 1 ? 'piso' : 'pisos'}): ${filename}`);
  };

  const handleDownloadZip = async () => {
    if (isZipping) return;
    setIsZipping(true);
    setZipError(null);
    setZipFeedback(null);

    try {
      const { blob, filename } = await buildPropertyZipBlob(
        config,
        floors,
        mediaByFloor,
        { onlyCompleted: effectiveOnlyCompleted },
      );
      downloadBlobFile(blob, filename);
      handleExportMessage(`Casa completa descargada (${exportFloors.length} ${exportFloors.length === 1 ? 'piso' : 'pisos'}): ${filename}`);
    } catch {
      handleExportMessage('No se pudo generar el archivo .zip. Intenta nuevamente.', true);
    } finally {
      setIsZipping(false);
    }
  };

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(promptText);
    if (ok) {
      setCopiedPrompt(true);
      window.setTimeout(() => setCopiedPrompt(false), 2500);
    }
  };

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 pb-32 space-y-6">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 border-b border-[#E5E5E5] pb-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111111]">
            Resumen de propiedad — {config.name.trim() || 'Propiedad'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 tabular-nums">
            {completedCount}/{floors.length} niveles completados
            <span className="mx-1.5" aria-hidden="true">·</span>
            Peso selección: {formatBytes(totalBytes)}
          </p>
        </div>

        <button
          type="button"
          onClick={onAddFloor}
          className="min-h-[44px] px-4 rounded-xl border border-[#111111] bg-white hover:bg-[#FAFAFA] text-[#111111] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Agregar piso</span>
        </button>
      </div>

      {/* Unified Export Scope Filter (when mixed completed/pending) */}
      {completedCount > 0 && completedCount < floors.length ? (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[#E5E5E5] rounded-2xl p-3">
          <span className="text-xs font-semibold text-[#111111] px-1">
            Exportar
          </span>
          <div className="inline-flex rounded-xl bg-[#F5F5F4] p-1 gap-1">
            <button
              type="button"
              onClick={() => setOnlyCompletedExport(true)}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                effectiveOnlyCompleted
                  ? 'bg-[#111111] text-white'
                  : 'text-slate-600 hover:text-[#111111]'
              }`}
            >
              Solo completados ({completedCount})
            </button>
            <button
              type="button"
              onClick={() => setOnlyCompletedExport(false)}
              className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                !effectiveOnlyCompleted
                  ? 'bg-[#111111] text-white'
                  : 'text-slate-600 hover:text-[#111111]'
              }`}
            >
              Todos ({floors.length})
            </button>
          </div>
        </div>
      ) : null}

      {zipFeedback ? (
        <p className="text-xs font-semibold text-[#FF5A1F] bg-[#FFF5F2] border border-[#FF5A1F]/40 rounded-xl px-4 py-2.5">
          {zipFeedback}
        </p>
      ) : null}
      {zipError ? (
        <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
          {zipError}
        </p>
      ) : null}

      {/* Per-floor summary cards */}
      <div className="space-y-5">
        {floors.map((floor) => (
          <FloorSummaryCard
            key={floor.id}
            config={config}
            floor={floor}
            media={mediaByFloor[floor.id]}
            canDelete={floors.length > 1}
            onChangeZones={(nextZones) => onChangeFloorZones(floor.id, nextZones)}
            onSaveBlueprint={(blueprint, generatedAt) =>
              onSaveFloorBlueprint(floor.id, blueprint, generatedAt)
            }
            onUpdateMeta={(patch) => onUpdateFloorMeta(floor.id, patch)}
            onEditFloor={() => onEditFloor(floor.id)}
            onDeleteFloor={() => onRemoveFloor(floor.id)}
            onRetakeSlot={(slot) => onRetakeFloorSlot(floor.id, slot)}
            onExportMessage={handleExportMessage}
          />
        ))}
      </div>

      {/* Prompt Preview */}
      <section className="bg-white rounded-2xl border border-[#E5E5E5] p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-[#111111]">
            PROMPT_MAQUETA_3D.txt
          </h3>
          <button
            type="button"
            onClick={handleCopyPrompt}
            className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              copiedPrompt
                ? 'bg-[#FF5A1F] text-white'
                : 'bg-[#F5F5F4] hover:bg-slate-200 text-[#111111]'
            }`}
          >
            {copiedPrompt ? (
              <>
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>¡Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>Copiar Prompt</span>
              </>
            )}
          </button>
        </div>

        <pre className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] font-mono text-[12px] leading-relaxed text-slate-800 whitespace-pre-wrap max-h-80 overflow-y-auto">
          {promptText}
        </pre>
      </section>

      {/* Sticky Bottom Unified Export Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] px-3 sm:px-4 pt-2.5 pb-safe">
        <div className="max-w-6xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadJson}
            className="min-h-[48px] px-3.5 sm:px-4 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] text-[#111111] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <FileJson className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">JSON Casa</span>
            <span className="sm:hidden">JSON</span>
          </button>

          <button
            type="button"
            onClick={handleCopyPrompt}
            className="min-h-[48px] px-3 sm:px-4 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] text-[#111111] text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {copiedPrompt ? (
              <Check className="w-4 h-4 text-[#FF5A1F] stroke-[2.5]" />
            ) : (
              <Copy className="w-4 h-4" />
            )}
            <span className="hidden sm:inline">Copiar Prompt</span>
            <span className="sm:hidden">Prompt</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={isZipping}
            className="flex-1 sm:flex-initial sm:ml-auto min-h-[48px] px-4 sm:px-6 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] disabled:opacity-45 disabled:pointer-events-none text-white text-xs sm:text-base font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isZipping ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generando .zip...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Exportar casa completa</span>
              </>
            )}
          </button>
        </div>
      </div>
    </main>
  );
};
