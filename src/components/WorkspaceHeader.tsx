import React from 'react';
import {
  Archive,
  Camera,
  Check,
  ChevronLeft,
  Plus,
  Ruler,
  Video,
} from 'lucide-react';
import { FloorLevel, FloorPhase, WorkspaceTab } from '../types';

interface WorkspaceHeaderProps {
  floors: FloorLevel[];
  activeFloor: FloorLevel;
  activeTab: Exclude<WorkspaceTab, 'config'>;
  hasPlan: boolean;
  hasVideo: boolean;
  photosDoneCount: number;
  photosTotalCount: number;
  completedFloorsCount: number;
  onSelectFloor: (floorId: string) => void;
  onAddFloor: () => void;
  onSelectPhase: (phase: FloorPhase) => void;
  onOpenSummary: () => void;
  onBackToConfig: () => void;
  rightAction?: React.ReactNode;
}

const PHASE_LABELS: Record<FloorPhase, string> = {
  1: 'Medición',
  2: 'Video',
  3: 'Fotos',
};

export const WorkspaceHeader: React.FC<WorkspaceHeaderProps> = ({
  floors,
  activeFloor,
  activeTab,
  hasPlan,
  hasVideo,
  photosDoneCount,
  photosTotalCount,
  completedFloorsCount,
  onSelectFloor,
  onAddFloor,
  onSelectPhase,
  onOpenSummary,
  onBackToConfig,
  rightAction,
}) => {
  const activePhase: FloorPhase | null =
    activeTab === 'medidor'
      ? 1
      : activeTab === 'video'
        ? 2
        : activeTab === 'fotos'
          ? 3
          : null;

  const phases: Array<{
    phase: FloorPhase;
    label: string;
    icon: React.FC<{ className?: string }>;
    complete: boolean;
    badge?: string;
  }> = [
    { phase: 1, label: 'Medición', icon: Ruler, complete: hasPlan },
    { phase: 2, label: 'Video', icon: Video, complete: hasVideo },
    {
      phase: 3,
      label: 'Fotos',
      icon: Camera,
      complete: photosTotalCount > 0 && photosDoneCount >= photosTotalCount,
      badge: `${photosDoneCount}/${photosTotalCount}`,
    },
  ];

  return (
    <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#E5E5E5] pt-safe">
      {/* Row 1: Back + Horizontal Floor Selector + House Summary */}
      <div className="max-w-6xl mx-auto px-2 sm:px-6 h-13 flex items-center gap-1.5 sm:gap-3">
        <button
          type="button"
          onClick={onBackToConfig}
          className="min-h-[44px] min-w-[44px] px-1.5 flex items-center justify-center rounded-xl text-[#111111] hover:bg-[#F5F5F4] transition-colors shrink-0 cursor-pointer"
          aria-label="Volver a configuración"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        {/* Scrollable floor selector pills */}
        <div
          role="tablist"
          aria-label="Selector de pisos"
          className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1"
        >
          {floors.map((floor) => {
            const isActive =
              floor.id === activeFloor.id && activeTab !== 'exportar';
            const isDone = floor.status === 'completed';
            return (
              <button
                key={floor.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectFloor(floor.id)}
                className={`min-h-[44px] px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#111111] text-white'
                    : isDone
                      ? 'bg-[#FFF5F2] text-[#111111] border border-[#FF5A1F]/40 hover:bg-[#FFEBE3]'
                      : 'bg-[#F5F5F4] text-[#525252] border border-transparent hover:bg-[#E5E5E5]'
                }`}
              >
                {isDone ? (
                  <Check
                    className={`w-3.5 h-3.5 stroke-[2.75] shrink-0 text-[#FF5A1F]`}
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isActive ? 'bg-[#FF5A1F]' : 'bg-[#A3A3A3]'
                    }`}
                  />
                )}
                <span>Piso {floor.floorNumber}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onAddFloor}
            aria-label="Agregar piso"
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-full border border-dashed border-[#A3A3A3] bg-white hover:border-[#111111] hover:bg-[#FAFAFA] text-[#111111] text-xs font-bold flex items-center justify-center gap-1 shrink-0 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Agregar piso</span>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenSummary}
            aria-label="Resumen y exportación de la casa"
            className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              activeTab === 'exportar'
                ? 'bg-[#111111] text-white'
                : 'text-[#111111] hover:bg-[#F5F5F4] border border-[#E5E5E5]'
            }`}
          >
            <Archive className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Casa</span>
            {completedFloorsCount > 0 ? (
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  activeTab === 'exportar' ? 'text-[#FF5A1F]' : 'text-[#FF5A1F]'
                }`}
              >
                {completedFloorsCount}/{floors.length}
              </span>
            ) : null}
          </button>
          {rightAction}
        </div>
      </div>

      {/* Row 2: Compact 3-phase cycle progress inside active floor */}
      {activePhase !== null ? (
        <div className="max-w-6xl mx-auto px-3 sm:px-6 pb-2 space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-bold text-[#111111] truncate">
              Piso {activeFloor.floorNumber} · Fase {activePhase} de 3:{' '}
              <span className="text-[#525252] font-semibold">
                {PHASE_LABELS[activePhase]}
              </span>
            </span>
            <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
              {([1, 2, 3] as FloorPhase[]).map((n) => (
                <span
                  key={n}
                  className={`h-1.5 rounded-full transition-all ${
                    n === activePhase
                      ? 'w-5 bg-[#FF5A1F]'
                      : n < activePhase
                        ? 'w-2.5 bg-[#111111]'
                        : 'w-2.5 bg-[#E5E5E5]'
                  }`}
                />
              ))}
            </div>
          </div>

          <nav
            aria-label={`Fases de Piso ${activeFloor.floorNumber}`}
            className="grid grid-cols-3 gap-1"
          >
            {phases.map((item) => {
              const Icon = item.icon;
              const isCurrent = activePhase === item.phase;
              return (
                <button
                  key={item.phase}
                  type="button"
                  onClick={() => onSelectPhase(item.phase)}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={`min-h-[44px] px-2 rounded-xl flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    isCurrent
                      ? 'bg-[#FF5A1F] text-white'
                      : item.complete
                        ? 'bg-[#F5F5F4] text-[#111111] hover:bg-[#E5E5E5]'
                        : 'bg-[#FAFAFA] text-[#737373] hover:bg-[#F5F5F4] hover:text-[#111111]'
                  }`}
                >
                  {item.complete && !isCurrent ? (
                    <Check className="w-3.5 h-3.5 text-[#FF5A1F] stroke-[2.75] shrink-0" />
                  ) : (
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">
                    {item.phase}. {item.label}
                  </span>
                  {item.badge ? (
                    <span
                      className={`hidden sm:inline font-mono text-[10px] tabular-nums ${
                        isCurrent ? 'text-white/85' : 'text-[#737373]'
                      }`}
                    >
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>
      ) : null}
    </header>
  );
};
