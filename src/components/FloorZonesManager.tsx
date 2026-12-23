import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';

interface FloorZonesManagerProps {
  floorNumber: number;
  zones: string[];
  onChangeZones: (nextZones: string[]) => void;
  compact?: boolean;
}

export const FloorZonesManager: React.FC<FloorZonesManagerProps> = ({
  floorNumber,
  zones,
  onChangeZones,
  compact = false,
}) => {
  const [newZone, setNewZone] = useState('');

  const handleAdd = () => {
    const trimmed = newZone.trim();
    if (!trimmed) return;
    if (zones.some((z) => z.toLowerCase() === trimmed.toLowerCase())) {
      setNewZone('');
      return;
    }
    onChangeZones([...zones, trimmed]);
    setNewZone('');
  };

  const handleRename = (index: number, value: string) => {
    const next = [...zones];
    next[index] = value;
    onChangeZones(next);
  };

  const handleBlurRename = (index: number) => {
    const trimmed = (zones[index] || '').trim();
    if (!trimmed) {
      const next = [...zones];
      next[index] = `Zona ${index + 1}`;
      onChangeZones(next);
      return;
    }
    if (trimmed !== zones[index]) {
      const next = [...zones];
      next[index] = trimmed;
      onChangeZones(next);
    }
  };

  const handleDelete = (index: number) => {
    if (zones.length <= 1) return;
    onChangeZones(zones.filter((_, i) => i !== index));
  };

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-[#111111]">
          Zonas · Piso {floorNumber}
        </span>
        <span className="text-[11px] font-mono text-[#737373] tabular-nums">
          {zones.length} {zones.length === 1 ? 'zona' : 'zonas'}
        </span>
      </div>

      <ul className="divide-y divide-slate-200/80 border border-slate-200 rounded-xl overflow-hidden bg-white">
        {zones.map((zone, idx) => (
          <li
            key={`floor-${floorNumber}-zone-${idx}`}
            className="flex items-center gap-2 pl-3 pr-1 min-h-[46px]"
          >
            <span className="font-mono text-[11px] text-[#737373] tabular-nums shrink-0">
              dest-{idx + 1}
            </span>
            <input
              type="text"
              value={zone}
              onChange={(e) => handleRename(idx, e.target.value)}
              onBlur={() => handleBlurRename(idx)}
              aria-label={`Nombre de zona ${idx + 1} del piso ${floorNumber}`}
              className="flex-1 min-w-0 min-h-[40px] px-2 rounded-lg bg-transparent focus:bg-[#FAFAFA] text-sm font-medium text-[#111111] focus:outline-none focus:ring-1 focus:ring-[#111111]/20"
            />
            <button
              type="button"
              onClick={() => handleDelete(idx)}
              disabled={zones.length <= 1}
              aria-label={`Eliminar zona ${zone}`}
              title={
                zones.length <= 1
                  ? 'Agrega otra zona antes de eliminar la única existente'
                  : `Eliminar ${zone}`
              }
              className="min-h-[44px] min-w-[44px] rounded-lg flex items-center justify-center text-[#737373] hover:text-[#FF5A1F] hover:bg-[#FFF5F2] disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>

      <div className="flex items-center gap-2">
        <input
          type="text"
          value={newZone}
          onChange={(e) => setNewZone(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder={
            floorNumber === 1
              ? 'Ej. Cocina, Comedor...'
              : 'Ej. Habitación principal, Baño...'
          }
          className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-[#E5E5E5] bg-white text-sm text-[#111111] placeholder:text-[#A3A3A3] focus:outline-none focus:border-[#111111]"
        />
        <button
          type="button"
          onClick={handleAdd}
          disabled={!newZone.trim()}
          className="min-h-[44px] px-3.5 rounded-xl border border-[#111111] bg-white hover:bg-[#F5F5F4] disabled:opacity-35 disabled:pointer-events-none text-xs font-bold text-[#111111] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Añadir</span>
        </button>
      </div>
    </div>
  );
};
