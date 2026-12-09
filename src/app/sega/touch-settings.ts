import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';

const STORAGE_KEY = 'pocket-sega16-touch-v1';

@Injectable({ providedIn: 'root' })
export class TouchSettings {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly enabled = this.browser && (
    window.matchMedia?.('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && !window.matchMedia?.('(hover: hover)').matches)
  );
  readonly canVibrate = this.enabled && typeof navigator.vibrate === 'function';
  readonly vibration = signal(this.canVibrate);
  readonly fullscreenButtons = signal(true);

  constructor() {
    if (!this.enabled) return;
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
      if (saved?.vibration === false) this.vibration.set(false);
      if (saved?.fullscreenButtons === false) this.fullscreenButtons.set(false);
    } catch {
      // Storage may be blocked or from an older version.
    }
  }

  toggleVibration(): void {
    if (!this.canVibrate) return;
    this.vibration.update(value => !value);
    this.save();
    this.pulse();
  }

  toggleFullscreenButtons(): void {
    this.fullscreenButtons.update(value => !value);
    this.save();
  }

  pulse(): void {
    if (this.vibration() && this.canVibrate) navigator.vibrate(12);
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        vibration: this.vibration(),
        fullscreenButtons: this.fullscreenButtons(),
      }));
    } catch {
      // The settings still work for this session.
    }
  }
}
