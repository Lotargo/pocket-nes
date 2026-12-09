import { Nostalgist } from 'nostalgist';
import { mapSegaButtonToRetroPad } from './sega-catalog-utils';
import type { SegaButtonName } from './sega-types';

export class SegaEngine {
  private nostalgist: Nostalgist | null = null;
  private hostEl: HTMLElement | null = null;
  private muted = false;
  private paused = false;
  private launchToken = 0;

  attachHost(host: HTMLElement): void {
    this.hostEl = host;
  }

  async loadRom(bytes: Uint8Array, fileName: string): Promise<void> {
    if ((!this.hostEl || !this.hostEl.isConnected) && typeof document !== 'undefined') {
      const liveHost = document.querySelector('[data-testid="sega-screen-host"]');
      if (liveHost instanceof HTMLElement) {
        this.hostEl = liveHost;
      }
    }
    if (!this.hostEl) {
      throw new Error('Экран приставки не инициализирован.');
    }

    const token = ++this.launchToken;
    this.stop();

    const canvas = document.createElement('canvas');
    canvas.setAttribute('data-testid', 'sega-canvas');
    canvas.className = 'retro-canvas block h-full w-full';
    // Preserve WebGL drawing buffer on this emulator canvas so Three.js can mirror live frames onto the 3D screen
    const origGetContext = canvas.getContext.bind(canvas);
    canvas.getContext = ((contextId: string, options?: WebGLContextAttributes) => {
      if (contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl') {
        return origGetContext(contextId, {
          ...options,
          preserveDrawingBuffer: true,
        });
      }
      return origGetContext(contextId, options);
    }) as typeof canvas.getContext;
    this.hostEl.innerHTML = '';
    this.hostEl.appendChild(canvas);

    const coreJsUrl = new URL('cores/genesis_plus_gx_libretro.js', document.baseURI).href;
    const coreWasmUrl = new URL('cores/genesis_plus_gx_libretro.wasm', document.baseURI).href;
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const romBlob = new Blob([copy.buffer], { type: 'application/octet-stream' });

    const instance = await Nostalgist.launch({
      element: canvas,
      respondToGlobalEvents: false,
      core: {
        name: 'genesis_plus_gx',
        js: coreJsUrl,
        wasm: coreWasmUrl,
      },
      rom: {
        fileName,
        fileContent: romBlob,
      },
      size: {
        width: 320,
        height: 224,
      },
      style: {
        width: '100%',
        height: '100%',
        display: 'block',
        backgroundColor: '#000000',
      },
      retroarchConfig: {
        video_smooth: false,
        video_vsync: true,
        audio_mute_enable: this.muted,
        savestate_thumbnail_enable: false,
        input_menu_toggle: 'nul',
        // Use dedicated non-colliding RetroArch keys that match Nostalgist's keyboardCodeMap 1:1
        // (Nostalgist 0.23.0 swaps `num*`/`keypad*` vs RetroArch's Digit*/Numpad*, so avoid those)
        input_player1_up: 'insert',
        input_player1_down: 'home',
        input_player1_left: 'pageup',
        input_player1_right: 'pagedown',
        input_player1_y: 'end',
        input_player1_b: 'add',
        input_player1_a: 'subtract',
        input_player1_l: 'multiply',
        input_player1_x: 'divide',
        input_player1_r: 'scroll_lock',
        input_player1_start: 'kp_enter',
        input_player1_select: 'kp_period',
      },
    });

    if (token !== this.launchToken) {
      try {
        instance.exit({ removeCanvas: true });
      } catch {
        // Ignore teardown race
      }
      return;
    }

    this.nostalgist = instance;
    this.paused = false;

    const activeCanvas = instance.getCanvas();
    activeCanvas.style.width = '100%';
    activeCanvas.style.height = '100%';
    activeCanvas.style.objectFit = 'contain';
    activeCanvas.style.imageRendering = 'pixelated';
    activeCanvas.style.outline = 'none';
  }

  isRunning(): boolean {
    return this.nostalgist !== null;
  }

  pause(): void {
    if (!this.nostalgist || this.paused) return;
    this.paused = true;
    this.nostalgist.pause();
  }

  resume(): void {
    if (!this.nostalgist || !this.paused) return;
    this.paused = false;
    this.nostalgist.resume();
    try {
      this.nostalgist.getCanvas().focus();
    } catch {
      // Ignore focus failures
    }
  }

  reset(): void {
    if (!this.nostalgist) return;
    this.paused = false;
    this.nostalgist.restart();
  }

  setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    if (this.nostalgist) {
      try {
        this.nostalgist.sendCommand('MUTE');
      } catch {
        // Ignore if audio driver inactive
      }
    }
  }

  buttonDown(button: SegaButtonName): void {
    if (!this.nostalgist || this.paused) return;
    this.nostalgist.pressDown(mapSegaButtonToRetroPad(button));
  }

  buttonUp(button: SegaButtonName): void {
    if (!this.nostalgist) return;
    this.nostalgist.pressUp(mapSegaButtonToRetroPad(button));
  }

  releaseAllButtons(): void {
    if (!this.nostalgist) return;
    const all: SegaButtonName[] = [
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
    for (const btn of all) {
      try {
        this.nostalgist.pressUp(mapSegaButtonToRetroPad(btn));
      } catch {
        // Ignore cleanup errors
      }
    }
  }

  async saveState(): Promise<Blob | null> {
    if (!this.nostalgist) return null;
    try {
      const result = await this.nostalgist.saveState();
      return result.state;
    } catch {
      return null;
    }
  }

  async loadState(stateBlob: Blob): Promise<boolean> {
    if (!this.nostalgist) return false;
    try {
      await this.nostalgist.loadState(stateBlob);
      this.paused = false;
      this.nostalgist.resume();
      return true;
    } catch {
      return false;
    }
  }

  stop(): void {
    if (this.nostalgist) {
      try {
        this.nostalgist.exit({ removeCanvas: true });
      } catch {
        // Ignore Emscripten teardown errors
      }
      this.nostalgist = null;
    }
    this.paused = false;
    if (this.hostEl) {
      this.hostEl.innerHTML = '';
    }
  }

  destroy(): void {
    this.launchToken++;
    this.stop();
    this.hostEl = null;
  }
}
