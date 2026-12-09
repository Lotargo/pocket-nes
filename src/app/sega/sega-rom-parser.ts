import type { SegaRomHeaderInfo, SegaSystemTag } from './sega-types';

const ALLOWED_EXTENSIONS = new Set(['.bin', '.md', '.gen', '.smd', '.sms', '.gg']);
const MAX_ROM_BYTES = 16 * 1024 * 1024; // 16 MB safety ceiling
const MIN_ROM_BYTES = 16 * 1024; // 16 KB minimum for valid cartridge

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(start + length, bytes.length);
  let out = '';
  for (let i = start; i < end; i++) {
    const ch = bytes[i] ?? 0;
    if (ch >= 0x20 && ch <= 0x7e) {
      out += String.fromCharCode(ch);
    } else if (ch === 0) {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0) return '';
  return fileName.slice(dot).toLowerCase();
}

function parseRegions(raw: string): string[] {
  const regions: string[] = [];
  const upper = raw.toUpperCase();
  if (upper.includes('J')) regions.push('JP');
  if (upper.includes('U')) regions.push('US');
  if (upper.includes('E')) regions.push('EU');
  return regions;
}

export function isSupportedSegaFileName(fileName: string): boolean {
  return ALLOWED_EXTENSIONS.has(getExtension(fileName));
}

export function parseSegaRomHeader(bytes: Uint8Array, fileName: string): SegaRomHeaderInfo {
  const ext = getExtension(fileName);

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Поддерживаются образы Sega: .bin, .md, .gen, .smd (а также .sms, .gg).',
      system: 'Sega 16-bit',
      consoleString: '',
      detectedTitle: '',
      regions: [],
      format: 'RAW',
      totalBytes: bytes.length,
    };
  }

  if (bytes.length < MIN_ROM_BYTES) {
    return {
      valid: false,
      error: 'Файл слишком маленький для картриджа Sega (минимум 16 КБ).',
      system: 'Sega 16-bit',
      consoleString: '',
      detectedTitle: '',
      regions: [],
      format: 'RAW',
      totalBytes: bytes.length,
    };
  }

  if (bytes.length > MAX_ROM_BYTES) {
    return {
      valid: false,
      error: 'Файл превышает лимит 16 МБ для картриджа Mega Drive.',
      system: 'Sega 16-bit',
      consoleString: '',
      detectedTitle: '',
      regions: [],
      format: 'RAW',
      totalBytes: bytes.length,
    };
  }

  if (ext === '.sms' || ext === '.gg') {
    const system: SegaSystemTag = ext === '.gg' ? 'Game Gear' : 'Master System';
    return {
      valid: true,
      system,
      consoleString: system,
      detectedTitle: '',
      regions: [],
      format: 'SMS/GG',
      totalBytes: bytes.length,
    };
  }

  // Detect Super Magic Drive (.smd) 512-byte copier header (magic 0xAA 0xBB at offset 8..9)
  const isSmdHeader =
    bytes.length >= 512 + 16384 &&
    (bytes.length - 512) % 16384 === 0 &&
    bytes[8] === 0xaa &&
    bytes[9] === 0xbb;

  if (isSmdHeader) {
    return {
      valid: true,
      system: 'Mega Drive / Genesis',
      consoleString: 'SEGA MEGA DRIVE (SMD)',
      detectedTitle: '',
      regions: [],
      format: 'SMD',
      totalBytes: bytes.length,
    };
  }

  // Standard raw Sega Mega Drive / Genesis ROM header lives at 0x100..0x1FF
  const consoleString = readAscii(bytes, 0x100, 16);
  const domesticTitle = readAscii(bytes, 0x120, 48);
  const intlTitle = readAscii(bytes, 0x150, 48);
  const regionRaw = readAscii(bytes, 0x1f0, 16);
  const regions = parseRegions(regionRaw);

  const upperConsole = consoleString.toUpperCase();
  const hasSegaSignature =
    upperConsole.includes('SEGA') ||
    upperConsole.includes('GENESIS') ||
    upperConsole.includes('MEGA');

  if (!hasSegaSignature) {
    return {
      valid: false,
      error: 'В файле не найден заголовок картриджа Sega Mega Drive / Genesis (смещение 0x100).',
      system: 'Sega 16-bit',
      consoleString,
      detectedTitle: '',
      regions: [],
      format: 'RAW',
      totalBytes: bytes.length,
    };
  }

  const detectedTitle = intlTitle || domesticTitle;

  return {
    valid: true,
    system: 'Mega Drive / Genesis',
    consoleString,
    detectedTitle,
    regions,
    format: 'RAW',
    totalBytes: bytes.length,
  };
}
