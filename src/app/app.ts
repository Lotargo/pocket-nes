import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  PLATFORM_ID,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { CartridgeDock } from './components/cartridge-dock/cartridge-dock';
import { HandheldShell } from './components/handheld-shell/handheld-shell';
import {
  detectGamepadKind,
  formatGamepadDisplayName,
  mapGamepadToSega6Buttons,
} from './sega/gamepad-profiles';
import {
  DEFAULT_KEY_BINDINGS,
  assignKeyBinding,
  findSegaButtonForKeyCode,
  formatKeyCodeLabel,
  loadKeyBindingsFromStorage,
  saveKeyBindingsToStorage,
} from './sega/key-bindings';
import {
  createUserCartridgeId,
  mergeCatalogWithUserRoms,
  pickAutostartCartridge,
  sanitizeRomTitle,
} from './sega/sega-catalog-utils';
import { SegaEngine } from './sega/sega-engine';
import { TouchSettings } from './sega/touch-settings';
import { parseSegaRomHeader } from './sega/sega-rom-parser';
import {
  deleteUserRom,
  getUserRomBytes,
  listSavedStateIds,
  listUserRomsMeta,
  readSaveStateBlob,
  saveUserRom,
  writeSaveStateBlob,
} from './sega/sega-storage';
import type {
  CartridgeItem,
  CatalogGameEntry,
  CatalogManifest,
  ConnectedGamepadInfo,
  ConsoleMode,
  GamepadProfilePreference,
  KeyBindings,
  SegaButtonName,
  StoredUserRomMeta,
} from './sega/sega-types';

const FALLBACK_CATALOG: CatalogGameEntry[] = [
  {
    id: 'fixitfelixjr',
    title: 'Fix-It Felix Jr.',
    subtitle: 'Аркада · 16-bit',
    romPath: 'roms/sega/fixitfelixjr.bin',
    year: 2014,
    genre: 'Аркада',
    accent: '#E11D48',
    bundled: true,
    featured: true,
  },
  {
    id: 'oldtowers',
    title: 'Old Towers',
    subtitle: 'Экшен-головоломка · 16-bit',
    romPath: 'roms/sega/oldtowers.bin',
    year: 2018,
    genre: 'Экшен',
    accent: '#8B5CF6',
    bundled: true,
  },
  {
    id: 'cavestory',
    title: 'Cave Story MD',
    subtitle: 'Приключение · 16-bit',
    romPath: 'roms/sega/cavestory.bin',
    year: 2019,
    genre: 'Приключение',
    accent: '#0EA5E9',
    bundled: true,
  },
  {
    id: 'ikplusdeluxe',
    title: 'IK+ Deluxe',
    subtitle: 'Файтинг · 16-bit',
    romPath: 'roms/sega/ikplusdeluxe.bin',
    year: 2018,
    genre: 'Файтинг',
    accent: '#F59E0B',
    bundled: true,
    sixButton: true,
  },
  {
    id: 'mega-cheril-perils',
    title: 'Mega Cheril Perils',
    subtitle: 'Платформер · 16-bit',
    romPath: 'roms/sega/mega-cheril-perils.bin',
    year: 2017,
    genre: 'Платформер',
    accent: '#10B981',
    bundled: true,
  },
  {
    id: 'papicommandoremix',
    title: 'Papi Commando Remix',
    subtitle: 'Шутер · 16-bit',
    romPath: 'roms/sega/papicommandoremix.bin',
    year: 2016,
    genre: 'Шутер',
    accent: '#6366F1',
    bundled: true,
  },
  {
    id: 'mortal-kombat-2',
    title: 'Mortal Kombat II',
    subtitle: 'Файтинг · 6 кнопок · 1994',
    romPath: 'roms/sega/mortal-kombat-2.bin',
    year: 1994,
    genre: 'Файтинг',
    accent: '#DC2626',
    bundled: true,
    sixButton: true,
  },
  {
    id: 'sonic',
    title: 'Sonic the Hedgehog',
    subtitle: 'Платформер · 1991',
    romPath: 'roms/sega/sonic.bin',
    year: 1991,
    genre: 'Платформер',
    accent: '#2563EB',
    bundled: true,
  },
  {
    id: 'streets-of-rage-2',
    title: 'Streets of Rage 2',
    subtitle: "Beat 'em up · 1992",
    romPath: 'roms/sega/streets-of-rage-2.bin',
    year: 1992,
    genre: 'Экшен',
    accent: '#D97706',
    bundled: true,
  },
  {
    id: 'comix-zone',
    title: 'Comix Zone',
    subtitle: 'Экшен · 6 кнопок · 1995',
    romPath: 'roms/sega/comix-zone.bin',
    year: 1995,
    genre: 'Экшен',
    accent: '#9333EA',
    bundled: true,
    sixButton: true,
  },
];

type PadSource = 'screen' | 'keyboard' | 'gamepad';

@Component({
  selector: 'app-root',
  imports: [HandheldShell, CartridgeDock, MatIconModule],
  templateUrl: './app.html',
  styleUrl: './app.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:keydown)': 'onWindowKeyDown($event)',
    '(window:keyup)': 'onWindowKeyUp($event)',
    '(window:blur)': 'onWindowBlur()',
    '(window:gamepadconnected)': 'onGamepadConnected($event)',
    '(window:gamepaddisconnected)': 'onGamepadDisconnected($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
    '(document:fullscreenchange)': 'onFullscreenChange()',
  },
})
export class App implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  private readonly desktopDockRef = viewChild<CartridgeDock>('desktopDock');
  private readonly mobileDockRef = viewChild<CartridgeDock>('mobileDock');

  protected readonly touch = inject(TouchSettings);
  private readonly holds = new Map<SegaButtonName, Set<PadSource>>();
  private engine = new SegaEngine();
  private fullscreenStageEl: HTMLElement | null = null;
  private nativeFullscreenActive = false;
  private gamepadRafId: number | null = null;
  private lastGamepadButtons = new Set<SegaButtonName>();
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private romCache = new Map<string, Uint8Array>();

  protected readonly catalogEntries = signal<CatalogGameEntry[]>(FALLBACK_CATALOG);
  protected readonly userRomsMeta = signal<StoredUserRomMeta[]>([]);
  protected readonly savedStateIds = signal<Set<string>>(new Set());

  protected readonly sidebarOpen = signal<boolean>(false);
  protected readonly mode = signal<ConsoleMode>('menu');
  protected readonly selectedIndex = signal<number>(0);
  protected readonly activeCartridgeId = signal<string | null>(null);
  protected readonly pendingSlotId = signal<string | null>(null);
  protected readonly pressedButtons = signal<Set<SegaButtonName>>(new Set());
  protected readonly muted = signal<boolean>(false);
  protected readonly crtEnabled = signal<boolean>(true);
  protected readonly isFullscreen = signal<boolean>(false);
  protected readonly errorMessage = signal<string>('');
  protected readonly uploadError = signal<string>('');
  protected readonly statusToast = signal<string>('');

  // Key remapping & PS4/Xbox Gamepad Auto-Detection state
  protected readonly keyBindings = signal<KeyBindings>({ ...DEFAULT_KEY_BINDINGS });
  protected readonly listeningButton = signal<SegaButtonName | null>(null);
  protected readonly connectedGamepad = signal<ConnectedGamepadInfo | null>(null);
  protected readonly gamepadPreference = signal<GamepadProfilePreference>('auto');

  protected readonly cartridges = computed<CartridgeItem[]>(() =>
    mergeCatalogWithUserRoms(
      this.catalogEntries(),
      this.userRomsMeta(),
      this.savedStateIds()
    )
  );

  protected readonly activeCartridge = computed<CartridgeItem | null>(() => {
    const id = this.activeCartridgeId();
    if (!id) return null;
    return this.cartridges().find((c) => c.id === id) ?? null;
  });

  protected readonly pendingSlotCartridge = computed<CartridgeItem | null>(() => {
    const id = this.pendingSlotId();
    if (!id) return null;
    return this.cartridges().find((c) => c.id === id) ?? null;
  });

  protected readonly canLoadState = computed<boolean>(() => {
    const id = this.activeCartridgeId();
    if (!id) return false;
    return this.savedStateIds().has(id);
  });

  constructor() {
    if (this.isBrowser) {
      this.keyBindings.set(loadKeyBindingsFromStorage());
      this.syncBodyState('title');
      void this.bootstrapConsole();
      this.startGamepadPolling();
    }
  }

  protected onScreenHostReady(host: HTMLElement): void {
    if (!this.isBrowser) return;
    this.engine.attachHost(host);
  }

  protected onFullscreenStageReady(stage: HTMLElement): void {
    if (!this.isBrowser) return;
    this.fullscreenStageEl = stage;
  }

  protected toggleSidebar(event?: MouseEvent): void {
    (event?.currentTarget as HTMLElement | null)?.blur();
    this.listeningButton.set(null);
    if (this.touch.enabled && !this.sidebarOpen()) this.pauseGame();
    this.sidebarOpen.update((open) => !open);
  }

  protected onStartRebind(button: SegaButtonName): void {
    this.listeningButton.update((current) => (current === button ? null : button));
  }

  protected onResetKeyBindings(): void {
    const fresh: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
    this.keyBindings.set(fresh);
    this.listeningButton.set(null);
    saveKeyBindingsToStorage(fresh);
    this.showToast('Клавиши сброшены');
  }

  private async bootstrapConsole(): Promise<void> {
    let entries = FALLBACK_CATALOG;
    try {
      const response = await fetch('roms/catalog.json', { cache: 'no-cache' });
      if (response.ok) {
        const manifest = (await response.json()) as CatalogManifest;
        if (Array.isArray(manifest.games) && manifest.games.length > 0) {
          entries = manifest.games;
        }
      }
    } catch {
      // Keep fallback static catalog
    }
    this.catalogEntries.set(entries);

    const [storedMeta, saves] = await Promise.all([
      listUserRomsMeta(),
      listSavedStateIds(),
    ]);
    this.userRomsMeta.set(storedMeta);
    this.savedStateIds.set(saves);

    const merged = this.cartridges();
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const target = pickAutostartCartridge(merged);
      if (target) {
        const idx = merged.findIndex((c) => c.id === target.id);
        if (idx >= 0) {
          this.selectedIndex.set(idx);
          void this.launchCartridgeByIndex(idx);
        }
      }
    }
  }

  protected async launchCartridgeByIndex(index: number): Promise<void> {
    this.blurActiveElement();
    this.listeningButton.set(null);
    const list = this.cartridges();
    const cart = list[index];
    if (!cart) return;

    this.selectedIndex.set(index);
    this.uploadError.set('');
    this.errorMessage.set('');

    if (!cart.ready) {
      this.pendingSlotId.set(cart.id);
      this.setConsoleMode('slot_missing');
      return;
    }

    this.pendingSlotId.set(null);
    this.activeCartridgeId.set(cart.id);
    this.setConsoleMode('loading');

    if (this.isBrowser && (this.touch.enabled || window.innerWidth < 768)) {
      this.sidebarOpen.set(false);
    }

    try {
      const bytes = await this.resolveCartridgeBytes(cart);
      const header = parseSegaRomHeader(bytes, cart.fileName);
      if (!header.valid) {
        this.errorMessage.set(header.error ?? 'Некорректный файл Sega ROM.');
        this.setConsoleMode('error');
        return;
      }

      await this.engine.loadRom(bytes, cart.fileName);
      this.setConsoleMode('playing');
      this.showToast(`${cart.title} · 16-bit`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось запустить ROM.';
      this.errorMessage.set(msg);
      this.setConsoleMode('error');
    }
  }

  protected launchSelectedCartridge(): void {
    void this.launchCartridgeByIndex(this.selectedIndex());
  }

  private async resolveCartridgeBytes(cart: CartridgeItem): Promise<Uint8Array> {
    if (cart.userRomId) {
      const stored = await getUserRomBytes(cart.userRomId);
      if (!stored) {
        throw new Error('Локальный ROM не найден в памяти браузера.');
      }
      return stored;
    }

    if (!cart.romPath) {
      throw new Error('Путь к файлу ROM не указан.');
    }

    const cached = this.romCache.get(cart.romPath);
    if (cached) return cached;

    const response = await fetch(cart.romPath);
    if (!response.ok) {
      throw new Error(`Файл ${cart.romPath} не найден (${response.status}).`);
    }
    const buffer = await response.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    this.romCache.set(cart.romPath, bytes);
    return bytes;
  }

  protected async onUploadRomFile(payload: { file: File; slotId?: string }): Promise<void> {
    this.uploadError.set('');
    try {
      const buffer = await payload.file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const header = parseSegaRomHeader(bytes, payload.file.name);
      if (!header.valid) {
        this.uploadError.set(header.error ?? 'Некорректный файл картриджа Sega.');
        return;
      }

      const now = Date.now();
      const id = payload.slotId
        ? `slot-${payload.slotId}`
        : createUserCartridgeId(payload.file.name, now);
      const title = payload.slotId
        ? (this.catalogEntries().find((e) => e.id === payload.slotId)?.title ??
          (header.detectedTitle || sanitizeRomTitle(payload.file.name)))
        : header.detectedTitle || sanitizeRomTitle(payload.file.name);

      await saveUserRom({
        id,
        title,
        fileName: payload.file.name,
        addedAt: now,
        sizeBytes: bytes.length,
        system: header.system,
        regions: header.regions,
        slotId: payload.slotId,
        bytes,
      });

      const updatedMeta = await listUserRomsMeta();
      this.userRomsMeta.set(updatedMeta);

      const targetId = payload.slotId ?? id;
      const newIndex = this.cartridges().findIndex((c) => c.id === targetId);
      if (newIndex >= 0) {
        await this.launchCartridgeByIndex(newIndex);
      }
    } catch (err) {
      this.uploadError.set(
        err instanceof Error ? err.message : 'Ошибка чтения загруженного файла.'
      );
    }
  }

  protected onRequestSlotRomUpload(slotId: string): void {
    const dock = this.desktopDockRef() ?? this.mobileDockRef();
    dock?.triggerSlotUpload(slotId);
  }

  protected async onRemoveUserRom(userRomId: string): Promise<void> {
    const activeCart = this.activeCartridge();
    await deleteUserRom(userRomId);
    const updatedMeta = await listUserRomsMeta();
    this.userRomsMeta.set(updatedMeta);

    if (activeCart?.userRomId === userRomId) {
      this.engine.stop();
      this.activeCartridgeId.set(null);
      this.setConsoleMode('menu');
    }

    const total = this.cartridges().length;
    if (this.selectedIndex() >= total) {
      this.selectedIndex.set(Math.max(0, total - 1));
    }
    this.showToast('ROM удалён из памяти');
  }

  protected onPadDown(btn: SegaButtonName, source: PadSource = 'screen'): void {
    const held = this.holds.get(btn);
    if (held) {
      held.add(source);
      return;
    }
    this.holds.set(btn, new Set([source]));
    this.updatePressedSet(btn, true);

    const currentMode = this.mode();
    if (currentMode === 'menu') {
      this.handleMenuNavigation(btn);
      return;
    }

    if (currentMode === 'slot_missing') {
      if (btn === 'B') {
        this.openMenu();
      } else if (btn === 'A' || btn === 'C' || btn === 'START') {
        const slotId = this.pendingSlotId();
        if (slotId) this.onRequestSlotRomUpload(slotId);
      }
      return;
    }

    if (currentMode === 'paused') {
      if (btn === 'START' || btn === 'B') {
        this.resumeGame();
      }
      return;
    }

    if (currentMode === 'playing') {
      this.engine.buttonDown(btn);
    }
  }

  protected onPadUp(btn: SegaButtonName, source: PadSource = 'screen'): void {
    const held = this.holds.get(btn);
    if (!held?.delete(source) || held.size) return;
    this.holds.delete(btn);
    this.updatePressedSet(btn, false);
    if (this.mode() === 'playing') {
      this.engine.buttonUp(btn);
    }
  }

  private handleMenuNavigation(btn: SegaButtonName): void {
    const list = this.cartridges();
    if (list.length === 0) return;

    if (btn === 'UP') {
      this.selectedIndex.update((i) => (i - 1 + list.length) % list.length);
    } else if (btn === 'DOWN' || btn === 'MODE') {
      this.selectedIndex.update((i) => (i + 1) % list.length);
    } else if (btn === 'START' || btn === 'A' || btn === 'C') {
      void this.launchCartridgeByIndex(this.selectedIndex());
    }
  }

  protected onHomePressed(): void {
    const current = this.mode();
    if (current === 'playing') {
      this.pauseGame();
    } else if (current === 'paused') {
      this.openMenu();
    } else if (current === 'menu' && this.engine.isRunning()) {
      this.resumeGame();
    } else {
      this.openMenu();
    }
  }

  protected pauseGame(): void {
    if (this.mode() !== 'playing') return;
    this.engine.releaseAllButtons();
    this.engine.pause();
    this.clearAllPressedVisuals();
    this.setConsoleMode('paused');
  }

  protected resumeGame(): void {
    this.blurActiveElement();
    if (!this.engine.isRunning()) {
      this.openMenu();
      return;
    }
    this.engine.resume();
    this.setConsoleMode('playing');
  }

  protected resetGame(): void {
    this.blurActiveElement();
    if (!this.engine.isRunning()) return;
    this.engine.reset();
    this.setConsoleMode('playing');
    this.showToast('Консоль сброшена');
  }

  protected async saveState(): Promise<void> {
    const id = this.activeCartridgeId();
    if (!id || !this.engine.isRunning()) return;
    const blob = await this.engine.saveState();
    if (!blob) {
      this.showToast('Не удалось сохранить');
      return;
    }
    const ok = await writeSaveStateBlob(id, blob);
    if (ok) {
      this.savedStateIds.set(await listSavedStateIds());
      this.showToast('Состояние сохранено');
    } else {
      this.showToast('Ошибка записи сейва');
    }
  }

  protected async loadState(): Promise<void> {
    const id = this.activeCartridgeId();
    if (!id || !this.engine.isRunning()) return;
    const blob = await readSaveStateBlob(id);
    if (!blob) {
      this.showToast('Сохранение не найдено');
      return;
    }
    const ok = await this.engine.loadState(blob);
    if (ok) {
      this.setConsoleMode('playing');
      this.showToast('Состояние загружено');
    } else {
      this.showToast('Ошибка загрузки сейва');
    }
  }

  protected openMenu(): void {
    this.engine.releaseAllButtons();
    this.engine.pause();
    this.clearAllPressedVisuals();
    this.pendingSlotId.set(null);
    this.setConsoleMode('menu');
  }

  protected toggleMute(): void {
    const next = !this.muted();
    this.muted.set(next);
    this.engine.setMuted(next);
    this.showToast(next ? 'Звук выключен' : 'Звук включён');
  }

  protected toggleCrt(): void {
    const next = !this.crtEnabled();
    this.crtEnabled.set(next);
    this.showToast(next ? 'CRT-строки вкл' : 'CRT-строки выкл');
  }

  protected toggleFullscreen(): void {
    if (this.isFullscreen()) {
      this.exitFullscreen();
    } else {
      this.enterFullscreen();
    }
  }

  private enterFullscreen(): void {
    this.blurActiveElement();
    this.sidebarOpen.set(false);
    this.isFullscreen.set(true);
    this.showToast('Полный экран');

    if (!this.isBrowser || !this.fullscreenStageEl) return;
    const req = this.fullscreenStageEl.requestFullscreen;
    if (typeof req === 'function') {
      void req
        .call(this.fullscreenStageEl)
        .then(() => {
          this.nativeFullscreenActive = true;
        })
        .catch(() => {
          // CSS theater fullscreen remains active as fallback
        });
    }
  }

  private exitFullscreen(): void {
    this.isFullscreen.set(false);
    this.nativeFullscreenActive = false;
    this.showToast('Обычный экран');

    if (this.isBrowser && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {
        // Ignore exit errors
      });
    }
  }

  protected onFullscreenChange(): void {
    if (!this.isBrowser) return;
    if (document.fullscreenElement) {
      this.nativeFullscreenActive = true;
      this.isFullscreen.set(true);
    } else if (this.nativeFullscreenActive) {
      this.nativeFullscreenActive = false;
      this.isFullscreen.set(false);
    }
  }

  protected onWindowKeyDown(event: KeyboardEvent): void {
    if (!event.isTrusted) return;

    // Keybinding capture mode in Controls sidebar
    const targetBtn = this.listeningButton();
    if (targetBtn) {
      event.preventDefault();
      if (event.code === 'Escape') {
        this.listeningButton.set(null);
        return;
      }
      const next = assignKeyBinding(this.keyBindings(), targetBtn, event.code);
      this.keyBindings.set(next);
      saveKeyBindingsToStorage(next);
      this.listeningButton.set(null);
      this.showToast(`${targetBtn} → ${formatKeyCodeLabel(event.code)}`);
      return;
    }

    if (this.isInteractiveInputTarget(event.target)) return;

    if (event.code === 'Escape') {
      event.preventDefault();
      if (this.isFullscreen() && !document.fullscreenElement) {
        this.exitFullscreen();
      } else if (this.mode() === 'playing') {
        this.pauseGame();
      } else if (this.mode() === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (event.code === 'KeyP') {
      event.preventDefault();
      if (this.mode() === 'playing') this.pauseGame();
      else if (this.mode() === 'paused') this.resumeGame();
      return;
    }

    if (event.code === 'KeyM') {
      event.preventDefault();
      this.toggleMute();
      return;
    }

    const mapped = findSegaButtonForKeyCode(this.keyBindings(), event.code);

    if (event.code === 'KeyF' && !mapped) {
      event.preventDefault();
      if (!event.repeat) this.toggleFullscreen();
      return;
    }

    if (!mapped) return;

    event.preventDefault();
    if (event.repeat) return;
    this.onPadDown(mapped, 'keyboard');
  }

  protected onWindowKeyUp(event: KeyboardEvent): void {
    if (!event.isTrusted || this.listeningButton()) return;
    const mapped = findSegaButtonForKeyCode(this.keyBindings(), event.code);
    if (!mapped) return;
    event.preventDefault();
    this.onPadUp(mapped, 'keyboard');
  }

  protected onGamepadConnected(event: GamepadEvent): void {
    const pad = event.gamepad;
    if (!pad) return;
    const detectedKind = detectGamepadKind(pad.id);
    const displayName = formatGamepadDisplayName(pad.id, detectedKind);
    this.connectedGamepad.set({
      index: pad.index,
      rawId: pad.id,
      displayName,
      detectedKind,
    });
    this.showToast(`Геймпад: ${displayName}`);
  }

  protected onGamepadDisconnected(event: GamepadEvent): void {
    const current = this.connectedGamepad();
    if (current && current.index === event.gamepad.index) {
      this.connectedGamepad.set(null);
      for (const btn of this.lastGamepadButtons) this.onPadUp(btn, 'gamepad');
      this.lastGamepadButtons.clear();
      this.showToast('Геймпад отключён');
    }
  }

  protected onWindowBlur(): void {
    this.engine.releaseAllButtons();
    this.clearAllPressedVisuals();
  }

  protected onVisibilityChange(): void {
    if (!this.isBrowser || !document.hidden) return;
    if (this.touch.enabled && this.mode() === 'playing') this.pauseGame();
    else this.onWindowBlur();
  }

  private startGamepadPolling(): void {
    if (!this.isBrowser || typeof navigator === 'undefined' || !navigator.getGamepads) return;

    const poll = () => {
      const pads = navigator.getGamepads();
      let activePad: Gamepad | null = null;
      if (pads) {
        for (const candidate of pads) {
          if (candidate && candidate.connected) {
            activePad = candidate;
            break;
          }
        }
      }

      // Sync auto-detected controller state if connected before page load
      if (activePad && this.connectedGamepad()?.index !== activePad.index) {
        const detectedKind = detectGamepadKind(activePad.id);
        this.connectedGamepad.set({
          index: activePad.index,
          rawId: activePad.id,
          displayName: formatGamepadDisplayName(activePad.id, detectedKind),
          detectedKind,
        });
      } else if (!activePad && this.connectedGamepad() !== null) {
        this.connectedGamepad.set(null);
      }

      const nextButtons = activePad
        ? mapGamepadToSega6Buttons(activePad.buttons, activePad.axes)
        : new Set<SegaButtonName>();

      for (const btn of nextButtons) {
        if (!this.lastGamepadButtons.has(btn)) {
          this.onPadDown(btn, 'gamepad');
        }
      }
      for (const btn of this.lastGamepadButtons) {
        if (!nextButtons.has(btn)) {
          this.onPadUp(btn, 'gamepad');
        }
      }

      this.lastGamepadButtons = nextButtons;
      this.gamepadRafId = requestAnimationFrame(poll);
    };

    this.gamepadRafId = requestAnimationFrame(poll);
  }

  private isInteractiveInputTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private updatePressedSet(btn: SegaButtonName, pressed: boolean): void {
    this.pressedButtons.update((prev) => {
      const next = new Set(prev);
      if (pressed) next.add(btn);
      else next.delete(btn);
      return next;
    });
  }

  private blurActiveElement(): void {
    if (!this.isBrowser) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  }

  private clearAllPressedVisuals(): void {
    this.holds.clear();
    if (this.pressedButtons().size > 0) {
      this.pressedButtons.set(new Set());
    }
  }

  private setConsoleMode(nextMode: ConsoleMode): void {
    this.mode.set(nextMode);
    if (nextMode === 'playing') this.syncBodyState('playing');
    else if (nextMode === 'paused') this.syncBodyState('paused');
    else this.syncBodyState('title');
  }

  private syncBodyState(state: 'title' | 'playing' | 'paused'): void {
    if (this.isBrowser && document.body) {
      document.body.dataset['state'] = state;
    }
  }

  private showToast(message: string): void {
    this.statusToast.set(message);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.statusToast.set('');
    }, 1800);
  }

  ngOnDestroy(): void {
    if (this.isBrowser && document.fullscreenElement && typeof document.exitFullscreen === 'function') {
      void document.exitFullscreen().catch(() => {
        // Ignore teardown fullscreen exit errors
      });
    }
    if (this.gamepadRafId !== null) {
      cancelAnimationFrame(this.gamepadRafId);
    }
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
    }
    this.engine.destroy();
  }
}
