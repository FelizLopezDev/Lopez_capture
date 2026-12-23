import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { CapturedVideo, FloorLevel } from '../types';
import {
  downloadBlueprintMarkdown,
  requestBlueprintFromVideo,
  wrapBlueprintForAntigravity,
} from '../lib/blueprint';
import { copyTextToClipboard } from '../lib/export';

interface BlueprintPanelProps {
  propertyName: string;
  floor: FloorLevel;
  video: CapturedVideo | null;
  onSaveBlueprint: (blueprint: string, generatedAt: number) => void;
}

export const BlueprintPanel: React.FC<BlueprintPanelProps> = ({
  propertyName,
  floor,
  video,
  onSaveBlueprint,
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const hasBlueprint = Boolean(floor.blueprint && floor.blueprint.trim().length > 0);

  const handleGenerate = async () => {
    if (!video || isGenerating) return;
    setIsGenerating(true);
    setErrorMsg(null);
    setDownloadNotice(null);

    try {
      const result = await requestBlueprintFromVideo({
        video,
        propertyName,
        floor,
      });
      onSaveBlueprint(result.blueprint, result.generatedAt);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el Blueprint. Intenta nuevamente.',
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopyForAntigravity = async () => {
    if (!floor.blueprint) return;
    const wrapped = wrapBlueprintForAntigravity(
      propertyName,
      floor,
      floor.blueprint,
    );
    const ok = await copyTextToClipboard(wrapped);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  };

  const handleDownloadMd = () => {
    if (!floor.blueprint) return;
    const filename = downloadBlueprintMarkdown(
      propertyName,
      floor,
      floor.blueprint,
    );
    setDownloadNotice(`Archivo descargado: ${filename}`);
    window.setTimeout(() => setDownloadNotice(null), 4000);
  };

  return (
    <section className="bg-white rounded-2xl border border-[#E5E5E5] p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm sm:text-base font-bold text-[#111111]">
            Blueprint · Antigravity
          </h3>
        </div>

        {hasBlueprint && video ? (
          <button
            type="button"
            onClick={handleGenerate}
            disabled={isGenerating}
            aria-label="Regenerar Blueprint"
            className="min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] hover:border-[#111111] text-xs font-semibold text-[#111111] flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Regenerar</span>
          </button>
        ) : null}
      </div>

      {/* Primary Generate Trigger */}
      {!hasBlueprint ? (
        <button
          type="button"
          onClick={handleGenerate}
          disabled={!video || isGenerating}
          className="w-full min-h-[54px] px-5 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] disabled:bg-[#F5F5F4] disabled:text-[#A3A3A3] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer disabled:cursor-not-allowed"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin shrink-0" />
              <span>Analizando video recorrido...</span>
            </>
          ) : (
            <span>Generar Blueprint para Antigravity</span>
          )}
        </button>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="text-xs font-medium text-[#111111] bg-[#FFF5F2] border border-[#FF5A1F]/40 rounded-xl px-3.5 py-3"
        >
          {errorMsg}
        </div>
      ) : null}

      {downloadNotice ? (
        <p className="text-xs font-semibold text-[#111111] bg-[#F5F5F4] border border-[#E5E5E5] rounded-xl px-3.5 py-2.5">
          {downloadNotice}
        </p>
      ) : null}

      {/* Generated Blueprint Output + Actions */}
      {hasBlueprint && floor.blueprint ? (
        <div className="space-y-3">
          {isGenerating ? (
            <div className="flex items-center gap-2 text-xs font-semibold text-[#FF5A1F]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Actualizando Blueprint desde el video...</span>
            </div>
          ) : null}

          <pre className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E5E5E5] font-mono text-[12px] leading-relaxed text-[#111111] whitespace-pre-wrap max-h-96 overflow-y-auto">
            {floor.blueprint}
          </pre>

          <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
            <button
              type="button"
              onClick={handleCopyForAntigravity}
              className={`flex-1 min-h-[52px] px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                copied
                  ? 'bg-[#111111] text-white'
                  : 'bg-[#FF5A1F] hover:bg-[#E04A14] text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 stroke-[2.75] shrink-0" />
                  <span>¡Copiado para Antigravity!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" />
                  <span>Copiar Prompt + Blueprint para Antigravity</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadMd}
              className="min-h-[52px] px-4 rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F4] text-[#111111] text-sm font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>Descargar Blueprint (.md)</span>
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
