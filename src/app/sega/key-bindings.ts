import type { KeyBindings, SegaButtonName } from './sega-types';

const STORAGE_KEY = 'pocket-sega16-keybindings-v1';

export const SEGA_BUTTON_ORDER: readonly SegaButtonName[] = [
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'A',
  'B',
  'C',
  'X',
  'Y',
  'Z',
  'START',
  'MODE',
];

export const SEGA_BUTTON_LABELS: Record<SegaButtonName, string> = {
  UP: 'Вверх',
  DOWN: 'Вниз',
  LEFT: 'Влево',
  RIGHT: 'Вправо',
  A: 'Кнопка A',
  B: 'Кнопка B',
  C: 'Кнопка C',
  X: 'Кнопка X',
  Y: 'Кнопка Y',
  Z: 'Кнопка Z',
  START: 'START',
  MODE: 'MODE',
};

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  UP: 'ArrowUp',
  DOWN: 'ArrowDown',
  LEFT: 'ArrowLeft',
  RIGHT: 'ArrowRight',
  A: 'KeyZ',
  B: 'KeyX',
  C: 'KeyC',
  X: 'KeyA',
  Y: 'KeyS',
  Z: 'KeyD',
  START: 'Enter',
  MODE: 'ShiftRight',
};

/**
 * Assigns a keyboard code to a Sega button.
 * If another Sega button already uses that code, swaps the two bindings so no input is lost.
 */
export function assignKeyBinding(
  current: KeyBindings,
  button: SegaButtonName,
  newCode: string
): KeyBindings {
  const next: KeyBindings = { ...current };
  const previousCode = current[button];
  const conflictingButton = SEGA_BUTTON_ORDER.find(
    (btn) => btn !== button && current[btn] === newCode
  );
  if (conflictingButton) {
    next[conflictingButton] = previousCode;
  }
  next[button] = newCode;
  return next;
}

export function findSegaButtonForKeyCode(
  bindings: KeyBindings,
  code: string
): SegaButtonName | null {
  for (const btn of SEGA_BUTTON_ORDER) {
    if (bindings[btn] === code) {
      return btn;
    }
  }
  return null;
}

export function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3);
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (code.startsWith('Numpad')) {
    return `Num ${code.slice(6)}`;
  }

  const friendly: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Space: 'Space',
    Enter: 'Enter',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    Tab: 'Tab',
    Backspace: 'Bksp',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
    Slash: '/',
  };
  return friendly[code] ?? code;
}

export function loadKeyBindingsFromStorage(): KeyBindings {
  if (typeof localStorage === 'undefined') {
    return { ...DEFAULT_KEY_BINDINGS };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KEY_BINDINGS };
    const parsed = JSON.parse(raw) as Partial<Record<SegaButtonName, unknown>>;
    const merged: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
    for (const btn of SEGA_BUTTON_ORDER) {
      const value = parsed[btn];
      if (typeof value === 'string' && value.length > 0) {
        merged[btn] = value;
      }
    }
    return merged;
  } catch {
    return { ...DEFAULT_KEY_BINDINGS };
  }
}

export function saveKeyBindingsToStorage(bindings: KeyBindings): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage quota / privacy restrictions
  }
}
