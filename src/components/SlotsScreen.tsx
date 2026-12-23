import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
} from 'lucide-react';
import { CapturedPhoto, FloorLevel, PhotoSlot } from '../types';
import { groupSlots } from '../lib/slots';
import { FloorZonesManager } from './FloorZonesManager';

interface SlotsScreenProps {
  floor: FloorLevel;
  slots: PhotoSlot[];
  photos: Record<string, CapturedPhoto>;
  skippedIds: string[];
  onOpenSlotCamera: (slot: PhotoSlot) => void;
  onToggleSkip: (slotId: string) => void;
  onAddExtraSlot: (tip: string) => void;
  onRemoveExtraSlot: (slotId: string) => void;
  onChangeZones: (nextZones: string[]) => void;
  onUpdateFloorMeta: (patch: {
    name?: string;
    anchorNote?: string;
    referenceTileM?: number | null;
    ceilingHeightM?: number;
  }) => void;
  onBackToVideo: () => void;
  onCompleteFloor: () => void;
}

export const SlotsScreen: React.FC<SlotsScreenProps> = ({
  floor,
  slots,
  photos,
  skippedIds,
  onOpenSlotCamera,
  onToggleSkip,
  onAddExtraSlot,
  onRemoveExtraSlot,
  onChangeZones,
  onUpdateFloorMeta,
  onBackToVideo,
  onCompleteFloor,
}) => {
  const [showAddExtra, setShowAddExtra] = useState(false);
  const [extraNote, setExtraNote] = useState('');
  const [showFloorMeta, setShowFloorMeta] = useState(false);

  const capturedCount = useMemo(
    () => slots.filter((s) => Boolean(photos[s.id])).length,
    [slots, photos],
  );
  const groups = useMemo(() => groupSlots(slots), [slots]);

  const handleSubmitExtra = (e: React.FormEvent) => {
    e.preventDefault();
    const note = extraNote.trim() || 'Detalle adicional de material, mueble o acceso.';
    onAddExtraSlot(note);
    setExtraNote('');
    setShowAddExtra(false);
  };

  return (
    <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-5 pb-32 space-y-5">
      {/* Floor info header & quick zones/metadata toggle */}
      <div className="bg-white rounded-2xl border border-[#E5E5E5] overflow-hidden">
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-mono font-bold text-slate-500 uppercase tracking-wide">
              Fase 3 de 3 · Piso {floor.floorNumber}
            </p>
            <h2 className="text-base font-bold text-[#111111] truncate">
              {floor.name} — Fotos ({capturedCount}/{slots.length})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setShowFloorMeta((prev) => !prev)}
            className="min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] hover:border-[#111111]/40 text-xs font-semibold text-[#111111] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showFloorMeta ? 'Ocultar' : `Zonas (${floor.zones.length})`}
          </button>
        </div>

        {showFloorMeta ? (
          <div className="px-4 pb-4 pt-3 border-t border-slate-100 bg-[#FAFAFA]/60 space-y-4">
            <FloorZonesManager
              floorNumber={floor.floorNumber}
              zones={floor.zones}
              onChangeZones={onChangeZones}
              compact
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#E5E5E5]/80">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-xs font-semibold text-[#111111]">
                  Nombre del nivel
                </label>
                <input
                  type="text"
                  value={floor.name}
                  onChange={(e) => onUpdateFloorMeta({ name: e.target.value })}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] focus:outline-none focus:border-[#111111]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[#111111]">
                  Medida loseta / ref. (m)
                </label>
                <input
                  type="number"
                  inputMode="decimal"
                  step="0.05"
                  min="0"
                  placeholder="Ej. 0.60"
                  value={floor.referenceTileM ?? ''}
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
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white font-mono text-sm text-[#111111] placeholder:text-slate-400 focus:outline-none focus:border-[#111111]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[#111111]">
                Nota de alineación / escalera (anchorNote)
              </label>
              <input
                type="text"
                value={floor.anchorNote}
                onChange={(e) => onUpdateFloorMeta({ anchorNote: e.target.value })}
                placeholder="Ej. Hueco de escalera en pared norte"
                className="w-full min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] placeholder:text-slate-400 focus:outline-none focus:border-[#111111]"
              />
            </div>
          </div>
        ) : null}
      </div>

      {/* Slot Groups */}
      <div className="space-y-6">
        {groups.map((group) => {
          const groupDone = group.slots.filter((s) => Boolean(photos[s.id])).length;
          return (
            <section key={group.title} className="space-y-2.5">
              <div className="flex items-baseline justify-between px-1">
                <h3 className="text-sm font-bold text-[#111111]">{group.title}</h3>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {groupDone}/{group.slots.length}
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {group.slots.map((slot) => {
                  const photo = photos[slot.id];
                  const isSkipped = !photo && skippedIds.includes(slot.id);

                  return (
                    <article
                      key={slot.id}
                      className={`rounded-2xl border transition-colors p-3 sm:p-3.5 flex items-center gap-3 ${
                        photo
                          ? 'bg-white border-[#FF5A1F]/40'
                          : isSkipped
                            ? 'bg-[#F5F5F4]/80 border-[#E5E5E5] opacity-75'
                            : 'bg-white border-[#E5E5E5]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenSlotCamera(slot)}
                        className="relative w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-xl overflow-hidden bg-[#F5F5F4] border border-[#E5E5E5] shrink-0 flex items-center justify-center group cursor-pointer"
                        aria-label={`Abrir cámara para ${slot.code}`}
                      >
                        {photo ? (
                          <>
                            <img
                              src={photo.dataUrl}
                              alt={`Miniatura ${slot.code}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <span
                              className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-[#FF5A1F] text-white flex items-center justify-center shadow-sm"
                              aria-hidden="true"
                            >
                              <Check className="w-3 h-3 stroke-[3]" />
                            </span>
                          </>
                        ) : (
                          <Camera
                            className={`w-6 h-6 transition-transform group-active:scale-95 ${
                              isSkipped ? 'text-slate-300' : 'text-slate-400'
                            }`}
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span
                            className={`font-mono text-xs sm:text-[13px] font-semibold break-all ${
                              isSkipped ? 'line-through text-slate-500' : 'text-[#111111]'
                            }`}
                          >
                            {slot.code}
                          </span>
                          {slot.category === 'superior' ? (
                            <span className="text-[11px] font-medium text-slate-500">
                              Elevada
                            </span>
                          ) : slot.optional ? (
                            <span className="text-[11px] font-medium text-slate-400">
                              Extra
                            </span>
                          ) : null}
                        </div>

                        <p className="text-xs sm:text-[13px] text-slate-600 leading-snug line-clamp-2">
                          {slot.tip}
                        </p>

                        <div className="pt-1 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenSlotCamera(slot)}
                            className={`min-h-[44px] px-3.5 rounded-xl text-xs sm:text-[13px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                              photo
                                ? 'bg-[#F5F5F4] text-[#111111] hover:bg-slate-200'
                                : 'bg-[#111111] text-white hover:bg-[#262626]'
                            }`}
                          >
                            {photo ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                <span>Repetir</span>
                              </>
                            ) : (
                              <>
                                <Camera className="w-3.5 h-3.5 shrink-0" />
                                <span>Capturar</span>
                              </>
                            )}
                          </button>

                          {!photo ? (
                            <button
                              type="button"
                              onClick={() => onToggleSkip(slot.id)}
                              className="min-h-[44px] px-3 rounded-xl text-xs sm:text-[13px] font-medium text-slate-600 hover:text-[#111111] hover:bg-[#F5F5F4] flex items-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <SkipForward className="w-3.5 h-3.5 shrink-0" />
                              <span>{isSkipped ? 'Reactivar' : 'Saltar'}</span>
                            </button>
                          ) : null}

                          {slot.isExtra ? (
                            <button
                              type="button"
                              onClick={() => onRemoveExtraSlot(slot.id)}
                              aria-label={`Eliminar ${slot.code}`}
                              className="min-h-[44px] min-w-[44px] ml-auto rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* + Agregar foto extra */}
      {showAddExtra ? (
        <form
          onSubmit={handleSubmitExtra}
          className="bg-white rounded-2xl border border-[#E5E5E5] p-4 space-y-3"
        >
          <label
            htmlFor="extra-shot-note"
            className="block text-sm font-semibold text-[#111111]"
          >
            Descripción breve de la foto extra
          </label>
          <input
            id="extra-shot-note"
            type="text"
            value={extraNote}
            onChange={(e) => setExtraNote(e.target.value)}
            placeholder="Ej. Detalle del piso de madera, ventana lateral..."
            className="w-full min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-[#FAFAFA] text-sm text-[#111111] focus:outline-none focus:bg-white focus:border-[#111111]"
            autoFocus
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowAddExtra(false);
                setExtraNote('');
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[#E5E5E5] text-sm font-semibold text-slate-700 hover:bg-[#FAFAFA] cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 min-h-[44px] px-4 rounded-xl bg-[#111111] hover:bg-[#262626] text-white text-sm font-semibold cursor-pointer"
            >
              Crear slot extra
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setShowAddExtra(true)}
          className="w-full min-h-[48px] px-4 rounded-xl border border-dashed border-[#E5E5E5] bg-white hover:border-[#111111] hover:bg-[#FAFAFA] text-sm font-semibold text-[#111111] flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Agregar foto extra en Piso {floor.floorNumber}</span>
        </button>
      )}

      {/* Sticky Bottom Phase 3 Completion Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] px-3 sm:px-4 pt-2.5 pb-safe">
        <div className="max-w-5xl mx-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToVideo}
            className="min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white hover:bg-[#FAFAFA] text-[#111111] text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Volver</span>
          </button>

          <button
            type="button"
            onClick={onCompleteFloor}
            className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer text-center leading-tight"
          >
            <Check className="w-4 h-4 stroke-[2.75] shrink-0" />
            <span>Finalizar Piso {floor.floorNumber}</span>
          </button>
        </div>
      </div>
    </main>
  );
};
