import React, { useState } from 'react';
import {
  ArrowRight,
  Box,
  Building2,
  Home,
  Layers,
  Plus,
  X,
} from 'lucide-react';
import { CaptureScope, FloorCount, ProjectConfig, SpaceType } from '../types';
import { DEFAULT_CEILING_HEIGHT_M } from '../lib/geometry';

interface ConfigScreenProps {
  config: ProjectConfig;
  onChange: (next: ProjectConfig) => void;
  onStart: () => void;
}

const FLOOR_OPTIONS: FloorCount[] = ['1', '2', '3+'];

export const ConfigScreen: React.FC<ConfigScreenProps> = ({
  config,
  onChange,
  onStart,
}) => {
  const [newZone, setNewZone] = useState('');
  const [nameError, setNameError] = useState('');

  const handleSpaceTypeChange = (spaceType: SpaceType) => {
    const nextZones = [...config.zones];
    if (spaceType === 'salon' && nextZones.length === 1 && nextZones[0] === 'Sala') {
      nextZones[0] = 'Salón Principal';
    } else if (
      spaceType === 'casa' &&
      nextZones.length === 1 &&
      nextZones[0] === 'Salón Principal'
    ) {
      nextZones[0] = 'Sala';
    }
    onChange({ ...config, spaceType, zones: nextZones });
  };

  const handleAddZone = () => {
    const trimmed = newZone.trim();
    if (!trimmed) return;
    if (config.zones.some((z) => z.toLowerCase() === trimmed.toLowerCase())) {
      setNewZone('');
      return;
    }
    onChange({ ...config, zones: [...config.zones, trimmed] });
    setNewZone('');
  };

  const handleRemoveZone = (index: number) => {
    if (config.zones.length <= 1) return;
    const nextZones = config.zones.filter((_, idx) => idx !== index);
    onChange({ ...config, zones: nextZones });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!config.name.trim()) {
      setNameError('Nombre requerido.');
      return;
    }
    if (config.zones.length === 0) {
      onChange({
        ...config,
        zones: [config.spaceType === 'salon' ? 'Salón Principal' : 'Sala'],
      });
    }
    setNameError('');
    onStart();
  };

  return (
    <div className="min-h-[100dvh] flex flex-col bg-white text-[#111111]">
      <header className="sticky top-0 z-20 bg-white/95 backdrop-blur-md border-b border-[#E5E5E5] pt-safe">
        <div className="max-w-xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <span className="text-lg font-bold tracking-tight text-[#111111] whitespace-nowrap shrink-0">
            Lopez Capture
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 lg:pb-12">
        <form
          id="config-form"
          onSubmit={handleSubmit}
          className="space-y-6"
        >
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111111] text-balance">
            Nuevo levantamiento
          </h1>

            <div className="bg-white rounded-2xl border border-[#E5E5E5] p-5 sm:p-6 space-y-6">
              {/* Nombre del espacio */}
              <div className="space-y-2">
                <label
                  htmlFor="space-name"
                  className="block text-sm font-semibold text-[#111111]"
                >
                  Nombre del espacio
                </label>
                <input
                  id="space-name"
                  type="text"
                  value={config.name}
                  onChange={(e) => {
                    onChange({ ...config, name: e.target.value });
                    if (nameError) setNameError('');
                  }}
                  placeholder={
                    config.spaceType === 'salon'
                      ? 'Ej. Salón Jardín Real'
                      : 'Ej. Sala'
                  }
                  className={`w-full min-h-[48px] px-4 rounded-xl border bg-[#FAFAFA]/70 text-[15px] text-[#111111] placeholder:text-slate-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#111111]/15 transition-colors ${
                    nameError
                      ? 'border-red-500 focus:border-red-500'
                      : 'border-[#E5E5E5] focus:border-[#111111]'
                  }`}
                />
                {nameError ? (
                  <p className="text-xs font-medium text-red-600">{nameError}</p>
                ) : null}
              </div>

              {/* Alcance de la maqueta */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-[#111111]">
                  Alcance de la maqueta
                </span>
                <div
                  role="radiogroup"
                  aria-label="Alcance de la maqueta"
                  className="grid grid-cols-2 gap-2 p-1 bg-[#F5F5F4] rounded-xl"
                >
                  {(
                    [
                      { id: 'aislado', label: 'Espacio aislado', icon: Box },
                      { id: 'completa', label: 'Construcción completa', icon: Layers },
                    ] as const
                  ).map((option) => {
                    const Icon = option.icon;
                    const active = config.captureScope === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          onChange({
                            ...config,
                            captureScope: option.id as CaptureScope,
                          })
                        }
                        className={`min-h-[48px] px-2.5 py-2 rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 sm:gap-2 transition-all text-center leading-tight cursor-pointer ${
                          active
                            ? 'bg-[#111111] text-white shadow-sm'
                            : 'text-slate-700 hover:text-[#111111]'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tipo de espacio */}
              <div className="space-y-2">
                <span className="block text-sm font-semibold text-[#111111]">
                  Tipo
                </span>
                <div
                  role="radiogroup"
                  aria-label="Tipo de espacio"
                  className="grid grid-cols-2 gap-2 p-1 bg-[#F5F5F4] rounded-xl"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={config.spaceType === 'casa'}
                    onClick={() => handleSpaceTypeChange('casa')}
                    className={`min-h-[46px] px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                      config.spaceType === 'casa'
                        ? 'bg-[#111111] text-white shadow-sm'
                        : 'text-slate-700 hover:text-[#111111]'
                    }`}
                  >
                    <Home className="w-4 h-4 shrink-0" />
                    <span className="truncate">Casa / Inmueble</span>
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={config.spaceType === 'salon'}
                    onClick={() => handleSpaceTypeChange('salon')}
                    className={`min-h-[46px] px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-all whitespace-nowrap cursor-pointer ${
                      config.spaceType === 'salon'
                        ? 'bg-[#111111] text-white shadow-sm'
                        : 'text-slate-700 hover:text-[#111111]'
                    }`}
                  >
                    <Building2 className="w-4 h-4 shrink-0" />
                    <span className="truncate">Salón / Evento</span>
                  </button>
                </div>
              </div>

              {/* Altura estimada de techo + Pisos */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label
                    htmlFor="ceiling-height"
                    className="block text-sm font-semibold text-[#111111]"
                  >
                    Altura de techo (m)
                  </label>
                  <div className="relative">
                    <input
                      id="ceiling-height"
                      type="number"
                      inputMode="decimal"
                      step="0.05"
                      min="1.5"
                      max="15"
                      value={config.ceilingHeightM || DEFAULT_CEILING_HEIGHT_M}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (Number.isFinite(val)) {
                          onChange({ ...config, ceilingHeightM: val });
                        }
                      }}
                      className="w-full min-h-[48px] pl-4 pr-10 rounded-xl border border-[#E5E5E5] bg-white font-mono text-sm font-semibold text-[#111111] focus:outline-none focus:border-[#111111]"
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                      m
                    </span>
                  </div>
                </div>

                {config.captureScope === 'completa' ? (
                  <div className="space-y-2">
                    <span className="block text-sm font-semibold text-[#111111]">
                      Pisos
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Número de pisos"
                      className="grid grid-cols-3 gap-2"
                    >
                      {FLOOR_OPTIONS.map((option) => {
                        const active = config.floors === option;
                        return (
                          <button
                            key={option}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => onChange({ ...config, floors: option })}
                            className={`min-h-[48px] rounded-xl border text-sm font-semibold tabular-nums transition-all cursor-pointer ${
                              active
                                ? 'bg-[#111111] border-[#111111] text-white'
                                : 'bg-white border-[#E5E5E5] text-[#111111] hover:border-[#111111]/50'
                            }`}
                          >
                            {option}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Zonas */}
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor="add-zone-input"
                    className="text-sm font-semibold text-[#111111]"
                  >
                    Zonas
                  </label>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {config.zones.length}{' '}
                    {config.zones.length === 1 ? 'zona' : 'zonas'}
                  </span>
                </div>

                <ul className="divide-y divide-slate-100 border border-[#E5E5E5] rounded-xl overflow-hidden bg-[#FAFAFA]/40">
                  {config.zones.map((zone, idx) => (
                    <li
                      key={`${zone}-${idx}`}
                      className="flex items-center justify-between gap-3 pl-4 pr-1.5 min-h-[48px]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                          dest-{idx + 1}
                        </span>
                        <span className="text-sm font-medium text-[#111111] truncate">
                          {zone}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveZone(idx)}
                        disabled={config.zones.length <= 1}
                        aria-label={`Quitar zona ${zone}`}
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </li>
                  ))}
                </ul>

                <div className="flex items-center gap-2">
                  <input
                    id="add-zone-input"
                    type="text"
                    value={newZone}
                    onChange={(e) => setNewZone(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddZone();
                      }
                    }}
                    placeholder={
                      config.spaceType === 'salon'
                        ? 'Ej. Pista, Jardín, Terraza...'
                        : 'Ej. Cocina, Comedor, Recámara...'
                    }
                    className="flex-1 min-w-0 min-h-[48px] px-4 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] placeholder:text-slate-400 focus:outline-none focus:border-[#111111] focus:ring-2 focus:ring-[#111111]/15"
                  />
                  <button
                    type="button"
                    onClick={handleAddZone}
                    disabled={!newZone.trim()}
                    className="min-h-[48px] px-4 rounded-xl border border-[#111111] text-[#111111] bg-white hover:bg-[#FAFAFA] disabled:opacity-40 disabled:pointer-events-none text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    <span>Agregar</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="hidden lg:block">
              <button
                type="submit"
                className="w-full min-h-[54px] px-6 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer"
              >
                <span>Abrir Espacio de Captura</span>
                <ArrowRight className="w-5 h-5" />
              </button>
            </div>
        </form>
      </main>

      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-20 bg-white/95 backdrop-blur-md border-t border-[#E5E5E5] px-4 pt-3 pb-safe">
        <button
          type="submit"
          form="config-form"
          className="w-full min-h-[52px] px-5 rounded-xl bg-[#FF5A1F] hover:bg-[#E04A14] text-white text-base font-bold flex items-center justify-center gap-2 transition-colors active:scale-[0.99] cursor-pointer"
        >
          <span>Abrir Espacio de Captura</span>
          <ArrowRight className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};
