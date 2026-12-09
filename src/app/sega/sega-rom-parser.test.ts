import { test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSegaRomHeader } from './sega-rom-parser';

function buildMinimalSegaRom(consoleTag = 'SEGA MEGA DRIVE ', title = 'TEST GAME'): Uint8Array {
  const buf = new Uint8Array(32768);
  for (let i = 0; i < consoleTag.length; i++) {
    buf[0x100 + i] = consoleTag.charCodeAt(i);
  }
  for (let i = 0; i < title.length; i++) {
    buf[0x120 + i] = title.charCodeAt(i);
    buf[0x150 + i] = title.charCodeAt(i);
  }
  buf[0x1f0] = 'J'.charCodeAt(0);
  buf[0x1f1] = 'U'.charCodeAt(0);
  buf[0x1f2] = 'E'.charCodeAt(0);
  return buf;
}

test('parseSegaRomHeader rejects unsupported file extensions', () => {
  const bytes = buildMinimalSegaRom();
  const info = parseSegaRomHeader(bytes, 'super-mario.nes');
  assert.equal(info.valid, false);
  assert.ok(info.error?.includes('.bin'));
});

test('parseSegaRomHeader rejects invalid header without SEGA signature', () => {
  const garbage = new Uint8Array(32768);
  const info = parseSegaRomHeader(garbage, 'broken.bin');
  assert.equal(info.valid, false);
  assert.ok(info.error?.includes('0x100'));
});

test('parseSegaRomHeader parses valid Sega Mega Drive ROM header & regions', () => {
  const rom = buildMinimalSegaRom('SEGA MEGA DRIVE ', 'SONIC TEST');
  const info = parseSegaRomHeader(rom, 'sonic.md');
  assert.equal(info.valid, true);
  assert.equal(info.system, 'Mega Drive / Genesis');
  assert.equal(info.detectedTitle, 'SONIC TEST');
  assert.deepEqual(info.regions, ['JP', 'US', 'EU']);
});

test('parseSegaRomHeader validates all 10 bundled 16-bit Sega Mega Drive ROMs on disk', () => {
  const files = [
    { name: 'fixitfelixjr.bin', expectedTitle: 'FIX-IT FELIX JR.' },
    { name: 'oldtowers.bin', expectedTitle: 'OLD TOWERS' },
    { name: 'cavestory.bin', expectedTitle: null },
    { name: 'ikplusdeluxe.bin', expectedTitle: null },
    { name: 'mega-cheril-perils.bin', expectedTitle: 'BasiEgaXorz: MEGA Cheril Perils' },
    { name: 'papicommandoremix.bin', expectedTitle: 'BasiEgaXorz: Papi Commando' },
    { name: 'mortal-kombat-2.bin', expectedTitle: 'MORTAL KOMBAT II' },
    { name: 'sonic.bin', expectedTitle: 'SONIC THE HEDGEHOG' },
    { name: 'streets-of-rage-2.bin', expectedTitle: 'STREETS OF RAGE 2' },
    { name: 'comix-zone.bin', expectedTitle: 'COMIX ZONE' },
  ];

  for (const item of files) {
    const bytes = new Uint8Array(readFileSync(`public/roms/sega/${item.name}`));
    const info = parseSegaRomHeader(bytes, item.name);
    assert.equal(info.valid, true, `${item.name} should be valid`);
    assert.equal(info.system, 'Mega Drive / Genesis');
    if (item.expectedTitle !== null) {
      assert.equal(info.detectedTitle, item.expectedTitle);
    } else {
      assert.ok(info.detectedTitle.length > 0, `${item.name} should have detected title`);
    }
  }
});
