import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { HoldRepeatDirective } from '../hold-repeat.directive';

@Component({
  imports: [HoldRepeatDirective],
  template: `@if (shown()) {
    <button
      type="button"
      [holdRepeats]="repeats()"
      (appHoldRepeat)="steps = steps + 1"
    >
      +
    </button>
  }`,
})
class HostComponent {
  public readonly shown = signal(true);
  public readonly repeats = signal(true);
  public steps = 0;
}

describe('HoldRepeatDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let button: HTMLButtonElement;

  function pointer(
    type: string,
    init: PointerEventInit = {},
    on: EventTarget = button,
  ): void {
    on.dispatchEvent(
      new PointerEvent(type, {
        bubbles: type !== 'pointerleave',
        isPrimary: true,
        button: 0,
        ...init,
      }),
    );
  }

  /** What the browser sends as the finger or the mouse button goes up over the key. */
  function letGo(): void {
    pointer('pointerup');
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    await fixture.whenStable();
    button = (fixture.nativeElement as HTMLElement).querySelector('button');
    installFakeClock();
  });

  afterEach(async () => {
    // Lets Angular render; a key that still goes on is found by the clock.
    await advance(0);
    uninstallFakeClock();
  });

  it('takes one step for a tap', async () => {
    pointer('pointerdown');
    await advance(200);
    expect(host.steps).toBe(0);
    letGo();
    await advance(2000);

    expect(host.steps).toBe(1);
  });

  it('goes on while it is held down, and stops as it is let go', async () => {
    pointer('pointerdown');
    await advance(419);
    expect(host.steps).toBe(0);

    await advance(1);
    expect(host.steps).toBe(1);
    await advance(330);
    expect(host.steps).toBe(4);

    // The click that ends the hold is no further step.
    letGo();
    await advance(2000);
    expect(host.steps).toBe(4);
  });

  it('steps again with the next tap after a hold', async () => {
    pointer('pointerdown');
    await advance(500);
    letGo();
    expect(host.steps).toBe(1);

    pointer('pointerdown');
    letGo();
    expect(host.steps).toBe(2);
  });

  for (const end of ['pointercancel', 'pointerleave']) {
    it(`stops with ${end}, after which the keyboard steps as before`, async () => {
      pointer('pointerdown');
      await advance(500);
      pointer(end);
      await advance(2000);
      expect(host.steps).toBe(1);

      // Enter and Space, a screen reader: a click without a pointer.
      button.click();
      expect(host.steps).toBe(2);
    });
  }

  it('stops when the window loses the focus', async () => {
    pointer('pointerdown');
    await advance(500);
    pointer('blur', {}, window);
    await advance(2000);

    expect(host.steps).toBe(1);
  });

  it('goes on for the first finger and the main button of a mouse only', async () => {
    pointer('pointerdown', { isPrimary: false });
    await advance(2000);
    pointer('pointerdown', { button: 2 });
    await advance(2000);

    expect(host.steps).toBe(0);
  });

  it('stops when the key goes away', async () => {
    pointer('pointerdown');
    await advance(500);
    host.shown.set(false);
    fixture.detectChanges();
    await advance(2000);

    expect(host.steps).toBe(1);
  });

  it('only taps where repeating is off', async () => {
    host.repeats.set(false);
    fixture.detectChanges();
    pointer('pointerdown');
    await advance(2000);
    expect(host.steps).toBe(0);

    letGo();
    expect(host.steps).toBe(1);
    expect(button.getAttribute('style')).toBeFalsy();
  });

  it('keeps a long press from selecting the sign and from zooming', () => {
    expect(getComputedStyle(button).userSelect).toBe('none');
    expect(getComputedStyle(button).touchAction).toBe('manipulation');
  });
});
