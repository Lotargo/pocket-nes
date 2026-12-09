import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TouchSettings } from '../../sega/touch-settings';
import {
  getGamepadButtonLabels,
  getGamepadKindBadge,
  resolveEffectiveGamepadKind,
} from '../../sega/gamepad-profiles';
import {
  SEGA_BUTTON_LABELS,
  SEGA_BUTTON_ORDER,
  formatKeyCodeLabel,
} from '../../sega/key-bindings';
import type {
  CartridgeItem,
  ConnectedGamepadInfo,
  GamepadProfilePreference,
  KeyBindings,
  SegaButtonName,
} from '../../sega/sega-types';

type SidebarTab = 'games' | 'controls';

@Component({
  selector: 'app-cartridge-dock',
  imports: [MatIconModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    @media (pointer: coarse) {
      [role=tab], [role=listitem] button { min-height: 40px; }
      aside > div:first-child button { min-width: 40px; min-height: 40px; }
    }

    .touch-switch {
      appearance: none;
      flex: none;
      width: 42px;
      height: 25px;
      border-radius: 20px;
      padding: 3px;
      background: #41414a;
      cursor: pointer;
    }
    .touch-switch::before {
      content: '';
      display: block;
      border-radius: 50%;
      background: white;
      width: 19px;
      height: 19px;
    }
    .touch-switch:checked { background: #7c3aed; }
    .touch-switch:checked::before { transform: translateX(17px); }
    .touch-switch:disabled { opacity: .45; cursor: default; }
  `,
  template: `
    <aside
      class="flex h-full flex-col bg-[#0A0A0A] text-zinc-100"
      aria-label="Меню приставки Sega 16-bit"
    >
      <!-- Top Sidebar Header -->
      <div class="border-b border-white/[0.08] px-5 pt-4 pb-3">
        <div class="flex items-center justify-between gap-3">
          <div class="min-w-0">
            <h1 class="text-sm font-semibold tracking-tight text-white">Sega Mega Drive 16-bit</h1>
            <p class="mt-0.5 text-xs text-zinc-500">Genesis Plus GX · 6 кнопок</p>
          </div>

          <button
            type="button"
            class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#141414] text-zinc-400 transition-colors hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-white"
            aria-label="Скрыть боковое меню"
            (click)="closeSidebar.emit()"
          >
            <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">chevron_left</mat-icon>
          </button>
        </div>

        <!-- Clean v0 Segmented Navigation Tabs -->
        <div
          class="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-[#141414] p-1 border border-white/[0.06]"
          role="tablist"
          aria-label="Разделы меню"
        >
          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeTab() === 'games'"
            class="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
            [class.bg-white]="activeTab() === 'games'"
            [class.text-black]="activeTab() === 'games'"
            [class.text-zinc-400]="activeTab() !== 'games'"
            [class.hover:text-white]="activeTab() !== 'games'"
            (click)="activeTab.set('games')"
          >
            <mat-icon class="!text-[15px] !h-[15px] !w-[15px]">sports_esports</mat-icon>
            Картриджи
          </button>

          <button
            type="button"
            role="tab"
            [attr.aria-selected]="activeTab() === 'controls'"
            class="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
            [class.bg-white]="activeTab() === 'controls'"
            [class.text-black]="activeTab() === 'controls'"
            [class.text-zinc-400]="activeTab() !== 'controls'"
            [class.hover:text-white]="activeTab() !== 'controls'"
            (click)="activeTab.set('controls')"
          >
            <mat-icon class="!text-[15px] !h-[15px] !w-[15px]">keyboard</mat-icon>
            Управление
          </button>
        </div>
      </div>

      <!-- Hidden File Input shared across tabs/slots -->
      <input
        #romFileInput
        type="file"
        accept=".bin,.md,.gen,.smd,.sms,.gg,application/octet-stream"
        class="sr-only"
        aria-label="Выбрать файл картриджа Sega (.bin, .md, .gen)"
        (change)="onFileSelected($event)"
      />

      <!-- Scrollable Body -->
      <div class="flex-1 overflow-y-auto px-5 py-4 space-y-5">
        @if (activeTab() === 'games') {
          <!-- Cartridge List -->
          <div class="space-y-2" role="list" aria-label="16-битные игры">
            @for (cart of cartridges(); track cart.id; let idx = $index) {
              <div
                role="listitem"
                class="flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 transition-colors"
                [class.border-white/25]="activeCartridgeId() === cart.id"
                [class.bg-[#161616]]="activeCartridgeId() === cart.id"
                [class.border-white/[0.08]]="activeCartridgeId() !== cart.id"
                [class.bg-[#111111]]="activeCartridgeId() !== cart.id"
              >
                <div class="flex items-center gap-2.5 min-w-0">
                  <div
                    class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white font-mono-retro text-[10px] font-bold"
                    [style.background-color]="cart.accent"
                    aria-hidden="true"
                  >
                    16B
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="truncate text-[13px] font-medium text-white">{{ cart.title }}</span>
                      @if (activeCartridgeId() === cart.id) {
                        <span class="font-mono-retro text-[10px] text-zinc-400 shrink-0">· В слоте</span>
                      }
                    </div>
                    <div class="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500 truncate">
                      <span class="truncate">{{ cart.subtitle }}</span>
                      @if (cart.hasSaveState) {
                        <span aria-hidden="true">·</span>
                        <span class="text-emerald-400 shrink-0">Сейв</span>
                      }
                    </div>
                  </div>
                </div>

                <div class="flex items-center gap-1 shrink-0">
                  @if (cart.ready) {
                    <button
                      type="button"
                      class="flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-black transition-colors hover:bg-zinc-200 whitespace-nowrap"
                      [attr.aria-label]="'Запустить ' + cart.title"
                      (click)="onLaunchClick($event, idx)"
                    >
                      <mat-icon class="!text-[15px] !h-[15px] !w-[15px]">play_arrow</mat-icon>
                      Играть
                    </button>
                  } @else {
                    <button
                      type="button"
                      class="flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#181818] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] whitespace-nowrap"
                      [attr.aria-label]="'Вставить ROM для ' + cart.title"
                      (click)="triggerSlotUpload(cart.id)"
                    >
                      <mat-icon class="!text-[14px] !h-[14px] !w-[14px]">upload_file</mat-icon>
                      ROM
                    </button>
                  }

                  @if (cart.userRomId) {
                    <button
                      type="button"
                      class="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-rose-500/15 hover:text-rose-300"
                      [attr.aria-label]="'Удалить локальный ROM ' + cart.title"
                      title="Удалить ROM"
                      (click)="removeUserRom.emit(cart.userRomId)"
                    >
                      <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">delete_outline</mat-icon>
                    </button>
                  }
                </div>
              </div>
            }
          </div>

          <!-- Drag & Drop / Upload Custom 16-bit ROM -->
          <div
            class="rounded-xl border border-dashed p-3.5 transition-colors"
            [class.border-white/50]="dragActive()"
            [class.bg-white/[0.06]]="dragActive()"
            [class.border-white/[0.14]]="!dragActive()"
            [class.bg-[#111111]]="!dragActive()"
            (dragover)="onDragOver($event)"
            (dragleave)="onDragLeave($event)"
            (drop)="onDrop($event)"
          >
            <p class="text-xs font-medium text-white">Добавить свой 16-битный ROM</p>
            <p class="mt-0.5 text-[11px] leading-relaxed text-zinc-500">
              Перетащите .bin, .md, .gen или .smd — сохранится в браузере (IndexedDB)
            </p>
            <button
              type="button"
              class="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#181818] px-3 py-2 text-xs font-medium text-zinc-100 transition-colors hover:bg-white/[0.08] whitespace-nowrap"
              (click)="triggerGeneralUpload()"
            >
              <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">upload_file</mat-icon>
              Выбрать файл Sega ROM
            </button>

            @if (uploadError()) {
              <p class="mt-2 text-xs text-rose-400" role="alert">
                {{ uploadError() }}
              </p>
            }
          </div>
        } @else {
          <!-- CONTROLS TAB: PS4 / Xbox Auto-Detection + Live Key Remapping -->
          <div class="space-y-5" data-testid="controls-panel">
            @if (touch.enabled) {
              <section class="rounded-xl border border-white/[0.08] bg-[#111111] px-3.5 py-3">
                <h2 class="flex items-center gap-2 text-sm font-semibold text-white">
                  <mat-icon class="!text-[18px] !h-[18px] !w-[18px] text-violet-300">touch_app</mat-icon>
                  Сенсорное управление
                </h2>
                <label class="mt-2 flex min-h-12 cursor-pointer items-center justify-between gap-3">
                  <span class="text-sm">
                    Виброотклик
                    @if (!touch.canVibrate) {
                      <span class="block text-xs text-zinc-400">Недоступен в этом браузере</span>
                    }
                  </span>
                  <input type="checkbox" role="switch" aria-label="Виброотклик"
                    data-testid="touch-vibration" [checked]="touch.vibration()"
                    [disabled]="!touch.canVibrate" (change)="touch.toggleVibration()"
                    class="touch-switch" />
                </label>
                <label class="flex min-h-12 cursor-pointer items-center justify-between gap-3 border-t border-white/10">
                  <span class="text-sm">Кнопки в полном экране</span>
                  <input type="checkbox" role="switch" aria-label="Кнопки в полном экране"
                    data-testid="touch-fullscreen-buttons" [checked]="touch.fullscreenButtons()"
                    (change)="touch.toggleFullscreenButtons()" class="touch-switch" />
                </label>
                <p class="mt-1 text-xs leading-relaxed text-zinc-400">
                  Веди палец по крестовине или кнопкам, не отрывая его. Можно нажимать несколько кнопок сразу.
                </p>
              </section>
            }
            <!-- Gamepad Auto-Detection Card -->
            <section class="rounded-xl border border-white/[0.08] bg-[#111111] p-3.5">
              <div class="flex items-start justify-between gap-2.5">
                <div class="min-w-0 flex-1">
                  <h2 class="text-xs font-semibold text-white">Геймпад PS4 / Xbox</h2>
                  @if (connectedGamepad(); as pad) {
                    <p class="mt-0.5 text-xs text-emerald-400" data-testid="gamepad-status">
                      Подключён: {{ pad.displayName }}
                    </p>
                  } @else {
                    <p class="mt-0.5 text-[11px] text-zinc-500" data-testid="gamepad-status">
                      Автоопределение активно — подключите геймпад и нажмите любую кнопку
                    </p>
                  }
                </div>
                <span
                  class="flex h-6 w-6 shrink-0 items-center justify-center text-zinc-400"
                  aria-hidden="true"
                >
                  <mat-icon class="!text-[20px] !h-[20px] !w-[20px] !leading-[20px] !overflow-visible">
                    gamepad
                  </mat-icon>
                </span>
              </div>

              <!-- Profile Preference Segmented Switcher -->
              <div
                class="mt-3 grid grid-cols-3 gap-1 rounded-lg bg-[#0A0A0A] p-1 border border-white/[0.06]"
                role="group"
                aria-label="Раскладка геймпада"
              >
                <button
                  type="button"
                  class="rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap"
                  [class.bg-white]="gamepadPreference() === 'auto'"
                  [class.text-black]="gamepadPreference() === 'auto'"
                  [class.text-zinc-400]="gamepadPreference() !== 'auto'"
                  (click)="gamepadPreferenceChange.emit('auto')"
                >
                  Авто
                </button>
                <button
                  type="button"
                  class="rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap"
                  [class.bg-white]="gamepadPreference() === 'ps4'"
                  [class.text-black]="gamepadPreference() === 'ps4'"
                  [class.text-zinc-400]="gamepadPreference() !== 'ps4'"
                  (click)="gamepadPreferenceChange.emit('ps4')"
                >
                  PS4 / PS5
                </button>
                <button
                  type="button"
                  class="rounded-md py-1 text-[11px] font-medium transition-colors whitespace-nowrap"
                  [class.bg-white]="gamepadPreference() === 'xbox'"
                  [class.text-black]="gamepadPreference() === 'xbox'"
                  [class.text-zinc-400]="gamepadPreference() !== 'xbox'"
                  (click)="gamepadPreferenceChange.emit('xbox')"
                >
                  Xbox
                </button>
              </div>

              <!-- Active Controller Legend -->
              <p class="mt-2.5 text-[11px] text-zinc-400">
                Профиль: <span class="text-zinc-200">{{ effectiveGamepadBadge() }}</span>
              </p>
              <div class="mt-2 grid grid-cols-2 gap-1.5 text-[11px]">
                @for (btn of gamepadPreviewButtons; track btn) {
                  <div
                    class="flex items-center justify-between rounded-md border border-white/[0.06] bg-[#0A0A0A] px-2.5 py-1.5"
                  >
                    <span class="text-zinc-400">{{ buttonLabel(btn) }}</span>
                    <span class="font-mono-retro font-semibold text-white">
                      {{ gamepadLabels()[btn] }}
                    </span>
                  </div>
                }
              </div>
            </section>

            <!-- Custom Keyboard Binding Section -->
            <section class="rounded-xl border border-white/[0.08] bg-[#111111] p-3.5">
              <div class="flex items-center justify-between gap-2 mb-3">
                <div>
                  <h2 class="text-xs font-semibold text-white">Назначение клавиш</h2>
                  <p class="mt-0.5 text-[11px] text-zinc-500">
                    Нажмите на кнопку и выберите новую клавишу
                  </p>
                </div>
                <button
                  type="button"
                  class="rounded-md border border-white/[0.12] bg-[#181818] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white whitespace-nowrap"
                  (click)="resetKeyBindings.emit()"
                >
                  Сбросить
                </button>
              </div>

              <div class="space-y-1.5" role="list" aria-label="Назначения клавиш клавиатуры">
                @for (btn of buttonOrder; track btn) {
                  <div
                    role="listitem"
                    class="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#0A0A0A] px-3 py-1.5"
                  >
                    <span class="text-xs text-zinc-300">{{ buttonLabel(btn) }}</span>
                    <button
                      type="button"
                      [attr.data-testid]="'rebind-' + btn"
                      [attr.aria-label]="'Назначить клавишу для ' + buttonLabel(btn)"
                      class="min-w-[84px] rounded-md border px-2.5 py-1 font-mono-retro text-[11px] font-semibold transition-colors whitespace-nowrap text-center"
                      [class.border-violet-400]="listeningButton() === btn"
                      [class.bg-violet-500/20]="listeningButton() === btn"
                      [class.text-violet-200]="listeningButton() === btn"
                      [class.border-white/[0.12]]="listeningButton() !== btn"
                      [class.bg-[#161616]]="listeningButton() !== btn"
                      [class.text-white]="listeningButton() !== btn"
                      [class.hover:bg-white/[0.08]]="listeningButton() !== btn"
                      (click)="onRebindClick($event, btn)"
                    >
                      {{
                        listeningButton() === btn
                          ? 'Нажмите…'
                          : formatKey(keyBindings()[btn])
                      }}
                    </button>
                  </div>
                }
              </div>
            </section>
          </div>
        }
      </div>
    </aside>
  `,
})
export class CartridgeDock {
  protected readonly touch = inject(TouchSettings);
  readonly cartridges = input.required<readonly CartridgeItem[]>();
  readonly activeCartridgeId = input<string | null>(null);
  readonly uploadError = input<string>('');
  readonly keyBindings = input.required<KeyBindings>();
  readonly listeningButton = input<SegaButtonName | null>(null);
  readonly connectedGamepad = input<ConnectedGamepadInfo | null>(null);
  readonly gamepadPreference = input.required<GamepadProfilePreference>();

  readonly launchCartridge = output<number>();
  readonly uploadRomFile = output<{ file: File; slotId?: string }>();
  readonly removeUserRom = output<string>();
  readonly closeSidebar = output<void>();
  readonly startRebind = output<SegaButtonName>();
  readonly resetKeyBindings = output<void>();
  readonly gamepadPreferenceChange = output<GamepadProfilePreference>();

  private readonly fileInputRef = viewChild<ElementRef<HTMLInputElement>>('romFileInput');
  protected readonly activeTab = signal<SidebarTab>('games');
  protected readonly dragActive = signal(false);
  private pendingSlotId: string | undefined;

  protected readonly buttonOrder = SEGA_BUTTON_ORDER;
  protected readonly gamepadPreviewButtons: readonly SegaButtonName[] = [
    'A',
    'B',
    'C',
    'X',
    'Y',
    'Z',
    'START',
    'MODE',
  ];

  protected readonly effectiveGamepadKind = computed(() =>
    resolveEffectiveGamepadKind(this.gamepadPreference(), this.connectedGamepad())
  );

  protected readonly effectiveGamepadBadge = computed(() =>
    getGamepadKindBadge(this.effectiveGamepadKind())
  );

  protected readonly gamepadLabels = computed(() =>
    getGamepadButtonLabels(this.effectiveGamepadKind())
  );

  protected buttonLabel(btn: SegaButtonName): string {
    return SEGA_BUTTON_LABELS[btn];
  }

  protected formatKey(code: string): string {
    return formatKeyCodeLabel(code);
  }

  triggerGeneralUpload(): void {
    this.pendingSlotId = undefined;
    this.openFilePicker();
  }

  triggerSlotUpload(slotId: string): void {
    this.pendingSlotId = slotId;
    this.openFilePicker();
  }

  private openFilePicker(): void {
    const inputEl = this.fileInputRef()?.nativeElement;
    if (!inputEl) return;
    inputEl.value = '';
    inputEl.click();
  }

  protected onLaunchClick(event: MouseEvent, idx: number): void {
    (event.currentTarget as HTMLElement | null)?.blur();
    this.launchCartridge.emit(idx);
  }

  protected onRebindClick(event: MouseEvent, btn: SegaButtonName): void {
    (event.currentTarget as HTMLElement | null)?.blur();
    this.startRebind.emit(btn);
  }

  protected onFileSelected(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (!file) return;
    this.uploadRomFile.emit({ file, slotId: this.pendingSlotId });
    this.pendingSlotId = undefined;
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(true);
  }

  protected onDragLeave(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragActive.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (!file) return;
    this.uploadRomFile.emit({ file, slotId: undefined });
  }
}
