import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { TouchSettings } from '../../sega/touch-settings';
import { TouchGamepad } from './touch-gamepad';

describe('TouchGamepad contacts', () => {
  function setup() {
    const pulse = vi.fn();
    TestBed.configureTestingModule({
      providers: [{ provide: TouchSettings, useValue: { pulse } }],
    });
    const fixture = TestBed.createComponent(TouchGamepad);
    fixture.componentRef.setInput('pressed', new Set());
    fixture.detectChanges();

    const events: string[] = [];
    fixture.componentInstance.padDown.subscribe(key => events.push('+' + key));
    fixture.componentInstance.padUp.subscribe(key => events.push('-' + key));

    const root: HTMLElement = fixture.nativeElement;
    const dpad = root.querySelector<HTMLElement>('.dpad')!;
    const actions = root.querySelector<HTMLElement>('.actions')!;
    dpad.setPointerCapture = actions.setPointerCapture = vi.fn();
    dpad.getBoundingClientRect = () => new DOMRect(0, 0, 100, 100);
    actions.querySelectorAll('button').forEach((cap, i) => {
      cap.getBoundingClientRect = () => new DOMRect(150 + (i % 3) * 50, i < 3 ? 0 : 50, 44, 44);
    });

    function send(zone: HTMLElement, type: string, id: number, x = 0, y = 0) {
      zone.dispatchEvent(new PointerEvent(type, {
        pointerId: id, bubbles: true, clientX: x, clientY: y, pointerType: 'touch',
      }));
    }
    return { dpad, actions, send, events, pulse };
  }

  it('keeps the direction held while the other thumb slides and releases', () => {
    const { dpad, actions, send, events, pulse } = setup();
    send(dpad, 'pointerdown', 1, 90, 50);
    send(actions, 'pointerdown', 2, 172, 72);
    send(dpad, 'pointermove', 1, 84, 16);
    send(actions, 'pointermove', 2, 222, 72);
    send(actions, 'pointermove', 2, 223, 71);
    send(actions, 'pointercancel', 2);
    send(dpad, 'lostpointercapture', 1);
    expect(events).toEqual(['+RIGHT', '+A', '+UP', '-A', '+B', '-B', '-RIGHT', '-UP']);
    expect(pulse).toHaveBeenCalledTimes(4);
  });

  it('releases a shared button once, even when focus is lost mid-gesture', () => {
    const { actions, send, events } = setup();
    send(actions, 'pointerdown', 1, 170, 72);
    send(actions, 'pointerdown', 2, 178, 72);
    send(actions, 'pointercancel', 1);
    expect(events).toEqual(['+A']);
    window.dispatchEvent(new Event('blur'));
    send(actions, 'pointermove', 2, 222, 72);
    send(actions, 'pointerup', 2);
    expect(events).toEqual(['+A', '-A']);
  });

  it('keeps a short tap visible to the emulator for at least one frame', () => {
    const { actions, send, events } = setup();
    vi.useFakeTimers();
    try {
      send(actions, 'pointerdown', 1, 222, 22);
      send(actions, 'pointerup', 1);
      expect(events).toEqual(['+Y']);
      vi.advanceTimersByTime(45);
      expect(events).toEqual(['+Y', '-Y']);
    } finally {
      vi.useRealTimers();
    }
  });
});
