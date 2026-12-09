import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  DEFAULT_KEY_BINDINGS,
  assignKeyBinding,
  findSegaButtonForKeyCode,
  formatKeyCodeLabel,
} from './key-bindings';
import {
  detectGamepadKind,
  formatGamepadDisplayName,
  getGamepadButtonLabels,
  mapGamepadToSega6Buttons,
} from './gamepad-profiles';
import {
  formatRomSize,
  mapSegaButtonToRetroPad,
  mergeCatalogWithUserRoms,
  pickAutostartCartridge,
  sanitizeRomTitle,
} from './sega-catalog-utils';
import type { CatalogGameEntry, StoredUserRomMeta } from './sega-types';

const SAMPLE_CATALOG: CatalogGameEntry[] = [
  {
    id: 'mortal-kombat',
    title: 'Mortal Kombat',
    subtitle: 'Файтинг · 1993',
    romPath: 'roms/sega/mortal-kombat.bin',
    sixButton: true,
    bundled: false,
  },
  {
    id: 'fixitfelixjr',
    title: 'Fix-It Felix Jr.',
    subtitle: 'Аркада · 16-bit',
    romPath: 'roms/sega/fixitfelixjr.bin',
    featured: true,
    bundled: true,
  },
];

test('6-button Sega RetroPad mapping maps A/B/C and X/Y/Z accurately', () => {
  assert.equal(mapSegaButtonToRetroPad('A'), 'y');
  assert.equal(mapSegaButtonToRetroPad('B'), 'b');
  assert.equal(mapSegaButtonToRetroPad('C'), 'a');
  assert.equal(mapSegaButtonToRetroPad('X'), 'l');
  assert.equal(mapSegaButtonToRetroPad('Y'), 'x');
  assert.equal(mapSegaButtonToRetroPad('Z'), 'r');
});

test('assignKeyBinding swaps conflicting keys cleanly without losing inputs', () => {
  const updated = assignKeyBinding(DEFAULT_KEY_BINDINGS, 'A', 'KeyX');
  assert.equal(updated.A, 'KeyX');
  assert.equal(updated.B, 'KeyZ');
  assert.equal(findSegaButtonForKeyCode(updated, 'KeyX'), 'A');
  assert.equal(findSegaButtonForKeyCode(updated, 'KeyZ'), 'B');
  assert.equal(formatKeyCodeLabel('ArrowUp'), '↑');
  assert.equal(formatKeyCodeLabel('KeyQ'), 'Q');
});

test('detectGamepadKind auto-detects PS4 DualShock 4, PS5 DualSense, and Xbox controllers', () => {
  assert.equal(detectGamepadKind('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps4');
  assert.equal(detectGamepadKind('Sony Interactive Entertainment DualSense Wireless Controller'), 'ps4');
  assert.equal(detectGamepadKind('Xbox 360 Controller (XInput STANDARD GAMEPAD)'), 'xbox');
  assert.equal(detectGamepadKind('Microsoft X-Box One pad (Vendor: 045e Product: 02ea)'), 'xbox');
  assert.equal(detectGamepadKind('Generic USB Joystick'), 'generic');

  assert.equal(formatGamepadDisplayName('DualSense Wireless Controller', 'ps4'), 'DualSense (PS5)');
  assert.equal(getGamepadButtonLabels('ps4').A, '□');
  assert.equal(getGamepadButtonLabels('ps4').X, 'L1');
  assert.equal(getGamepadButtonLabels('xbox').A, 'X');
  assert.equal(getGamepadButtonLabels('xbox').Z, 'RB');
});

test('mapGamepadToSega6Buttons maps face buttons, shoulders L1/R1, and left stick to 6-button Sega', () => {
  // Press □/X (2=A), L1/LB (4=X), △/Y (3=Y), R1/RB (5=Z), Start (9=START), stick left (-0.9)
  const buttons = Array.from({ length: 16 }, (_, idx) => ({
    pressed: idx === 2 || idx === 3 || idx === 4 || idx === 5 || idx === 9,
  }));
  const mapped = mapGamepadToSega6Buttons(buttons, [-0.9, 0]);
  assert.equal(mapped.has('A'), true);
  assert.equal(mapped.has('X'), true);
  assert.equal(mapped.has('Y'), true);
  assert.equal(mapped.has('Z'), true);
  assert.equal(mapped.has('START'), true);
  assert.equal(mapped.has('LEFT'), true);
});

test('mergeCatalogWithUserRoms marks Mortal Kombat slot ready when user inserts ROM into slot', () => {
  const userRoms: StoredUserRomMeta[] = [
    {
      id: 'slot-mortal-kombat',
      title: 'Mortal Kombat',
      fileName: 'mortal-kombat.bin',
      addedAt: 999,
      sizeBytes: 2097152,
      system: 'Mega Drive / Genesis',
      regions: ['US'],
      slotId: 'mortal-kombat',
    },
  ];
  const merged = mergeCatalogWithUserRoms(SAMPLE_CATALOG, userRoms, new Set(['mortal-kombat']));
  assert.equal(merged.length, 2);
  assert.equal(merged[0]?.ready, true);
  assert.equal(merged[0]?.hasSaveState, true);
  assert.equal(pickAutostartCartridge(merged)?.id, 'fixitfelixjr');
  assert.equal(sanitizeRomTitle('Mortal_Kombat_(World)_[!].bin'), 'Mortal Kombat');
  assert.equal(formatRomSize(2097152), '2.0 МБ');
});
