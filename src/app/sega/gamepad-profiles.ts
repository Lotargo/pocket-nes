import type {
  ConnectedGamepadInfo,
  GamepadKind,
  GamepadProfilePreference,
  SegaButtonName,
} from './sega-types';

export function detectGamepadKind(rawId: string): GamepadKind {
  const lower = rawId.toLowerCase();
  if (
    lower.includes('054c') ||
    lower.includes('dualshock') ||
    lower.includes('dualsense') ||
    lower.includes('playstation') ||
    lower.includes('sony') ||
    lower.includes('wireless controller') ||
    lower.includes('ps4') ||
    lower.includes('ps5')
  ) {
    return 'ps4';
  }

  if (
    lower.includes('045e') ||
    lower.includes('xbox') ||
    lower.includes('xinput') ||
    lower.includes('microsoft')
  ) {
    return 'xbox';
  }

  return 'generic';
}

export function formatGamepadDisplayName(rawId: string, kind: GamepadKind): string {
  const lower = rawId.toLowerCase();
  if (lower.includes('dualsense')) return 'DualSense (PS5)';
  if (lower.includes('dualshock') || kind === 'ps4') return 'DualShock 4 (PS4)';
  if (lower.includes('xbox series')) return 'Xbox Series Controller';
  if (lower.includes('xbox one')) return 'Xbox One Controller';
  if (lower.includes('xbox 360')) return 'Xbox 360 Controller';
  if (kind === 'xbox') return 'Xbox Controller';
  const cleaned = rawId.replace(/\s*\([^)]*\)/g, '').trim();
  return cleaned || 'USB / Bluetooth Gamepad';
}

export function resolveEffectiveGamepadKind(
  preference: GamepadProfilePreference,
  connected: ConnectedGamepadInfo | null
): GamepadKind {
  if (preference !== 'auto') return preference;
  return connected?.detectedKind ?? 'xbox';
}

export function getGamepadKindBadge(kind: GamepadKind): string {
  if (kind === 'ps4') return 'PlayStation (PS4 / PS5)';
  if (kind === 'xbox') return 'Xbox (One / Series / 360)';
  return 'Standard Gamepad';
}

export function getGamepadButtonLabels(kind: GamepadKind): Record<SegaButtonName, string> {
  if (kind === 'ps4') {
    return {
      UP: 'D-Pad ↑',
      DOWN: 'D-Pad ↓',
      LEFT: 'D-Pad ←',
      RIGHT: 'D-Pad →',
      A: '□',
      B: '✕',
      C: '○',
      X: 'L1',
      Y: '△',
      Z: 'R1',
      START: 'OPTIONS',
      MODE: 'SHARE',
    };
  }

  if (kind === 'xbox') {
    return {
      UP: 'D-Pad ↑',
      DOWN: 'D-Pad ↓',
      LEFT: 'D-Pad ←',
      RIGHT: 'D-Pad →',
      A: 'X',
      B: 'A',
      C: 'B',
      X: 'LB',
      Y: 'Y',
      Z: 'RB',
      START: 'Menu',
      MODE: 'View',
    };
  }

  return {
    UP: 'D-Pad ↑',
    DOWN: 'D-Pad ↓',
    LEFT: 'D-Pad ←',
    RIGHT: 'D-Pad →',
    A: 'Btn 2',
    B: 'Btn 0',
    C: 'Btn 1',
    X: 'L1',
    Y: 'Btn 3',
    Z: 'R1',
    START: 'Start',
    MODE: 'Select',
  };
}

/**
 * Maps standard W3C Gamepad API inputs (PS4 DualShock 4, PS5 DualSense, Xbox One/Series/360)
 * onto full 6-button Sega Mega Drive controls (A, B, C, X, Y, Z, START, MODE, D-Pad).
 */
export function mapGamepadToSega6Buttons(
  buttons: readonly { pressed: boolean }[],
  axes: readonly number[]
): Set<SegaButtonName> {
  const active = new Set<SegaButtonName>();
  const isPressed = (index: number): boolean => Boolean(buttons[index]?.pressed);

  // Bottom row Sega A / B / C -> Left / Bottom / Right face buttons (PS4: □ / ✕ / ○, Xbox: X / A / B)
  if (isPressed(2)) active.add('A');
  if (isPressed(0)) active.add('B');
  if (isPressed(1)) active.add('C');

  // Top row Sega X / Y / Z -> L1/LB, Top face button (△ / Y), R1/RB
  if (isPressed(4)) active.add('X');
  if (isPressed(3)) active.add('Y');
  if (isPressed(5)) active.add('Z');

  // System buttons -> View/Share = MODE, Menu/Options = START
  if (isPressed(8)) active.add('MODE');
  if (isPressed(9)) active.add('START');

  // D-Pad
  if (isPressed(12)) active.add('UP');
  if (isPressed(13)) active.add('DOWN');
  if (isPressed(14)) active.add('LEFT');
  if (isPressed(15)) active.add('RIGHT');

  // Left Analog Stick
  const axisX = axes[0] ?? 0;
  const axisY = axes[1] ?? 0;
  if (axisX < -0.45) active.add('LEFT');
  if (axisX > 0.45) active.add('RIGHT');
  if (axisY < -0.45) active.add('UP');
  if (axisY > 0.45) active.add('DOWN');

  return active;
}
