import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LongPressTime } from '../../services/long-press-time';
import { LongPressDirective } from '../long-press.directive';

@Component({
  imports: [LongPressDirective],
  template: `<button
    (click)="taps = taps + 1"
    (long-press)="longPresses = longPresses + 1"
  >
    Add
  </button>`,
})
class HostComponent {
  public taps = 0;
  public longPresses = 0;
}

describe('LongPressDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let button: HTMLButtonElement;
  const time = signal(500);

  beforeEach(() => {
    time.set(500);
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        { provide: LongPressTime, useValue: { ms: time } },
      ],
    });
    jasmine.clock().install();
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    button = (fixture.nativeElement as HTMLElement).querySelector('button');
  });

  afterEach(() => jasmine.clock().uninstall());

  function holdAndRelease(ms: number): void {
    button.dispatchEvent(new Event('touchstart'));
    jasmine.clock().tick(ms);
    button.dispatchEvent(new Event('touchend'));
  }

  it('leaves a click alone, as keyboards and screen readers send it', () => {
    button.click();

    expect(fixture.componentInstance.taps).toBe(1);
    expect(fixture.componentInstance.longPresses).toBe(0);
  });

  it('does not tap as well when a long press ends in a click', () => {
    holdAndRelease(600);
    button.click();

    expect(fixture.componentInstance.longPresses).toBe(1);
    expect(fixture.componentInstance.taps).toBe(0);

    jasmine.clock().tick(1000);
    button.click();
    expect(fixture.componentInstance.taps).toBe(1);
  });

  it('waits for the time of the platform', () => {
    time.set(1000);
    holdAndRelease(900);
    expect(fixture.componentInstance.longPresses).toBe(0);

    jasmine.clock().tick(1000);
    holdAndRelease(1000);
    expect(fixture.componentInstance.longPresses).toBe(1);
    jasmine.clock().tick(1000);
  });

  it('takes the context menu key and Shift+F10 for a long press', () => {
    for (const init of [
      { key: 'ContextMenu' },
      { key: 'F10', shiftKey: true },
    ]) {
      const event = new KeyboardEvent('keydown', {
        ...init,
        bubbles: true,
        cancelable: true,
      });
      button.dispatchEvent(event);
      expect(event.defaultPrevented).toBeTrue();
    }
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10' }));
    // A key held down repeats; it asks for the menu once, not for a stack of sheets.
    button.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ContextMenu', repeat: true }),
    );
    expect(fixture.componentInstance.longPresses).toBe(2);

    // A key is no touch: the click that follows still taps.
    button.click();
    expect(fixture.componentInstance.taps).toBe(1);
  });

  it('takes a short press for a tap', () => {
    holdAndRelease(100);
    button.click();

    expect(fixture.componentInstance.longPresses).toBe(0);
    expect(fixture.componentInstance.taps).toBe(1);
  });

  for (const end of [
    'touchmove',
    'touchcancel',
    'pointerup',
    'pointercancel',
  ]) {
    it(`gives up the long press on ${end}`, () => {
      button.dispatchEvent(new Event('touchstart'));
      jasmine.clock().tick(100);
      button.dispatchEvent(new Event(end));
      jasmine.clock().tick(600);

      expect(fixture.componentInstance.longPresses).toBe(0);
    });
  }

  it('blocks taps on the page only until the long press is over', () => {
    holdAndRelease(600);
    expect(document.body.classList).toContain('disablePointerEvents');

    jasmine.clock().tick(750);
    expect(document.body.classList).not.toContain('disablePointerEvents');
    jasmine.clock().tick(25 + 16);
  });
});
