import {
  ChangeDetectionStrategy, Component, OnDestroy, inject, input, output,
} from '@angular/core';
import { SEGA_BUTTON_LABELS } from '../../sega/key-bindings';
import type { SegaButtonName } from '../../sega/sega-types';
import { TouchSettings } from '../../sega/touch-settings';
import { dpadButtons, slideButton, type TouchTarget } from './touch-input';

interface Contact {
  started: number;
  directionPad: boolean;
  bounds: DOMRect;
  targets: TouchTarget[];
  keys: SegaButtonName[];
}

@Component({
  selector: 'app-touch-gamepad',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './touch-gamepad.html',
  styleUrl: './touch-gamepad.css',
  host: {
    '(pointerdown)': 'begin($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'end($event)',
    '(pointercancel)': 'end($event)',
    '(lostpointercapture)': 'end($event)',
    '(contextmenu)': '$event.preventDefault()',
    '(window:blur)': 'releaseAll()',
    '(window:pagehide)': 'releaseAll()',
    '(window:resize)': 'releaseAll()',
    '(document:visibilitychange)': 'releaseAll()',
  },
})
export class TouchGamepad implements OnDestroy {
  readonly pressed = input.required<ReadonlySet<SegaButtonName>>();
  readonly padDown = output<SegaButtonName>();
  readonly padUp = output<SegaButtonName>();

  protected readonly directions = ['UP', 'LEFT', 'RIGHT', 'DOWN'] as const;
  protected readonly actions = ['X', 'Y', 'Z', 'A', 'B', 'C'] as const;
  protected readonly labels = SEGA_BUTTON_LABELS;
  private readonly touch = inject(TouchSettings);
  private readonly contacts = new Map<number, Contact>();
  private readonly holds = new Map<SegaButtonName, number>();
  private readonly tapTimers = new Set<number>();

  protected begin(event: PointerEvent): void {
    if (event.button !== 0 || !(event.target instanceof Element)) return;
    const zone = event.target.closest<HTMLElement>('[data-zone]');
    if (!zone) return;
    event.preventDefault();
    zone.setPointerCapture(event.pointerId);

    // Measure once, before the pressed styles change. Captured moves keep the same target.
    const directionPad = zone.dataset['zone'] === 'dpad';
    const caps = zone.matches('button') ? [zone] : Array.from(zone.querySelectorAll('button'));
    const targets = directionPad ? [] : caps.map(cap => {
      const rect = cap.getBoundingClientRect();
      return {
        key: cap.dataset['key'] as SegaButtonName,
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
        radius: rect.width / 2,
      };
    });
    this.contacts.set(event.pointerId, {
      started: performance.now(), directionPad, bounds: zone.getBoundingClientRect(), targets, keys: [],
    });
    this.move(event);
  }

  protected move(event: PointerEvent): void {
    const contact = this.contacts.get(event.pointerId);
    if (!contact) return;
    const { bounds, keys, targets } = contact;
    const next = contact.directionPad
      ? dpadButtons(
          2 * (event.clientX - bounds.left) / bounds.width - 1,
          2 * (event.clientY - bounds.top) / bounds.height - 1,
          keys,
        )
      : slideButton(event.clientX, event.clientY, targets, keys[0]);
    this.update(contact, next);
  }

  protected end(event: PointerEvent): void {
    const contact = this.contacts.get(event.pointerId);
    if (!contact) return;
    this.contacts.delete(event.pointerId);
    // A very short tap can fall entirely between two emulator frames.
    // Slides, directions, cancellations and normal holds still release immediately.
    const remaining = 40 - (performance.now() - contact.started);
    if (event.type === 'pointerup' && !contact.directionPad && contact.keys.length && remaining > 0) {
      const timer = window.setTimeout(() => {
        this.tapTimers.delete(timer);
        this.update(contact, []);
      }, remaining);
      this.tapTimers.add(timer);
    } else {
      this.update(contact, []);
    }
  }

  // A second finger can land on a button that is already held.
  private update(contact: Contact, next: SegaButtonName[]): void {
    const previous = contact.keys;
    contact.keys = next;
    for (const key of previous) {
      if (next.includes(key)) continue;
      const count = this.holds.get(key)! - 1;
      if (count) this.holds.set(key, count);
      else {
        this.holds.delete(key);
        this.padUp.emit(key);
      }
    }
    let pulse = false;
    for (const key of next) {
      if (previous.includes(key)) continue;
      const count = this.holds.get(key) ?? 0;
      this.holds.set(key, count + 1);
      if (!count) {
        this.padDown.emit(key);
        pulse = true;
      }
    }
    if (pulse) this.touch.pulse();
  }

  releaseAll(): void {
    this.contacts.clear();
    for (const timer of this.tapTimers) window.clearTimeout(timer);
    this.tapTimers.clear();
    for (const key of this.holds.keys()) this.padUp.emit(key);
    this.holds.clear();
  }

  ngOnDestroy(): void {
    this.releaseAll();
  }
}
