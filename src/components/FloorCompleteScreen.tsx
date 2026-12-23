import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Check,
  Download,
  FileJson,
  Loader2,
  Pencil,
  Plus,
} from 'lucide-react';
import { FloorLevel, FloorMedia, ProjectConfig } from '../types';
import { computeFloorPlanMetrics, round2 } from '../lib/geometry';
import {
  buildSingleFloorExportJson,
  buildSingleFloorZipBlob,
  downloadBlobFile,
  getFloorPrefix,
} from '../lib/export';
import { formatBytes } from '../lib/image';
import { BlueprintPanel } from './BlueprintPanel';

interface FloorCompleteScreenProps {
  config: ProjectConfig;
  floor: FloorLevel;
  media: FloorMedia;
  hasNextFloor: boolean;
  nextFloorNumber: number | null;
  completedFloorsCount: number;
  onSaveBlueprint: (blueprint: string, generatedAt: number) => void;
  onStartNextFloor: () => void;
  onOpenHouseSummary: () => void;
  onEditFloor: () => void;
}

export const FloorCompleteScreen: React.FC<FloorCompleteScreenProps> = ({
  config,
  floor,
  media,
  hasNextFloor,
  nextFloorNumber,
  completedFloorsCount,
  onSaveBlueprint,
  onStartNextFloor,
  onOpenHouseSummary,
  onEditFloor,
}) => {
  const [isExportingZip, setIsExportingZip] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const prefix = getFloorPrefix(floor.floorNumber);
  const metrics = useMemo(() => computeFloorPlanMetrics(floor.plan), [floor.plan]);

  const photoCount = Object.keys(media.photos).length;
  const videoCount =
    (media.walkthroughVideo ? 1 : 0) + (media.measurementVideo ? 1 : 0);

  const totalBytes = useMemo(() => {
    let bytes = 0;
    bytes += media.walkthroughVideo?.sizeBytes || 0;
    bytes += media.measurementVideo?.sizeBytes || 0;
    Object.values(media.photos).forEach((p) => {
      bytes += p.sizeBytes;
    });
    return bytes;
  }, [media]);

  const handleExportFloorZip = async () => {
    if (isExportingZip) return;
    setIsExportingZip(true);
    setFeedback(null);
    setErrorMsg(null);
    try {
      const { blob, filename } = await buildSingleFloorZipBlob(
        config,
        floor,
        media,
      );
      downloadBlobFile(blob, filename);
      setFeedback(`Exportado solo Piso ${floor.floorNumber}: ${filename}`);
    } catch {
      setErrorMsg(`No se pudo exportar Piso ${floor.floorNumber}. Intenta de nuevo.`);
    } finally {
      setIsExportingZip(false);
    }
  };

  const handleExportFloorJson = () => {
    setFeedback(null);
    setErrorMsg(null);
    const jsonObj = buildSingleFloorExportJson(config, floor, media);
    const blob = new Blob([JSON.stringify(jsonObj, null, 2)], {
      type: 'application/json',
    });
    const filename = `${prefix}.json`;
    downloadBlobFile(blob, filename);
    setFeedback(`JSON individual descargado: ${filename}`);
  };

  return (
    <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 flex flex-col gap-5">
      {/* Status Header */}
      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#FF5A1F] text-white flex items-center justify-center shrink-0">
            <Check className="w-6 h-6 stroke-[3]" />
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-mono font-bold text-[#FF5A1F] uppercase tracking-wide">
              Ciclo 3/3 completado
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-[#111111] leading-tight">
              {floor.name}
            </h1>
            <p className="text-xs text-[#737373] tabular-nums">
              {photoCount} fotos · {videoCount} {videoCount === 1 ? 'video' : 'videos'} · {formatBytes(totalBytes)}
            </p>
          </div>
        </div>

        {/* Metrics Grid */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-[#737373]">Área</span>
            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
              {floor.plan.isClosed ? `${metrics.areaSqM.toFixed(1)} m²` : '—'}
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-[#737373]">Techo</span>
            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
              {round2(floor.ceilingHeightM).toFixed(2)} m
            </span>
          </div>
          <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5]">
            <span className="block text-[10px] text-[#737373]">Zonas</span>
            <span className="font-mono text-sm font-bold text-[#111111] tabular-nums">
              {floor.zones.length}
            </span>
          </div>
        </div>

        {/* Zones chips */}
        <div className="space-y-1.5">
          <span className="block text-xs font-semibold text-[#525252]">
            Zonas incluidas en {prefix}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {floor.zones.map((z, idx) => (
              <span
                key={`${z}-${idx}`}
                className="px-2.5 py-1 rounded-lg bg-[#F5F5F4] text-xs font-medium text-[#111111]"
              >
                <span className="font-mono text-[10px] text-[#737373] mr-1">
                  dest-{idx + 1}
                </span>
                {z}
              </span>
            ))}
          </div>
        </div>

        {floor.anchorNote.trim() ? (
          <p className="text-xs text-[#525252] bg-[#FAFAFA] border border-[#E5E5E5] rounded-xl px-3 py-2">
            <strong className="text-[#111111]">Anclaje:</strong> {floor.anchorNote}
          </p>
        ) : null}

        <button
          type="button"
          onClick={onEditFloor}
          className="min-h-[44px] w-full rounded-xl border border-[#E5E5E5] hover:border-[#111111] text-xs font-semibold text-[#525252] hover:text-[#111111] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Volver a editar Piso {floor.floorNumber}</span>
        </button>
      </div>

      {/* Antigravity Blueprint Panel */}
      <BlueprintPanel
        propertyName={config.name}
        floor={floor}
        video={media.walkthroughVideo || media.measurementVideo}
        onSaveBlueprint={onSaveBlueprint}
      />

      {feedback ? (
        <p className="text-xs font-semibold text-[#111111] bg-[#F5F5F4] border border-[#E5E5E5] rounded-xl px-4 py-2.5">
          {feedback}
        </p>
      ) : null}
      {errorMsg ? (
        <p className="text-xs font-semibold text-[#111111] bg-[#FFF5F2] border border-[#FF5A1F]/40 rounded-xl px-4 py-2.5">
          {errorMsg}
        </p>
      ) : null}

      {/* 3 Clear Actions */}
      <div className="space-y-3 pb-4">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleExportFloorZip}
            disabled={isExportingZip}
            className="flex-1 min-h-[54px] px-4 rounded-xl bg-[#111111] hover:bg-[#262626] disabled:opacity-45 text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {isExportingZip ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generando {prefix}...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Exportar solo Piso {floor.floorNumber}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportFloorJson}
            aria-label={`Descargar JSON de Piso ${floor.floorNumber}`}
            className="min-h-[54px] px-4 rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F4] text-[#111111] text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
          >
            <FileJson className="w-4 h-4" />
            <span>JSON</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onStartNextFloor}
          className="w-full min-h-[54px] px-5 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          {hasNextFloor ? (
            <>
              <span>Continuar con Piso {nextFloorNumber} (Fase 1)</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </>
          ) : (
            <>
              <Plus className="w-5 h-5 shrink-0" />
              <span>Comenzar Piso {floor.floorNumber + 1}</span>
            </>
          )}
        </button>

        {completedFloorsCount >= 1 ? (
          <button
            type="button"
            onClick={onOpenHouseSummary}
            className="w-full min-h-[50px] px-5 rounded-xl border border-[#E5E5E5] bg-white hover:border-[#111111] text-[#111111] text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Archive className="w-4 h-4 shrink-0" />
            <span>
              Finalizar y exportar toda la casa ({completedFloorsCount}{' '}
              {completedFloorsCount === 1 ? 'piso listo' : 'pisos listos'})
            </span>
          </button>
        ) : null}
      </div>
    </main>
  );
};
