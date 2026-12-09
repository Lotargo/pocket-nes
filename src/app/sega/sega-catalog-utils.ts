import type {
  CartridgeItem,
  CatalogGameEntry,
  SegaButtonName,
  StoredUserRomMeta,
} from './sega-types';

const DEFAULT_ACCENTS = ['#8B5CF6', '#0EA5E9', '#10B981', '#F59E0B', '#E11D48'];

export type RetroPadButton =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'y'
  | 'b'
  | 'a'
  | 'l'
  | 'x'
  | 'r'
  | 'start'
  | 'select';

/**
 * Maps Sega 6-button controller inputs to RetroArch RetroPad buttons used by genesis_plus_gx:
 * Bottom row: A -> y, B -> b, C -> a
 * Top row:    X -> l, Y -> x, Z -> r
 */
const SEGA_TO_RETROPAD: Record<SegaButtonName, RetroPadButton> = {
  UP: 'up',
  DOWN: 'down',
  LEFT: 'left',
  RIGHT: 'right',
  A: 'y',
  B: 'b',
  C: 'a',
  X: 'l',
  Y: 'x',
  Z: 'r',
  START: 'start',
  MODE: 'select',
};

export function mapSegaButtonToRetroPad(button: SegaButtonName): RetroPadButton {
  return SEGA_TO_RETROPAD[button];
}

export function sanitizeRomTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.(bin|md|gen|smd|sms|gg)$/i, '');
  const withoutTags = withoutExt
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return withoutTags || 'Sega 16-bit ROM';
}

export function formatRomSize(sizeBytes: number): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} Б`;
  }
  const kb = sizeBytes / 1024;
  if (kb < 1024) {
    return `${Math.round(kb)} КБ`;
  }
  return `${(kb / 1024).toFixed(1)} МБ`;
}

export function createUserCartridgeId(fileName: string, nowMs: number): string {
  const slug = sanitizeRomTitle(fileName)
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  return `user-${slug || 'rom'}-${nowMs.toString(36)}`;
}

export function extractFileName(romPath: string): string {
  const parts = romPath.split('/');
  return parts[parts.length - 1] || 'game.bin';
}

export function mergeCatalogWithUserRoms(
  catalogEntries: readonly CatalogGameEntry[],
  userRoms: readonly StoredUserRomMeta[],
  savedStateIds: ReadonlySet<string>
): CartridgeItem[] {
  const slotOverrides = new Map<string, StoredUserRomMeta>();
  const standaloneUserRoms: StoredUserRomMeta[] = [];

  for (const rom of userRoms) {
    if (rom.slotId) {
      slotOverrides.set(rom.slotId, rom);
    } else {
      standaloneUserRoms.push(rom);
    }
  }

  const catalogItems: CartridgeItem[] = catalogEntries.map((entry, idx) => {
    const override = slotOverrides.get(entry.id);
    const ready = Boolean(override) || entry.bundled === true;
    return {
      id: entry.id,
      title: entry.title,
      subtitle: override
        ? `Загружен · ${formatRomSize(override.sizeBytes)}`
        : entry.subtitle,
      genre: entry.genre ?? '16-bit',
      year: entry.year,
      author: entry.author,
      accent: entry.accent ?? DEFAULT_ACCENTS[idx % DEFAULT_ACCENTS.length] ?? '#8B5CF6',
      source: 'catalog',
      romPath: entry.romPath,
      fileName: override?.fileName ?? extractFileName(entry.romPath),
      userRomId: override?.id,
      featured: entry.featured,
      sixButton: entry.sixButton,
      ready,
      slotHint: entry.slotHint,
      sizeBytes: override?.sizeBytes,
      hasSaveState: savedStateIds.has(entry.id),
    };
  });

  const userItems: CartridgeItem[] = standaloneUserRoms
    .slice()
    .sort((a, b) => b.addedAt - a.addedAt)
    .map((rom, idx) => ({
      id: rom.id,
      title: rom.title,
      subtitle: `${rom.system} · ${formatRomSize(rom.sizeBytes)}`,
      genre: 'Свой ROM',
      accent: DEFAULT_ACCENTS[(catalogItems.length + idx) % DEFAULT_ACCENTS.length] ?? '#8B5CF6',
      source: 'user',
      fileName: rom.fileName,
      userRomId: rom.id,
      ready: true,
      sizeBytes: rom.sizeBytes,
      hasSaveState: savedStateIds.has(rom.id),
    }));

  return [...catalogItems, ...userItems];
}

export function pickAutostartCartridge(
  cartridges: readonly CartridgeItem[]
): CartridgeItem | null {
  const featuredReady = cartridges.find((c) => c.featured && c.ready);
  if (featuredReady) return featuredReady;
  return cartridges.find((c) => c.ready) ?? null;
}
