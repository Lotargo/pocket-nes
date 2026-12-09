import { isPlatformBrowser } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  PLATFORM_ID,
  afterEveryRender,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TouchSettings } from '../../sega/touch-settings';
import { TouchGamepad } from '../touch-gamepad/touch-gamepad';
import type * as THREE from 'three';
import {
  CRT_FRAGMENT_SHADER,
  CRT_VERTEX_SHADER,
  FullscreenCrtGlRenderer,
} from '../../sega/crt-shader';
import {
  SCREEN_H,
  SCREEN_W,
  hitTestConsoleScreenUV,
  renderConsoleScreen2D,
  type ScreenRenderState,
} from '../../sega/screen-renderer-2d';
import type { CartridgeItem, ConsoleMode, SegaButtonName } from '../../sega/sega-types';

const PRESSABLE_MESH_TO_BUTTON: Record<string, SegaButtonName> = {
  Btn_A: 'A',
  Label_A: 'A',
  Btn_B: 'B',
  Label_B: 'B',
  Btn_C: 'C',
  Label_C: 'C',
  Btn_X: 'X',
  Label_X: 'X',
  Btn_Y: 'Y',
  Label_Y: 'Y',
  Btn_Z: 'Z',
  Label_Z: 'Z',
  Btn_START: 'START',
  Btn_MODE: 'MODE',
};

const DPAD_MESH_NAMES = new Set([
  'Dpad_Cross',
  'Arrow_UP',
  'Arrow_DOWN',
  'Arrow_LEFT',
  'Arrow_RIGHT',
  'Dpad_Well',
]);

@Component({
  selector: 'app-handheld-shell',
  imports: [MatIconModule, TouchGamepad],
  styleUrl: './handheld-shell.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      class="relative flex h-dvh w-full flex-col items-center justify-center select-none overflow-hidden"
      role="region"
      [attr.aria-label]="touchPlay() ? 'Sega 16-bit' : 'Интерактивная 3D-приставка Sega 16-bit'"
    >
      <!-- 3D WebGL Console Viewport -->
      <div
        #viewportHost
        [attr.inert]="expanded() ? '' : null"
        [class.invisible]="expanded()"
        data-testid="console-3d-viewport"
        class="relative flex-1 w-full min-h-0 flex items-center justify-center touch-none"
        [class.cursor-pointer]="hoverInteractive()"
        [class.cursor-grab]="!hoverInteractive() && !draggingOrbit()"
        [class.cursor-grabbing]="draggingOrbit()"
        (pointerdown)="onStagePointerDown($event)"
        (pointermove)="onStagePointerMove($event)"
        (pointerup)="onStagePointerUp($event)"
        (pointercancel)="onStagePointerUp($event)"
        (lostpointercapture)="onStagePointerUp($event)"
        (window:blur)="releaseStagePointer()"
        (dblclick)="resetOrbit()"
      >
        <canvas
          #threeCanvas
          data-testid="console-3d-canvas"
          class="block h-full w-full outline-none"
        ></canvas>

        @if (!modelLoaded() && !webglUnavailable()) {
          <div
            class="pointer-events-none absolute inset-0 flex items-center justify-center text-xs font-mono-retro text-zinc-400"
          >
            Загрузка 3D-консоли…
          </div>
        }

        @if (webglUnavailable()) {
          <div
            class="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center"
          >
            <p class="text-sm text-zinc-300">
              WebGL недоступен — используйте полноэкранный режим для запуска игр.
            </p>
            <button
              type="button"
              class="rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
              (click)="toggleFullscreen.emit()"
            >
              Открыть экран
            </button>
          </div>
        }
      </div>

      @if (touch.enabled && !expanded() && mode() === 'menu') {
        <div class="absolute top-[calc(50%+25vw)] hidden w-[min(90%,400px)] items-center gap-2 portrait:flex">
          <button type="button" class="grid size-12 shrink-0 place-items-center rounded-2xl bg-zinc-900"
            aria-label="Предыдущий картридж" (click)="browse('UP')">
            <mat-icon>chevron_left</mat-icon>
          </button>
          <button type="button" class="flex h-12 min-w-0 flex-1 items-center justify-center gap-1 rounded-2xl bg-violet-600 px-3 text-sm font-semibold"
            [attr.aria-label]="primaryLaunchLabel() + ' ' + cartridges()[selectedIndex()]?.title"
            (click)="launchSelected.emit()">
            <mat-icon class="shrink-0">play_arrow</mat-icon>
            <span class="truncate">{{ cartridges()[selectedIndex()]?.title }}</span>
          </button>
          <button type="button" class="grid size-12 shrink-0 place-items-center rounded-2xl bg-zinc-900"
            aria-label="Следующий картридж" (click)="browse('DOWN')">
            <mat-icon>chevron_right</mat-icon>
          </button>
        </div>
      }

      <!-- Discreet Bottom Quick-Action Pill Bar -->
      <div
        class="z-20 mb-4 sm:mb-6 flex items-center gap-1.5 rounded-2xl border border-white/[0.10] bg-[#0B0B0E]/90 px-2.5 py-1.5 text-zinc-300 shadow-2xl"
        role="toolbar"
        [class.touch-quick-actions]="touch.enabled"
        [attr.inert]="expanded() ? '' : null"
        [class.invisible]="expanded()"
        aria-label="Быстрые действия приставки"
      >
        <button
          type="button"
          tabindex="-1"
          class="flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          title="HOME / Пауза (P)"
          (click)="onQuickActionClick($event, 'home')"
        >
          <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">home</mat-icon>
          <span class="hidden sm:inline">HOME</span>
        </button>

        <button
          type="button"
          tabindex="-1"
          class="flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          [class.text-violet-300]="crtEnabled()"
          [attr.aria-pressed]="crtEnabled()"
          title="CRT-фильтр"
          (click)="onQuickActionClick($event, 'crt')"
        >
          <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">tv</mat-icon>
          <span class="hidden sm:inline">CRT</span>
        </button>

        <button
          type="button"
          tabindex="-1"
          data-testid="fullscreen-toggle-btn"
          class="flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          [class.text-violet-300]="fullscreen()"
          [attr.aria-pressed]="fullscreen()"
          title="Полный экран (F)"
          (click)="onQuickActionClick($event, 'fullscreen')"
        >
          <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">
            {{ fullscreen() ? 'fullscreen_exit' : 'fullscreen' }}
          </mat-icon>
          <span class="hidden sm:inline">Полный экран</span>
        </button>

        <button
          type="button"
          tabindex="-1"
          class="flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap"
          [attr.aria-pressed]="!muted()"
          title="Звук (M)"
          (click)="onQuickActionClick($event, 'mute')"
        >
          <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">
            {{ muted() ? 'volume_off' : 'volume_up' }}
          </mat-icon>
          <span class="hidden sm:inline">{{ muted() ? 'Без звука' : 'Звук' }}</span>
        </button>

        @if (isTilted()) {
          <button
            type="button"
            tabindex="-1"
            class="flex h-8 items-center gap-1 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/15 whitespace-nowrap"
            title="Сбросить наклон 3D-модели"
            (click)="resetOrbit()"
          >
            <mat-icon class="!text-[15px] !h-[15px] !w-[15px]">center_focus_strong</mat-icon>
            <span class="hidden sm:inline">Центр</span>
          </button>
        }
      </div>

      <!-- One stable emulator canvas for the 3D texture, touch layout and fullscreen. -->
      <div
        #fullscreenStage
        data-testid="fullscreen-stage"
        [class.touch-catalog]="touch.enabled && fullscreen() && !touchPlay()"
        [class.touch-stage]="touchPlay()"
        [class.has-pad]="showTouchPad()"
        [class]="
          expanded()
            ? 'fixed inset-0 z-30 flex items-center justify-center bg-black'
            : 'pointer-events-none fixed left-0 top-0 -z-50 h-[224px] w-[320px] opacity-0 overflow-hidden'
        "
      >
        <div
          [class]="
            expanded()
              ? 'picture relative aspect-[4/3] w-[min(100vw,calc(100dvh*4/3))] h-[min(100dvh,calc(100vw*3/4))] overflow-hidden bg-black'
              : 'relative h-full w-full'
          "
        >
          <!-- Host container for Genesis Plus GX canvas -->
          <div
            #screenHost
            data-testid="sega-screen-host"
            class="absolute inset-0 h-full w-full"
            [class.touch-source]="touch.enabled"
            [class.opacity-0]="expanded() && !showCanvas()"
          ></div>

          @if (expanded()) {
            @if (crtEnabled() && showCanvas()) {
              <canvas
                #fullscreenCrtCanvas
                data-testid="fullscreen-crt-canvas"
                class="pointer-events-none absolute inset-0 z-10 h-full w-full"
              ></canvas>
            }

            <!-- Fullscreen Diegetic Home Menu -->
            @if (mode() === 'menu') {
              <div
                class="absolute inset-0 z-20 flex flex-col bg-[#0B0D13] p-6 text-zinc-100"
                data-testid="console-home-screen"
              >
                <div class="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
                  <span class="font-mono-retro text-sm font-bold tracking-wider text-violet-300">
                    MEGA DRIVE · 6-BTN
                  </span>
                  <span class="font-mono-retro text-xs text-zinc-400">
                    {{ readyCount() }}/{{ cartridges().length }} ГОТОВО
                  </span>
                </div>

                <div
                  class="flex-1 overflow-y-auto space-y-1.5 pr-1"
                  role="listbox"
                  aria-label="Список 16-битных картриджей"
                >
                  @for (cart of cartridges(); track cart.id; let idx = $index) {
                    <button
                      type="button"
                      role="option"
                      [attr.aria-selected]="idx === selectedIndex()"
                      class="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left transition-colors"
                      [class.bg-violet-600/25]="idx === selectedIndex()"
                      [class.text-white]="idx === selectedIndex()"
                      [class.text-zinc-300]="idx !== selectedIndex()"
                      [class.hover:bg-white/5]="idx !== selectedIndex()"
                      (click)="selectAndLaunch.emit(idx)"
                    >
                      <div class="flex items-center gap-2 min-w-0">
                        <span
                          class="font-mono-retro text-xs w-4 shrink-0"
                          [class.text-violet-300]="idx === selectedIndex()"
                          [class.opacity-0]="idx !== selectedIndex()"
                          aria-hidden="true"
                        >
                          ▶
                        </span>
                        <span class="truncate text-sm font-semibold">{{ cart.title }}</span>
                      </div>
                      <span
                        class="font-mono-retro shrink-0 text-xs"
                        [class.text-emerald-300]="cart.ready"
                        [class.text-amber-300]="!cart.ready"
                      >
                        {{ cart.ready ? '16-BIT' : '+ ROM' }}
                      </span>
                    </button>
                  }
                </div>

                <div class="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                  <span class="font-mono-retro text-xs text-zinc-400 truncate">
                    ▲▼ Выбор · START Запуск
                  </span>
                  <button
                    type="button"
                    data-start="true"
                    class="shrink-0 rounded-lg bg-violet-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 whitespace-nowrap"
                    (click)="launchSelected.emit()"
                  >
                    {{ primaryLaunchLabel() }}
                  </button>
                </div>
              </div>
            }

            <!-- Fullscreen Slot Missing -->
            @if (mode() === 'slot_missing' && pendingSlotCartridge(); as slotCart) {
              <div
                class="absolute inset-0 z-20 flex flex-col justify-between bg-[#0B0D13] p-6 text-zinc-100"
                data-testid="slot-missing-screen"
              >
                <div>
                  <div class="flex items-center gap-2 text-amber-300 mb-2">
                    <mat-icon class="!text-[20px] !h-[20px] !w-[20px]">memory</mat-icon>
                    <span class="font-mono-retro text-sm font-bold tracking-wide uppercase truncate">
                      {{ slotCart.title }}
                    </span>
                  </div>
                  <p class="text-sm leading-snug text-zinc-300">
                    Вставьте свой файл <span class="font-mono-retro text-violet-300">.bin / .md / .gen</span>, и он сохранится в браузере.
                  </p>
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-violet-500"
                    (click)="requestSlotRomUpload.emit(slotCart.id)"
                  >
                    <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">upload_file</mat-icon>
                    Вставить ROM
                  </button>
                  <button
                    type="button"
                    class="rounded-lg bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-700"
                    (click)="openMenu.emit()"
                  >
                    Назад
                  </button>
                </div>
              </div>
            }

            <!-- Fullscreen Loading -->
            @if (mode() === 'loading') {
              <div
                class="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-[#0B0D13] p-6 text-center"
              >
                <div class="h-6 w-6 animate-spin rounded-full border-2 border-violet-400 border-t-transparent"></div>
                <p class="font-mono-retro text-sm text-zinc-200">Загрузка 16-bit…</p>
                @if (activeCartridge(); as active) {
                  <p class="text-xs text-zinc-400 truncate max-w-full">{{ active.title }}</p>
                }
              </div>
            }

            <!-- Fullscreen Error -->
            @if (mode() === 'error') {
              <div
                class="absolute inset-0 z-20 flex flex-col justify-between bg-[#0B0D13] p-6 text-zinc-100"
                role="alert"
              >
                <div>
                  <p class="font-mono-retro text-sm font-bold text-rose-400 mb-2">ОШИБКА ЗАПУСКА</p>
                  <p class="text-sm text-zinc-300 leading-snug">{{ errorMessage() }}</p>
                </div>
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="flex-1 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
                    (click)="launchSelected.emit()"
                  >
                    Повторить
                  </button>
                  <button
                    type="button"
                    class="rounded-lg bg-zinc-800 px-4 py-2 text-sm font-medium text-zinc-200 hover:bg-zinc-700"
                    (click)="openMenu.emit()"
                  >
                    Меню
                  </button>
                </div>
              </div>
            }

            <!-- Fullscreen Pause Overlay -->
            @if (mode() === 'paused') {
              <div
                class="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 p-6 text-zinc-100"
                data-testid="pause-overlay"
              >
                <p class="font-mono-retro text-sm font-bold tracking-[0.2em] text-zinc-200 mb-4 uppercase">
                  ПАУЗА
                </p>
                <div class="w-full max-w-[260px] space-y-2">
                  <button
                    type="button"
                    class="flex w-full items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500"
                    (click)="resumeGame.emit()"
                  >
                    <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">play_arrow</mat-icon>
                    Продолжить
                  </button>
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      class="flex items-center justify-center gap-1 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                      (click)="saveState.emit()"
                    >
                      <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">save</mat-icon>
                      Сохранить
                    </button>
                    <button
                      type="button"
                      class="flex items-center justify-center gap-1 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40 disabled:pointer-events-none"
                      [disabled]="!canLoadState()"
                      (click)="loadState.emit()"
                    >
                      <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">restore</mat-icon>
                      Загрузить
                    </button>
                  </div>
                  <div class="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      class="flex items-center justify-center gap-1 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                      (click)="resetGame.emit()"
                    >
                      <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">restart_alt</mat-icon>
                      Сброс
                    </button>
                    <button
                      type="button"
                      class="flex items-center justify-center gap-1 rounded-lg bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                      (click)="openMenu.emit()"
                    >
                      <mat-icon class="!text-[16px] !h-[16px] !w-[16px]">apps</mat-icon>
                      Картриджи
                    </button>
                  </div>
                </div>
              </div>
            }

            <!-- Toast inside top-left in Fullscreen -->
            @if (statusToast()) {
              <div
                class="pointer-events-none absolute top-3 left-3 z-30 rounded border border-emerald-400/25 bg-black/90 px-2.5 py-1 font-mono-retro text-xs text-emerald-300 whitespace-nowrap"
              >
                {{ statusToast() }}
              </div>
            }
          }
        </div>

        @if (touchPlay()) {
          <div class="touch-panel">
            <div class="touch-tools" role="toolbar" aria-label="Игра" data-testid="touch-toolbar">
              <div>
                @if (fullscreen()) {
                  <button type="button" data-testid="touch-toggle-pad"
                    [attr.aria-label]="showTouchPad() ? 'Скрыть кнопки' : 'Показать кнопки'"
                    [attr.aria-pressed]="showTouchPad()" (click)="toggleTouchPad()">
                    <mat-icon>sports_esports</mat-icon>
                  </button>
                } @else {
                  <button type="button" data-testid="sidebar-toggle-btn"
                    aria-label="Открыть меню приставки" (click)="showSidebar.emit()">
                    <mat-icon>menu</mat-icon>
                  </button>
                }
                <button type="button" [attr.aria-label]="mode() === 'paused' ? 'Продолжить игру' : 'Пауза'"
                  (click)="onQuickActionClick($event, 'pause')">
                  <mat-icon>{{ mode() === 'paused' ? 'play_arrow' : 'pause' }}</mat-icon>
                </button>
              </div>
              <span class="game-title">{{ activeCartridge()?.title }}</span>
              <div>
                <button type="button" aria-label="CRT-фильтр" [attr.aria-pressed]="crtEnabled()"
                  (click)="onQuickActionClick($event, 'crt')">
                  <mat-icon>tv</mat-icon>
                </button>
                <button type="button" [attr.aria-label]="muted() ? 'Включить звук' : 'Выключить звук'"
                  (click)="onQuickActionClick($event, 'mute')">
                  <mat-icon>{{ muted() ? 'volume_off' : 'volume_up' }}</mat-icon>
                </button>
                <button type="button"
                  [attr.data-testid]="fullscreen() ? 'fullscreen-exit-btn' : 'touch-fullscreen-btn'"
                  [attr.aria-label]="fullscreen() ? 'Выйти из полноэкранного режима' : 'Полный экран'"
                  (click)="onQuickActionClick($event, 'fullscreen')">
                  <mat-icon>{{ fullscreen() ? 'fullscreen_exit' : 'fullscreen' }}</mat-icon>
                </button>
              </div>
            </div>
            @if (showTouchPad() && mode() === 'playing') {
              <app-touch-gamepad [pressed]="pressedButtons()"
                (padDown)="padDown.emit($event)" (padUp)="padUp.emit($event)" />
            }
          </div>
        }

        @if (fullscreen() && !touchPlay()) {
          <div
            class="overlay-tools fixed top-3 right-3 z-40 flex items-center gap-1 rounded-xl border border-white/15 bg-black/75 p-1 text-zinc-200 shadow-lg opacity-45 transition-opacity hover:opacity-100 focus-within:opacity-100"
            data-testid="fullscreen-hud"
          >
            @if (mode() === 'playing' || mode() === 'paused') {
              <button
                type="button"
                tabindex="-1"
                class="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 hover:text-white"
                [attr.aria-label]="mode() === 'paused' ? 'Продолжить игру' : 'Пауза'"
                [title]="mode() === 'paused' ? 'Продолжить (P)' : 'Пауза (P)'"
                (click)="onQuickActionClick($event, 'pause')"
              >
                <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">
                  {{ mode() === 'paused' ? 'play_arrow' : 'pause' }}
                </mat-icon>
              </button>
            }

            <button
              type="button"
              tabindex="-1"
              class="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 hover:text-white"
              [class.text-violet-300]="crtEnabled()"
              [attr.aria-label]="crtEnabled() ? 'Выключить CRT-строки' : 'Включить CRT-строки'"
              title="CRT-фильтр"
              (click)="onQuickActionClick($event, 'crt')"
            >
              <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">tv</mat-icon>
            </button>

            <button
              type="button"
              tabindex="-1"
              class="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-white/15 hover:text-white"
              [attr.aria-label]="muted() ? 'Включить звук' : 'Выключить звук'"
              title="Звук (M)"
              (click)="onQuickActionClick($event, 'mute')"
            >
              <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">
                {{ muted() ? 'volume_off' : 'volume_up' }}
              </mat-icon>
            </button>

            <button
              type="button"
              tabindex="-1"
              data-testid="fullscreen-exit-btn"
              class="flex h-8 items-center gap-1 rounded-lg bg-white/10 px-2.5 text-xs font-medium text-white hover:bg-white/20 whitespace-nowrap"
              aria-label="Выйти из полноэкранного режима"
              title="Выйти (F / Esc)"
              (click)="onQuickActionClick($event, 'fullscreen')"
            >
              <mat-icon class="!text-[18px] !h-[18px] !w-[18px]">fullscreen_exit</mat-icon>
              <span class="hidden sm:inline">Выход</span>
            </button>
          </div>
        }
      </div>
    </div>
  `,
})
export class HandheldShell implements OnDestroy {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);
  private readonly ngZone = inject(NgZone);

  readonly mode = input.required<ConsoleMode>();
  readonly cartridges = input.required<readonly CartridgeItem[]>();
  readonly selectedIndex = input.required<number>();
  readonly activeCartridge = input<CartridgeItem | null>(null);
  readonly pendingSlotCartridge = input<CartridgeItem | null>(null);
  readonly pressedButtons = input.required<ReadonlySet<SegaButtonName>>();
  readonly muted = input.required<boolean>();
  readonly crtEnabled = input.required<boolean>();
  readonly fullscreen = input.required<boolean>();
  readonly canLoadState = input.required<boolean>();
  readonly errorMessage = input<string>('');
  readonly statusToast = input<string>('');

  readonly screenHostReady = output<HTMLElement>();
  readonly fullscreenStageReady = output<HTMLElement>();
  readonly padDown = output<SegaButtonName>();
  readonly padUp = output<SegaButtonName>();
  readonly homePressed = output<void>();
  readonly showSidebar = output<void>();
  readonly toggleMute = output<void>();
  readonly toggleCrt = output<void>();
  readonly toggleFullscreen = output<void>();
  readonly selectAndLaunch = output<number>();
  readonly launchSelected = output<void>();
  readonly requestSlotRomUpload = output<string>();
  readonly resumeGame = output<void>();
  readonly saveState = output<void>();
  readonly loadState = output<void>();
  readonly resetGame = output<void>();
  readonly openMenu = output<void>();

  private readonly viewportHostRef = viewChild<ElementRef<HTMLElement>>('viewportHost');
  private readonly threeCanvasRef = viewChild<ElementRef<HTMLCanvasElement>>('threeCanvas');
  private readonly screenHostRef = viewChild<ElementRef<HTMLElement>>('screenHost');
  private readonly fullscreenStageRef = viewChild<ElementRef<HTMLElement>>('fullscreenStage');
  private readonly fullscreenCrtCanvasRef =
    viewChild<ElementRef<HTMLCanvasElement>>('fullscreenCrtCanvas');

  protected readonly modelLoaded = signal(false);
  protected readonly webglUnavailable = signal(false);
  protected readonly hoverInteractive = signal(false);
  protected readonly draggingOrbit = signal(false);
  protected readonly isTilted = signal(false);

  protected readonly showCanvas = computed(
    () => this.mode() === 'playing' || this.mode() === 'paused'
  );
  protected readonly touch = inject(TouchSettings);
  private readonly touchPad = viewChild(TouchGamepad);
  protected readonly touchPlay = computed(() => this.touch.enabled && this.showCanvas());
  protected readonly expanded = computed(() => this.fullscreen() || this.touchPlay());
  protected readonly showTouchPad = computed(
    () => this.touchPlay() && (!this.fullscreen() || this.touch.fullscreenButtons())
  );
  protected readonly readyCount = computed(
    () => this.cartridges().filter((c) => c.ready).length
  );
  protected readonly primaryLaunchLabel = computed(() => {
    const selected = this.cartridges()[this.selectedIndex()];
    if (!selected) return 'Запустить';
    return selected.ready ? 'Запустить' : 'Вставить ROM';
  });

  private lastEmittedHost: HTMLElement | null = null;
  private lastEmittedStage: HTMLElement | null = null;
  private threeInitialized = false;
  private rafId: number | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private pictureObserver: ResizeObserver | null = null;

  // Three.js scene objects (loaded lazily in browser)
  private threeMod: typeof import('three') | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private consolePivot: THREE.Group | null = null;
  private interactiveMeshes: THREE.Object3D[] = [];
  private screenMesh: THREE.Mesh | null = null;
  private dpadObj: THREE.Object3D | null = null;
  private buttonNodes = new Map<SegaButtonName, { obj: THREE.Object3D; restZ: number }>();

  // 2D offscreen screen texture & CRT shader material
  private screen2dCanvas: HTMLCanvasElement | null = null;
  private screen2dCtx: CanvasRenderingContext2D | null = null;
  private screenTexture: THREE.CanvasTexture | null = null;
  private screenShaderMat: THREE.ShaderMaterial | null = null;
  private absGrainTexture: THREE.CanvasTexture | null = null;
  private fullscreenCrtCanvasEl: HTMLCanvasElement | null = null;
  private fullscreenCrtGl: FullscreenCrtGlRenderer | null = null;

  // Pointer / Orbit state
  private raycaster: THREE.Raycaster | null = null;
  private destroyed = false;
  private activePointerId: number | null = null;
  private activePointerMode: 'button' | 'dpad' | 'orbit' | null = null;
  private activePointerButton: SegaButtonName | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private currentYaw = 0;
  private currentPitch = 0;

  constructor() {
    afterEveryRender(() => {
      const el = this.screenHostRef()?.nativeElement;
      if (el && el.isConnected && el !== this.lastEmittedHost) {
        this.lastEmittedHost = el;
        // Some WebKit compositors go black if a running WebGL buffer is resized.
        // On touch devices resize the presentation only, keeping the source at 4:3.
        if (this.touch.enabled && el.parentElement) {
          this.pictureObserver?.disconnect();
          this.pictureObserver = new ResizeObserver(([entry]) => {
            el.style.transform = 'scale(' + entry.contentRect.width / 320 + ')';
          });
          this.pictureObserver.observe(el.parentElement);
        }
        this.screenHostReady.emit(el);
      }
      const stageEl = this.fullscreenStageRef()?.nativeElement;
      if (stageEl && stageEl.isConnected && stageEl !== this.lastEmittedStage) {
        this.lastEmittedStage = stageEl;
        this.fullscreenStageReady.emit(stageEl);
      }
      if (this.isBrowser && !this.threeInitialized) {
        this.threeInitialized = true;
        void this.initThreeScene();
      }
    });
  }

  private async initThreeScene(): Promise<void> {
    const canvas = this.threeCanvasRef()?.nativeElement;
    const container = this.viewportHostRef()?.nativeElement;
    if (!canvas || !container) return;

    try {
      const [THREE, { RoomEnvironment }, { GLTFLoader }] = await Promise.all([
        import('three'),
        import('three/examples/jsm/environments/RoomEnvironment.js'),
        import('three/examples/jsm/loaders/GLTFLoader.js'),
      ]);
      if (this.destroyed) return;
      this.threeMod = THREE;
      this.raycaster = new THREE.Raycaster();

      const renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.94;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer = renderer;

      const scene = new THREE.Scene();
      this.scene = scene;

      const pmrem = new THREE.PMREMGenerator(renderer);
      this.pmremGenerator = pmrem;
      const roomEnv = new RoomEnvironment();
      this.envTarget = pmrem.fromScene(roomEnv, 0.04);
      scene.environment = this.envTarget.texture;
      scene.environmentIntensity = 0.24;
      roomEnv.dispose();

      // Studio lighting echoing banner.jpg: controlled neutral key + violet & cobalt rim lights
      const keyLight = new THREE.PointLight(0xfffcfa, 18);
      keyLight.position.set(-2.2, 2.4, 3.2);
      scene.add(keyLight);

      const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.26);
      fillLight.position.set(1.8, -0.8, 2.6);
      scene.add(fillLight);

      const violetRim = new THREE.DirectionalLight(0x8b5cf6, 1.7);
      violetRim.position.set(2.6, 1.4, -1.6);
      scene.add(violetRim);

      const blueRim = new THREE.DirectionalLight(0x3b82f6, 1.15);
      blueRim.position.set(-2.5, -1.2, -1.8);
      scene.add(blueRim);

      const camera = new THREE.PerspectiveCamera(15, 1.6, 1, 100);
      this.camera = camera;

      const pivot = new THREE.Group();
      // Pitch around the console's local axis to keep both ends in frame at full yaw.
      pivot.rotation.order = 'YXZ';
      scene.add(pivot);
      this.consolePivot = pivot;

      // Offscreen 2D screen texture (4:3) aligned with glTF UV orientation (flipY = false)
      const offscreen = document.createElement('canvas');
      offscreen.width = SCREEN_W;
      offscreen.height = SCREEN_H;
      this.screen2dCanvas = offscreen;
      this.screen2dCtx = offscreen.getContext('2d');
      const tex = new THREE.CanvasTexture(offscreen);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.screenTexture = tex;

      this.resizeViewport();
      this.resizeObserver = new ResizeObserver(() => this.resizeViewport());
      this.resizeObserver.observe(container);

      const modelUrl = new URL('models/pocket-16bit.glb', document.baseURI).href;
      const loader = new GLTFLoader();
      loader.load(
        modelUrl,
        (gltf) => {
          this.setupLoadedModel(gltf.scene, pivot, tex);
          this.modelLoaded.set(true);
        },
        undefined,
        () => {
          this.webglUnavailable.set(true);
        }
      );

      this.ngZone.runOutsideAngular(() => {
        const tick = () => {
          this.rafId = requestAnimationFrame(tick);
          this.animateFrame();
        };
        this.rafId = requestAnimationFrame(tick);
      });
    } catch {
      this.webglUnavailable.set(true);
    }
  }

  private setupLoadedModel(
    model: THREE.Group,
    pivot: THREE.Group,
    screenTex: THREE.CanvasTexture
  ): void {
    const THREE = this.threeMod;
    if (!THREE) return;

    // Center bounding box cleanly on pivot
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.sub(center);
    pivot.add(model);

    const buttonRootNames: Record<string, SegaButtonName> = {
      Btn_A: 'A',
      Btn_B: 'B',
      Btn_C: 'C',
      Btn_X: 'X',
      Btn_Y: 'Y',
      Btn_Z: 'Z',
      Btn_START: 'START',
      Btn_MODE: 'MODE',
    };

    const grainTex = this.createAbsGrainTexture(THREE);
    const hitSet = new Set<THREE.Object3D>();
    model.traverse((obj) => {
      if (obj.name in buttonRootNames) {
        const btn = buttonRootNames[obj.name];
        this.buttonNodes.set(btn, { obj, restZ: obj.position.z });
      }
      if (obj.name === 'Dpad_Cross') {
        this.dpadObj = obj;
      }
      if (obj instanceof THREE.Mesh && obj.name === 'Console_Body' && grainTex) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial && m.name === 'Mat_Shell_Grey') {
            m.bumpMap = grainTex;
            m.bumpScale = 0.0007;
            m.needsUpdate = true;
          }
        }
      }
      if (obj.name === 'ScreenSurface' && obj instanceof THREE.Mesh) {
        // The studio artwork fills the taller glass. Fit the live 4:3 image to it
        // by scaling the mesh so pointer hits still use the full 0..1 UV range.
        const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
        obj.scale.y *= (size.x * SCREEN_H) / (size.y * SCREEN_W);
        const shaderMat = new THREE.ShaderMaterial({
          uniforms: {
            uMap: { value: screenTex },
            uResolution: { value: new THREE.Vector2(SCREEN_W, SCREEN_H) },
            uCrtEnabled: { value: this.crtEnabled() ? 1.0 : 0.0 },
            uFlipY: { value: 0.0 },
          },
          vertexShader: CRT_VERTEX_SHADER,
          fragmentShader: CRT_FRAGMENT_SHADER,
          toneMapped: false,
        });
        obj.material = shaderMat;
        this.screenShaderMat = shaderMat;
        this.screenMesh = obj;
        hitSet.add(obj);
      }
      if (
        obj instanceof THREE.Mesh &&
        (obj.name in PRESSABLE_MESH_TO_BUTTON ||
          DPAD_MESH_NAMES.has(obj.name) ||
          obj.name === 'Shoulder_L' ||
          obj.name === 'Shoulder_R')
      ) {
        hitSet.add(obj);
      }
    });

    this.interactiveMeshes = Array.from(hitSet);
  }

  private createAbsGrainTexture(THREE: typeof import('three')): THREE.CanvasTexture | null {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const img = ctx.createImageData(size, size);
    const data = img.data;
    let seed = 1337;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const v = 112 + ((seed >>> 24) & 31);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(14, 14);
    this.absGrainTexture = tex;
    return tex;
  }

  private resizeViewport(): void {
    const THREE = this.threeMod;
    const container = this.viewportHostRef()?.nativeElement;
    const renderer = this.renderer;
    const camera = this.camera;
    if (!THREE || !container || !renderer || !camera) return;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;

    // Include clearance for the shoulder buttons and the near edge during rotation.
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const hFovRad = 2 * Math.atan(Math.tan(vFovRad / 2) * camera.aspect);
    const distForWidth = 2.44 / 2 / Math.tan(hFovRad / 2);
    const distForHeight = 1.32 / 2 / Math.tan(vFovRad / 2);
    camera.position.set(0, 0.03, Math.max(distForWidth, distForHeight));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
  }

  private buildRenderState(): ScreenRenderState {
    const hostEl = this.screenHostRef()?.nativeElement;
    const emuCanvas = hostEl?.querySelector('canvas[data-testid="sega-canvas"]') as
      | HTMLCanvasElement
      | null;

    return {
      mode: this.mode(),
      cartridges: this.cartridges(),
      selectedIndex: this.selectedIndex(),
      activeCartridge: this.activeCartridge(),
      pendingSlotCartridge: this.pendingSlotCartridge(),
      crtEnabled: this.crtEnabled(),
      canLoadState: this.canLoadState(),
      errorMessage: this.errorMessage(),
      statusToast: this.statusToast(),
      emulatorCanvas: emuCanvas,
    };
  }

  private animateFrame(): void {
    const renderer = this.renderer;
    const scene = this.scene;
    const camera = this.camera;
    if (!renderer || !scene || !camera) return;

    const state = this.buildRenderState();

    // Both expanded layouts can draw the CRT shader directly over the emulator.
    if (this.expanded()) {
      const fsCrtCanvas = this.fullscreenCrtCanvasRef()?.nativeElement ?? null;
      if (fsCrtCanvas && this.crtEnabled() && this.showCanvas() && state.emulatorCanvas) {
        if (this.fullscreenCrtCanvasEl !== fsCrtCanvas) {
          this.fullscreenCrtGl?.dispose();
          this.fullscreenCrtCanvasEl = fsCrtCanvas;
          this.fullscreenCrtGl = new FullscreenCrtGlRenderer(fsCrtCanvas);
        }
        if (this.fullscreenCrtGl?.isReady()) {
          if (this.touchPlay()) {
            this.fullscreenCrtGl.render(state.emulatorCanvas, 960, 720);
            return;
          }
          const rect = fsCrtCanvas.getBoundingClientRect();
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const w = Math.max(320, Math.round(rect.width * dpr));
          const h = Math.max(240, Math.round(rect.height * dpr));
          this.fullscreenCrtGl.render(state.emulatorCanvas, w, h);
        }
      }
      return;
    }

    // 1. Update live 2D screen texture & CRT shader uniform
    if (this.screen2dCtx && this.screenTexture) {
      renderConsoleScreen2D(this.screen2dCtx, state);
      this.screenTexture.needsUpdate = true;
    }
    if (this.screenShaderMat) {
      this.screenShaderMat.uniforms['uCrtEnabled'].value = this.crtEnabled() ? 1.0 : 0.0;
    }

    // 2. Smoothly animate 3D console tilt
    if (this.consolePivot) {
      this.currentYaw += (this.targetYaw - this.currentYaw) * 0.16;
      this.currentPitch += (this.targetPitch - this.currentPitch) * 0.16;
      this.consolePivot.rotation.y = this.currentYaw;
      this.consolePivot.rotation.x = this.currentPitch;
    }

    // 3. Animate physical 3D button travel + D-Pad tilt from live pressedButtons()
    const pressed = this.pressedButtons();
    for (const [btn, entry] of this.buttonNodes) {
      const targetZ = pressed.has(btn) ? entry.restZ - 0.010 : entry.restZ;
      entry.obj.position.z += (targetZ - entry.obj.position.z) * 0.38;
    }

    if (this.dpadObj) {
      const rx = (pressed.has('DOWN') ? 0.14 : 0) - (pressed.has('UP') ? 0.14 : 0);
      const ry = (pressed.has('RIGHT') ? 0.14 : 0) - (pressed.has('LEFT') ? 0.14 : 0);
      this.dpadObj.rotation.x += (rx - this.dpadObj.rotation.x) * 0.35;
      this.dpadObj.rotation.y += (ry - this.dpadObj.rotation.y) * 0.35;
    }

    renderer.render(scene, camera);
  }

  private raycastPointer(clientX: number, clientY: number): THREE.Intersection | null {
    const THREE = this.threeMod;
    const canvas = this.threeCanvasRef()?.nativeElement;
    const camera = this.camera;
    if (!THREE || !this.raycaster || !canvas || !camera || this.interactiveMeshes.length === 0) {
      return null;
    }

    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, camera);
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
    return hits[0] ?? null;
  }

  private resolveDpadDirection(hitPoint: THREE.Vector3): SegaButtonName {
    if (!this.dpadObj) return 'UP';
    const local = this.dpadObj.worldToLocal(hitPoint.clone());
    if (Math.abs(local.x) > Math.abs(local.y)) {
      return local.x >= 0 ? 'RIGHT' : 'LEFT';
    }
    return local.y >= 0 ? 'UP' : 'DOWN';
  }

  protected onStagePointerDown(event: PointerEvent): void {
    if (event.button !== 0 || this.expanded() || this.activePointerId !== null) return;

    const target = event.currentTarget as HTMLElement | null;
    if (target && typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(event.pointerId);
      } catch {
        // Ignore synthetic pointer capture errors
      }
    }

    this.activePointerId = event.pointerId;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;

    const hit = this.raycastPointer(event.clientX, event.clientY);
    if (hit) {
      const name = hit.object.name;
      if (name in PRESSABLE_MESH_TO_BUTTON) {
        const btn = PRESSABLE_MESH_TO_BUTTON[name];
        this.activePointerMode = 'button';
        this.activePointerButton = btn;
        this.padDown.emit(btn);
        return;
      }

      if (DPAD_MESH_NAMES.has(name)) {
        const dir = this.resolveDpadDirection(hit.point);
        this.activePointerMode = 'dpad';
        this.activePointerButton = dir;
        this.padDown.emit(dir);
        return;
      }

      if (name === 'Shoulder_L') {
        this.activePointerMode = null;
        this.homePressed.emit();
        return;
      }

      if (name === 'Shoulder_R') {
        this.activePointerMode = null;
        this.toggleFullscreen.emit();
        return;
      }

      if (hit.object === this.screenMesh && hit.uv) {
        const action = hitTestConsoleScreenUV(hit.uv.x, hit.uv.y, this.buildRenderState());
        if (action) {
          this.activePointerMode = null;
          this.dispatchScreenAction(action);
          return;
        }
      }
    }

    // Orbit tilt on shell body or background
    this.activePointerMode = 'orbit';
    this.draggingOrbit.set(true);
  }

  protected onStagePointerMove(event: PointerEvent): void {
    if (this.expanded()) return;

    if (this.activePointerId === event.pointerId) {
      if (this.activePointerMode === 'orbit') {
        const dx = event.clientX - this.lastPointerX;
        const dy = event.clientY - this.lastPointerY;
        this.lastPointerX = event.clientX;
        this.lastPointerY = event.clientY;

        this.targetYaw = Math.max(-0.52, Math.min(0.52, this.targetYaw + dx * 0.0055));
        this.targetPitch = Math.max(-0.32, Math.min(0.32, this.targetPitch + dy * 0.0045));
        if (Math.abs(this.targetYaw) > 0.02 || Math.abs(this.targetPitch) > 0.02) {
          this.isTilted.set(true);
        }
        return;
      }

      if (this.activePointerMode === 'dpad') {
        const hit = this.raycastPointer(event.clientX, event.clientY);
        if (hit && DPAD_MESH_NAMES.has(hit.object.name)) {
          const nextDir = this.resolveDpadDirection(hit.point);
          if (nextDir !== this.activePointerButton) {
            if (this.activePointerButton) {
              this.padUp.emit(this.activePointerButton);
            }
            this.activePointerButton = nextDir;
            this.padDown.emit(nextDir);
          }
        }
        return;
      }
      return;
    }

    // Hover cursor feedback when not dragging
    const hit = this.raycastPointer(event.clientX, event.clientY);
    if (!hit) {
      this.hoverInteractive.set(false);
      return;
    }
    const name = hit.object.name;
    const isButtonOrPad =
      name in PRESSABLE_MESH_TO_BUTTON ||
      DPAD_MESH_NAMES.has(name) ||
      name === 'Shoulder_L' ||
      name === 'Shoulder_R';
    if (isButtonOrPad) {
      this.hoverInteractive.set(true);
      return;
    }
    if (hit.object === this.screenMesh && hit.uv) {
      this.hoverInteractive.set(
        hitTestConsoleScreenUV(hit.uv.x, hit.uv.y, this.buildRenderState()) !== null
      );
      return;
    }
    this.hoverInteractive.set(false);
  }

  protected onStagePointerUp(event: PointerEvent): void {
    if (this.activePointerId === event.pointerId) this.releaseStagePointer();
  }

  protected releaseStagePointer(): void {
    if (this.activePointerButton) {
      this.padUp.emit(this.activePointerButton);
    }
    this.activePointerId = null;
    this.activePointerMode = null;
    this.activePointerButton = null;
    this.draggingOrbit.set(false);
  }

  private dispatchScreenAction(action: NonNullable<ReturnType<typeof hitTestConsoleScreenUV>>): void {
    switch (action.type) {
      case 'select_and_launch':
        this.selectAndLaunch.emit(action.index);
        break;
      case 'launch_selected':
        this.launchSelected.emit();
        break;
      case 'resume':
        this.resumeGame.emit();
        break;
      case 'save':
        this.saveState.emit();
        break;
      case 'load':
        this.loadState.emit();
        break;
      case 'reset':
        this.resetGame.emit();
        break;
      case 'menu':
        this.openMenu.emit();
        break;
      case 'upload_slot':
        this.requestSlotRomUpload.emit(action.slotId);
        break;
    }
  }

  protected resetOrbit(): void {
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.isTilted.set(false);
  }

  protected browse(direction: 'UP' | 'DOWN'): void {
    this.padDown.emit(direction);
    this.padUp.emit(direction);
  }

  protected toggleTouchPad(): void {
    this.touchPad()?.releaseAll();
    this.touch.toggleFullscreenButtons();
  }

  protected onQuickActionClick(
    event: MouseEvent,
    action: 'crt' | 'mute' | 'fullscreen' | 'pause' | 'home'
  ): void {
    (event.currentTarget as HTMLElement | null)?.blur();
    if (action === 'crt') this.toggleCrt.emit();
    else if (action === 'mute') this.toggleMute.emit();
    else if (action === 'fullscreen') {
      this.touchPad()?.releaseAll();
      this.toggleFullscreen.emit();
    } else if (action === 'pause') {
      if (this.mode() === 'paused') this.resumeGame.emit();
      else this.homePressed.emit();
    } else {
      this.homePressed.emit();
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    this.resizeObserver?.disconnect();
    this.pictureObserver?.disconnect();
    this.fullscreenCrtGl?.dispose();
    this.absGrainTexture?.dispose();
    this.screenShaderMat?.dispose();
    this.screenTexture?.dispose();
    this.envTarget?.dispose();
    this.pmremGenerator?.dispose();
    const THREE = this.threeMod;
    if (this.scene && THREE) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m?.dispose();
        }
      });
    }
    this.renderer?.dispose();
  }
}
