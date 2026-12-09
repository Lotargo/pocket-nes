import type { SegaButtonName } from '../../sega/sega-types';

export interface TouchTarget {
  key: SegaButtonName;
  x: number;
  y: number;
  radius: number;
}

// x and y are relative to the centre, in units of the pad radius.
export function dpadButtons(x: number, y: number, previous: SegaButtonName[]): SegaButtonName[] {
  const distance = Math.hypot(x, y);
  if (distance < (previous.length ? 0.15 : 0.21) || distance > 1.4) return [];

  // Eight sectors. Keep an axis a little longer at its boundary to tolerate thumb jitter.
  const horizontal = x < 0 ? 'LEFT' : 'RIGHT';
  const vertical = y < 0 ? 'UP' : 'DOWN';
  const keys: SegaButtonName[] = [];
  if (Math.abs(x) > Math.abs(y) * (previous.includes(horizontal) ? 0.34 : 0.46)) {
    keys.push(horizontal);
  }
  if (Math.abs(y) > Math.abs(x) * (previous.includes(vertical) ? 0.34 : 0.46)) {
    keys.push(vertical);
  }
  return keys;
}

export function slideButton(
  x: number, y: number, targets: TouchTarget[], previous?: SegaButtonName
): SegaButtonName[] {
  let nearest: SegaButtonName | undefined;
  let best = Infinity;
  for (const target of targets) {
    const distance = Math.hypot(x - target.x, y - target.y);
    // Bridge the gaps between caps without toggling back and forth at the midpoint.
    if (distance > target.radius * 1.45) continue;
    const score = distance - (target.key === previous ? 5 : 0);
    if (score < best) {
      nearest = target.key;
      best = score;
    }
  }
  return nearest ? [nearest] : [];
}
