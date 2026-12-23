import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import { CapturedVideo, FloorLevel } from '../types';
import { formatBytes } from '../lib/image';
import { BlueprintPanel } from './BlueprintPanel';

interface VideoModeProps {
  propertyName: string;
  floor: FloorLevel;
  video: CapturedVideo | null;
  onSaveVideo: (next: CapturedVideo | null) => void;
  onSaveBlueprint: (blueprint: string, generatedAt: number) => void;
  onBackToMeasure: () => void;
  onContinueToPhotos: () => void;
}

function extensionFromFile(file: File): string {
  const nameExt = file.name.split('.').pop()?.toLowerCase();
  if (nameExt && /^[a-z0-9]{2,5}$/.test(nameExt)) {
    return nameExt;
  }
  if (file.type.includes('mp4')) return 'mp4';
  if (file.type.includes('quicktime')) return 'mov';
  if (file.type.includes('webm')) return 'webm';
  return 'mp4';
}

export const VideoMode: React.FC<VideoModeProps> = ({
  propertyName,
  floor,
  video,
  onSaveVideo,
  onSaveBlueprint,
  onBackToMeasure,
  onContinueToPhotos,
}) => {
  const nativeInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const previewUrl = useMemo(() => {
    if (!video) return null;
    return URL.createObjectURL(video.blob);
  }, [video]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleVideoFileSelected = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const ext = extensionFromFile(file);
    const filename = `piso-${floor.floorNumber}-video.${ext}`;

    const tempUrl = URL.createObjectURL(file);
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.src = tempUrl;

    const finalize = (durationSec: number | null) => {
      URL.revokeObjectURL(tempUrl);
      onSaveVideo({
        blob: file,
        extension: ext,
        mimeType: file.type || `video/${ext}`,
        filename,
        sizeBytes: file.size,
        durationSec,
        capturedAt: Date.now(),
        source: 'native',
      });
    };

    probe.onloadedmetadata = () => {
      finalize(Number.isFinite(probe.duration) ? Math.round(probe.duration) : null);
    };
    probe.onerror = () => finalize(null);
  };

  return (
    <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-32 space-y-5">
      {/* Hidden native camera video input */}
      <input
        ref={nativeInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        onChange={handleVideoFileSelected}
        className="sr-only"
      />
      {/* Hidden gallery/file upload input (no capture attr) */}
      <input
        ref={uploadInputRef}
        type="file"
        accept="video/*"
        onChange={handleVideoFileSelected}
        className="sr-only"
      />

      {/* Header */}
      <div className="bg-white rounded-2xl border border-[#E5E5E5] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <p className="text-[11px] font-mono font-bold text-[#737373] uppercase tracking-wide">
            Fase 2 de 3 · Piso {floor.floorNumber}
          </p>
          <h2 className="text-lg font-bold text-[#111111]">
            Video — {floor.name}
          </h2>
        </div>
        <span className="text-xs font-semibold text-[#FF5A1F] bg-[#FFF5F2] border border-[#FF5A1F]/25 rounded-lg px-2.5 py-1.5">
          Puerta de entrada · 2s/esquina
        </span>
      </div>

      {video && previewUrl ? (
        /* Captured / Uploaded Video Preview */
        <section className="bg-white rounded-2xl border border-[#111111]/20 overflow-hidden">
          <div className="bg-black aspect-video w-full flex items-center justify-center">
            <video
              src={previewUrl}
              controls
              playsInline
              className="w-full h-full max-h-[60dvh] object-contain"
            />
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-sm font-bold text-[#111111]">
                  {video.filename}
                </p>
                <p className="text-xs text-[#737373] tabular-nums mt-0.5">
                  {video.source === 'native' ? 'Video cargado / nativo' : 'Grabado en navegador'}
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {formatBytes(video.sizeBytes)}
                  {video.durationSec ? (
                    <>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {video.durationSec}s
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => nativeInputRef.current?.click()}
                className="min-h-[48px] px-4 rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F4] text-[#111111] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 shrink-0" />
                <span>Regrabar (0.5x)</span>
              </button>
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white hover:border-[#111111] text-[#111111] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4 shrink-0" />
                <span>Cambiar video</span>
              </button>
              <button
                type="button"
                onClick={() => onSaveVideo(null)}
                className="min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FFF5F2] hover:border-[#FF5A1F]/40 hover:text-[#FF5A1F] text-[#525252] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>Eliminar</span>
              </button>
            </div>
          </div>
        </section>
      ) : (
        /* Empty Capture / Upload Options */
        <section className="bg-white rounded-2xl border border-[#E5E5E5] p-5 sm:p-6 space-y-3">

          <button
            type="button"
            onClick={() => nativeInputRef.current?.click()}
            className="w-full min-h-[54px] px-5 rounded-xl bg-[#111111] hover:bg-[#262626] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer"
          >
            <Smartphone className="w-5 h-5 shrink-0" />
            <span>Grabar Video Nativo (0.5x)</span>
          </button>

          <button
            type="button"
            onClick={() => uploadInputRef.current?.click()}
            className="w-full min-h-[52px] px-5 rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F4] text-[#111111] text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4 shrink-0" />
            <span>Subir video de galería</span>
          </button>
        </section>
      )}

      {/* Blueprint Extraction Engine Panel */}
      <BlueprintPanel
        propertyName={propertyName}
        floor={floor}
        video={video}
        onSaveBlueprint={onSaveBlueprint}
      />

      {/* Sticky Bottom Phase Navigation Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] px-3 sm:px-4 pt-2.5 pb-safe">
        <div className="max-w-4xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToMeasure}
            className="min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white hover:border-[#111111] text-[#111111] text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Volver</span>
          </button>

          <button
            type="button"
            onClick={onContinueToPhotos}
            className="flex-1 sm:flex-initial sm:ml-auto min-h-[48px] px-5 sm:px-6 rounded-xl bg-[#111111] hover:bg-[#262626] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>Siguiente: Fotos</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </main>
  );
};
