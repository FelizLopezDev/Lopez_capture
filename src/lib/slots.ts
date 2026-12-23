import { ExtraSlotDef, PhotoSlot, ProjectConfig } from '../types';

export function slugifyCode(value: string): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized || 'ZONA';
}

export function slugifyFilename(value: string): string {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || 'espacio';
}

function buildFiveEssentialSlots(zoneName: string, prefix: string | null): PhotoSlot[] {
  const p = prefix ? `${prefix}_` : '';
  const groupTitle = prefix ? `Zona: ${zoneName}` : '5 Planos esenciales';

  return [
    {
      id: `${p}TOP_01_DESDE_ARRIBA`,
      code: `${p}TOP_01_DESDE_ARRIBA`,
      category: 'superior',
      groupTitle,
      zoneName,
      tip: 'Elevada ~35°–45°',
      optional: false,
    },
    {
      id: `${p}INT_01_ESQUINA_A`,
      code: `${p}INT_01_ESQUINA_A`,
      category: 'esquina',
      groupTitle,
      zoneName,
      tip: 'Esquina A → opuesta',
      optional: false,
    },
    {
      id: `${p}INT_02_ESQUINA_B`,
      code: `${p}INT_02_ESQUINA_B`,
      category: 'esquina',
      groupTitle,
      zoneName,
      tip: 'Esquina B → opuesta',
      optional: false,
    },
    {
      id: `${p}INT_03_ESQUINA_C`,
      code: `${p}INT_03_ESQUINA_C`,
      category: 'esquina',
      groupTitle,
      zoneName,
      tip: 'Esquina C → opuesta',
      optional: false,
    },
    {
      id: `${p}INT_04_ESQUINA_D`,
      code: `${p}INT_04_ESQUINA_D`,
      category: 'esquina',
      groupTitle,
      zoneName,
      tip: 'Esquina D → opuesta',
      optional: false,
    },
  ];
}

export function generatePhotoSlots(
  config: ProjectConfig,
  extraSlots: ExtraSlotDef[] = [],
): PhotoSlot[] {
  const cleanZones = config.zones.map((z) => z.trim()).filter(Boolean);
  const zonesToUse =
    cleanZones.length > 0
      ? cleanZones
      : [config.spaceType === 'salon' ? 'Salón Principal' : 'Sala'];

  const slots: PhotoSlot[] = [];

  if (zonesToUse.length === 1) {
    // Clean exact 5-shot codes when capturing a single space/zone
    slots.push(...buildFiveEssentialSlots(zonesToUse[0], null));
  } else {
    const usedPrefixes = new Set<string>();
    zonesToUse.forEach((zoneName) => {
      let prefix = slugifyCode(zoneName);
      if (usedPrefixes.has(prefix)) {
        let suffix = 2;
        while (usedPrefixes.has(`${prefix}_${suffix}`)) {
          suffix += 1;
        }
        prefix = `${prefix}_${suffix}`;
      }
      usedPrefixes.add(prefix);
      slots.push(...buildFiveEssentialSlots(zoneName, prefix));
    });
  }

  // Append user-added extra shots
  extraSlots.forEach((extra) => {
    slots.push({
      id: extra.id,
      code: extra.code,
      category: 'extra',
      groupTitle: 'Fotos extra',
      tip: extra.tip,
      optional: true,
      isExtra: true,
    });
  });

  return slots;
}

export function groupSlots(slots: PhotoSlot[]): Array<{ title: string; slots: PhotoSlot[] }> {
  const groups: Array<{ title: string; slots: PhotoSlot[] }> = [];
  for (const slot of slots) {
    const existing = groups.find((g) => g.title === slot.groupTitle);
    if (existing) {
      existing.slots.push(slot);
    } else {
      groups.push({ title: slot.groupTitle, slots: [slot] });
    }
  }
  return groups;
}
