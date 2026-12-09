export type SegaButtonName =
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | 'A'
  | 'B'
  | 'C'
  | 'X'
  | 'Y'
  | 'Z'
  | 'START'
  | 'MODE';

export type ConsoleMode = 'menu' | 'playing' | 'paused' | 'slot_missing' | 'loading' | 'error';

export type SegaSystemTag = 'Mega Drive / Genesis' | 'Master System' | 'Game Gear' | 'Sega 16-bit';

export type GamepadKind = 'ps4' | 'xbox' | 'generic';
export type GamepadProfilePreference = 'auto' | 'ps4' | 'xbox';

export interface ConnectedGamepadInfo {
  index: number;
  rawId: string;
  displayName: string;
  detectedKind: GamepadKind;
}

export type KeyBindings = Record<SegaButtonName, string>;

export interface SegaRomHeaderInfo {
  valid: boolean;
  error?: string;
  system: SegaSystemTag;
  consoleString: string;
  detectedTitle: string;
  regions: string[];
  format: 'RAW' | 'SMD' | 'SMS/GG';
  totalBytes: number;
}

export interface CatalogGameEntry {
  id: string;
  title: string;
  subtitle: string;
  romPath: string;
  year?: number;
  author?: string;
  genre?: string;
  accent?: string;
  featured?: boolean;
  bundled?: boolean;
  sixButton?: boolean;
  slotHint?: string;
}

export interface CatalogManifest {
  version: number;
  system?: string;
  games: CatalogGameEntry[];
}

export interface StoredUserRom {
  id: string;
  title: string;
  fileName: string;
  addedAt: number;
  sizeBytes: number;
  system: SegaSystemTag;
  regions: string[];
  slotId?: string;
  bytes: Uint8Array;
}

export interface StoredUserRomMeta {
  id: string;
  title: string;
  fileName: string;
  addedAt: number;
  sizeBytes: number;
  system: SegaSystemTag;
  regions: string[];
  slotId?: string;
}

export interface CartridgeItem {
  id: string;
  title: string;
  subtitle: string;
  genre: string;
  year?: number;
  author?: string;
  accent: string;
  source: 'catalog' | 'user';
  romPath?: string;
  fileName: string;
  userRomId?: string;
  featured?: boolean;
  sixButton?: boolean;
  ready: boolean;
  slotHint?: string;
  sizeBytes?: number;
  hasSaveState?: boolean;
}
