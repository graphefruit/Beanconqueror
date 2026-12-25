import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { DigitRollComponent, DigitStep } from '../digit-roll.component';

@Component({
  imports: [DigitRollComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<span
    style="display: inline-grid; align-items: baseline; font: 40px/1 monospace"
  >
    <app-digit-roll [step]="step()" />
    <span class="number" style="grid-area: 1 / 1">{{ step()?.to }}</span>
  </span>`,
})
class HostComponent {
  public readonly step = signal<DigitStep | null>(null);
}

describe('DigitRollComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const roll = () =>
    (fixture.nativeElement as HTMLElement).querySelector('app-digit-roll');
  const digits = () => [...roll().querySelectorAll<HTMLElement>('.digit')];
  const moving = () =>
    roll()
      .getAnimations({ subtree: true })
      .map(({ effect }) => (effect as KeyframeEffect).target.textContent);

  async function step(from: string, to: string, by: -1 | 1): Promise<void> {
    fixture.componentInstance.step.set({ from, to, by });
    fixture.detectChanges();
    await advance(0);
  }

  beforeEach(() => {
    installFakeClock();
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    uninstallFakeClock();
  });

  it('shows nothing while nothing is stepped', () => {
    expect(roll().classList).not.toContain('rolling');
    expect(digits()).toEqual([]);
    expect(getComputedStyle(roll()).display).toBe('none');
  });

  it('rolls the digits that change over the number, the others stand still', async () => {
    await step('36,5', '37,0', 1);

    expect(roll().classList).toContain('rolling');
    expect(moving().sort()).toEqual(['0', '5', '6', '7']);
    const number = (fixture.nativeElement as HTMLElement)
      .querySelector('.number')
      .getBoundingClientRect();
    expect(digits()[0].getBoundingClientRect().left).toBeCloseTo(
      number.left,
      0,
    );
    expect(digits().at(-1).getBoundingClientRect().right).toBeCloseTo(
      number.right,
      0,
    );
    const digit = digits()[0].getBoundingClientRect();
    expect([digit.top, digit.bottom]).toEqual([number.top, number.bottom]);
  });

  it('lets a digit that stays stand still, whatever comes or goes behind it', async () => {
    const place = (part: Element) => part.getBoundingClientRect();
    const number = () =>
      place((fixture.nativeElement as HTMLElement).querySelector('.number'));
    await step('14,5', '15', 1);
    const [one, five, gone] = digits();
    expect(moving().filter(Boolean).sort()).toEqual([',5', '4', '5'].sort());
    expect(place(one).left).toBeCloseTo(number().left, 0);
    expect(place(five).right).toBeCloseTo(number().right, 0);
    // It leaves behind the number, where it has stood.
    expect(place(gone.firstElementChild).left).toBeCloseTo(number().right, 0);

    await step('100', '99', -1);
    expect(place(digits()[1]).left).toBeCloseTo(number().left, 0);
    expect(place(digits()[0].firstElementChild).right).toBeCloseTo(
      number().left,
      0,
    );
  });

  it('goes up with + and down with −', async () => {
    const start = () => {
      const [animation] = roll()
        .getAnimations({ subtree: true })
        .filter(({ effect }) =>
          (effect as KeyframeEffect).target.classList.contains('now'),
        );
      animation.pause();
      animation.currentTime = 0;
      return new DOMMatrix(
        getComputedStyle((animation.effect as KeyframeEffect).target).transform,
      ).m42;
    };
    await step('36', '37', 1);
    expect(start()).toBeCloseTo(0.72 * 40, 0);
    await step('37', '36', -1);
    expect(start()).toBeCloseTo(-0.72 * 40, 0);
  });

  it('is gone once the digits have arrived', async () => {
    await step('36,0', '36,5', 1);
    await advance(400);
    fixture.detectChanges();

    expect(roll().classList).not.toContain('rolling');
    expect(digits()).toEqual([]);
  });

  it('begins anew with a step in the middle of another, for the digits that change', async () => {
    await step('36,0', '36,5', 1);
    await advance(110);
    const before = digits();
    await step('36,5', '37,0', 1);
    await advance(110);

    expect(digits()[0]).toBe(before[0]);
    expect(digits()[3]).not.toBe(before[3]);
    expect(digits()[3].textContent).toBe('50');
    expect(roll().classList).toContain('rolling');
    await advance(400);
    fixture.detectChanges();
    expect(roll().classList).not.toContain('rolling');
  });

  it('shows the new number at once where less motion is asked for', async () => {
    await step('36,0', '36,5', 1);
    for (const animation of roll().getAnimations({ subtree: true })) {
      animation.cancel();
    }
    const [was, now] = digits().at(-1).children;

    expect(getComputedStyle(was).opacity).toBe('0');
    expect(getComputedStyle(now).opacity).toBe('1');
    expect(getComputedStyle(now).transform).toBe('none');
  });

  it('is only seen', () => {
    expect(roll().getAttribute('aria-hidden')).toBe('true');
    expect(getComputedStyle(roll()).pointerEvents).toBe('none');
  });
});
