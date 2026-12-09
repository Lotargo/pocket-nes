import type { CartridgeItem, ConsoleMode } from './sega-types';

export const SCREEN_W = 640;
export const SCREEN_H = 480;

export interface ScreenRenderState {
  mode: ConsoleMode;
  cartridges: readonly CartridgeItem[];
  selectedIndex: number;
  activeCartridge: CartridgeItem | null;
  pendingSlotCartridge: CartridgeItem | null;
  crtEnabled: boolean;
  canLoadState: boolean;
  errorMessage: string;
  statusToast: string;
  emulatorCanvas: HTMLCanvasElement | null;
}

export type ScreenAction =
  | { type: 'select_and_launch'; index: number }
  | { type: 'launch_selected' }
  | { type: 'resume' }
  | { type: 'save' }
  | { type: 'load' }
  | { type: 'reset' }
  | { type: 'menu' }
  | { type: 'upload_slot'; slotId: string };

const MENU_VISIBLE_ROWS = 7;
const MENU_ROW_Y0 = 66;
const MENU_ROW_H = 46;
const MENU_ROW_GAP = 5;

function getMenuWindowStart(selectedIndex: number, total: number): number {
  if (total <= MENU_VISIBLE_ROWS) return 0;
  const half = Math.floor(MENU_VISIBLE_ROWS / 2);
  return Math.max(0, Math.min(total - MENU_VISIBLE_ROWS, selectedIndex - half));
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawCrtScanlines(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let y = 2; y < SCREEN_H; y += 4) {
    ctx.fillRect(0, y, SCREEN_W, 2);
  }
  ctx.restore();
}

function drawToast(ctx: CanvasRenderingContext2D, message: string): void {
  if (!message) return;
  ctx.save();
  ctx.font = '600 16px "JetBrains Mono", monospace';
  const textW = ctx.measureText(message).width;
  const boxW = Math.min(SCREEN_W - 28, textW + 24);
  const x = SCREEN_W - boxW - 14;
  const y = 14;

  drawRoundedRect(ctx, x, y, boxW, 30, 6);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(52, 211, 153, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#6EE7B7';
  ctx.textBaseline = 'middle';
  ctx.fillText(message, x + 12, y + 15, boxW - 24);
  ctx.restore();
}

function drawMenuScreen(ctx: CanvasRenderingContext2D, state: ScreenRenderState): void {
  ctx.fillStyle = '#0B0D13';
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  // Header bar
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillStyle = '#C4B5FD';
  ctx.textBaseline = 'middle';
  ctx.fillText('MEGA DRIVE · 6-BTN', 24, 34);

  const readyCount = state.cartridges.filter((c) => c.ready).length;
  const countText = `${readyCount}/${state.cartridges.length} ГОТОВО`;
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillStyle = '#A1A1AA';
  const countW = ctx.measureText(countText).width;
  ctx.fillText(countText, SCREEN_W - 24 - countW, 34);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(24, 54, SCREEN_W - 48, 1.5);

  const total = state.cartridges.length;
  const start = getMenuWindowStart(state.selectedIndex, total);
  const end = Math.min(total, start + MENU_VISIBLE_ROWS);

  for (let i = start; i < end; i++) {
    const cart = state.cartridges[i];
    if (!cart) continue;
    const rowIdx = i - start;
    const y = MENU_ROW_Y0 + rowIdx * (MENU_ROW_H + MENU_ROW_GAP);
    const selected = i === state.selectedIndex;

    if (selected) {
      drawRoundedRect(ctx, 22, y, SCREEN_W - 44, MENU_ROW_H, 10);
      ctx.fillStyle = 'rgba(124, 58, 237, 0.28)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(167, 139, 250, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    if (selected) {
      ctx.font = '700 16px "JetBrains Mono", monospace';
      ctx.fillStyle = '#C4B5FD';
      ctx.fillText('▶', 34, y + MENU_ROW_H * 0.5);
    }

    ctx.font = '600 19px "Outfit", system-ui, sans-serif';
    ctx.fillStyle = selected ? '#FFFFFF' : '#D4D4D8';
    ctx.fillText(cart.title, 60, y + MENU_ROW_H * 0.5, SCREEN_W - 180);

    const badge = cart.ready ? '16-BIT' : '+ ROM';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillStyle = cart.ready ? '#6EE7B7' : '#FCD34D';
    const badgeW = ctx.measureText(badge).width;
    ctx.fillText(badge, SCREEN_W - 36 - badgeW, y + MENU_ROW_H * 0.5);
  }

  // Footer bar
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fillRect(24, 422, SCREEN_W - 48, 1.5);

  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillStyle = '#A1A1AA';
  ctx.fillText('▲▼ Выбор · START Запуск', 24, 452);

  const selectedCart = state.cartridges[state.selectedIndex];
  const launchLabel = selectedCart?.ready === false ? 'Вставить ROM' : 'Запустить';
  drawRoundedRect(ctx, SCREEN_W - 164, 433, 140, 34, 8);
  ctx.fillStyle = '#7C3AED';
  ctx.fill();
  ctx.font = '600 16px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  const lblW = ctx.measureText(launchLabel).width;
  ctx.fillText(launchLabel, SCREEN_W - 94 - lblW * 0.5, 450);
}

function drawButtonBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  fill: string,
  textColor: string,
  disabled = false
): void {
  ctx.save();
  if (disabled) ctx.globalAlpha = 0.42;
  drawRoundedRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.font = '600 18px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = textColor;
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(label).width;
  ctx.fillText(label, x + (w - tw) * 0.5, y + h * 0.5);
  ctx.restore();
}

function drawPausedScreen(ctx: CanvasRenderingContext2D, state: ScreenRenderState): void {
  if (state.emulatorCanvas) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(state.emulatorCanvas, 0, 0, SCREEN_W, SCREEN_H);
    ctx.restore();
  } else {
    ctx.fillStyle = '#0B0D13';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  }

  ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  drawRoundedRect(ctx, 130, 88, 380, 304, 16);
  ctx.fillStyle = '#141822';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  const title = 'ПАУЗА';
  const tw = ctx.measureText(title).width;
  ctx.fillText(title, 320 - tw * 0.5, 126);

  drawButtonBox(ctx, 158, 158, 324, 48, 'Продолжить', '#7C3AED', '#FFFFFF');
  drawButtonBox(ctx, 158, 222, 154, 46, 'Сохранить', '#27272A', '#E4E4E7');
  drawButtonBox(
    ctx,
    328,
    222,
    154,
    46,
    'Загрузить',
    '#27272A',
    '#E4E4E7',
    !state.canLoadState
  );
  drawButtonBox(ctx, 158, 284, 154, 46, 'Сброс', '#27272A', '#E4E4E7');
  drawButtonBox(ctx, 328, 284, 154, 46, 'Картриджи', '#27272A', '#E4E4E7');
}

function drawStatusScreen(
  ctx: CanvasRenderingContext2D,
  heading: string,
  body: string,
  accent: string,
  primaryBtn?: string,
  secondaryBtn?: string
): void {
  ctx.fillStyle = '#0B0D13';
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.fillStyle = accent;
  ctx.textBaseline = 'middle';
  ctx.fillText(heading, 36, 68, SCREEN_W - 72);

  ctx.font = '400 18px "Outfit", system-ui, sans-serif';
  ctx.fillStyle = '#D4D4D8';
  const words = body.split(' ');
  let line = '';
  let y = 128;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > SCREEN_W - 72) {
      ctx.fillText(line, 36, y);
      line = w;
      y += 28;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 36, y);

  if (primaryBtn && secondaryBtn) {
    drawButtonBox(ctx, 36, 396, 360, 48, primaryBtn, '#7C3AED', '#FFFFFF');
    drawButtonBox(ctx, 412, 396, 192, 48, secondaryBtn, '#27272A', '#E4E4E7');
  } else if (secondaryBtn) {
    drawButtonBox(ctx, 36, 396, 192, 48, secondaryBtn, '#27272A', '#E4E4E7');
  }
}

export function renderConsoleScreen2D(
  ctx: CanvasRenderingContext2D,
  state: ScreenRenderState
): void {
  switch (state.mode) {
    case 'playing': {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
      if (state.emulatorCanvas && state.emulatorCanvas.width > 0 && state.emulatorCanvas.height > 0) {
        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(state.emulatorCanvas, 0, 0, SCREEN_W, SCREEN_H);
        ctx.restore();
      }
      if (state.crtEnabled) {
        drawCrtScanlines(ctx);
      }
      break;
    }
    case 'paused':
      drawPausedScreen(ctx, state);
      if (state.crtEnabled) drawCrtScanlines(ctx);
      break;
    case 'loading':
      drawStatusScreen(
        ctx,
        'ЗАГРУЗКА 16-BIT…',
        state.activeCartridge?.title ?? 'Инициализация Genesis Plus GX',
        '#C4B5FD'
      );
      break;
    case 'error':
      drawStatusScreen(
        ctx,
        'ОШИБКА ЗАПУСКА',
        state.errorMessage || 'Не удалось загрузить ROM.',
        '#FDA4AF',
        'Повторить',
        'Меню'
      );
      break;
    case 'slot_missing':
      drawStatusScreen(
        ctx,
        state.pendingSlotCartridge?.title.toUpperCase() ?? 'СЛОТ ПУСТ',
        'Вставьте свой файл .bin / .md / .gen для этого слота.',
        '#FCD34D',
        'Вставить ROM',
        'Назад'
      );
      break;
    case 'menu':
    default:
      drawMenuScreen(ctx, state);
      break;
  }

  drawToast(ctx, state.statusToast);
}

/**
 * Maps normalized glTF UV coordinates (u: 0..1 left->right, v: 0..1 top->bottom with flipY=false)
 * onto interactive buttons on the 3D screen.
 */
export function hitTestConsoleScreenUV(
  u: number,
  v: number,
  state: ScreenRenderState
): ScreenAction | null {
  const x = u * SCREEN_W;
  const y = v * SCREEN_H;

  if (state.mode === 'menu') {
    if (x >= SCREEN_W - 164 && x <= SCREEN_W - 24 && y >= 433 && y <= 467) {
      return { type: 'launch_selected' };
    }
    const start = getMenuWindowStart(state.selectedIndex, state.cartridges.length);
    const end = Math.min(state.cartridges.length, start + MENU_VISIBLE_ROWS);
    for (let i = start; i < end; i++) {
      const rowIdx = i - start;
      const ry = MENU_ROW_Y0 + rowIdx * (MENU_ROW_H + MENU_ROW_GAP);
      if (x >= 22 && x <= SCREEN_W - 22 && y >= ry && y <= ry + MENU_ROW_H) {
        return { type: 'select_and_launch', index: i };
      }
    }
    return null;
  }

  if (state.mode === 'paused') {
    if (x >= 158 && x <= 482 && y >= 158 && y <= 206) return { type: 'resume' };
    if (x >= 158 && x <= 312 && y >= 222 && y <= 268) return { type: 'save' };
    if (x >= 328 && x <= 482 && y >= 222 && y <= 268 && state.canLoadState) return { type: 'load' };
    if (x >= 158 && x <= 312 && y >= 284 && y <= 330) return { type: 'reset' };
    if (x >= 328 && x <= 482 && y >= 284 && y <= 330) return { type: 'menu' };
    return null;
  }

  if (state.mode === 'error') {
    if (x >= 36 && x <= 396 && y >= 396 && y <= 444) return { type: 'launch_selected' };
    if (x >= 412 && x <= 604 && y >= 396 && y <= 444) return { type: 'menu' };
    return null;
  }

  if (state.mode === 'slot_missing') {
    if (x >= 36 && x <= 396 && y >= 396 && y <= 444 && state.pendingSlotCartridge) {
      return { type: 'upload_slot', slotId: state.pendingSlotCartridge.id };
    }
    if (x >= 412 && x <= 604 && y >= 396 && y <= 444) return { type: 'menu' };
    return null;
  }

  return null;
}
