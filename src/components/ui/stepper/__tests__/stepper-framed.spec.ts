import { Component, signal, ViewEncapsulation } from '@angular/core';

import { DrawnPart } from '../../../../test-utils/drawn-part';
import {
  advance,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { StepperComponent } from '../stepper.component';

/** Points for a brew, between two keys in one frame. */
@Component({
  imports: [StepperComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [dir]="dir()" [style.width.px]="width()">
    <app-stepper
      framed
      clears
      label="Bewertung"
      unit="von 100"
      [min]="1"
      [max]="100"
      [value]="points() ?? 0"
      [unset]="points() === null"
      [start]="50"
      (valueChange)="points.set($event)"
      (announce)="heard.push($event)"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly points = signal<number | null>(87);
  public readonly heard: string[] = [];
}

describe('StepperComponent in a frame', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
  });
  afterEach(() => page.close());

  const keys = () => page.all<HTMLButtonElement>('button');
  const field = () => page.find<HTMLInputElement>('input');

  async function press(key: HTMLButtonElement): Promise<void> {
    key.click();
    await page.drawn();
  }

  it('has its keys and the number between them in one frame, each touched on 44', () => {
    const frame = getComputedStyle(page.find('app-stepper'));
    expect(frame.borderTopWidth).toBe('1px');
    expect(parseFloat(frame.borderTopLeftRadius)).toBeGreaterThanOrEqual(22);

    const [less, more] = keys().map((key) => key.getBoundingClientRect());
    for (const { width, height } of [less, more]) {
      expect([width, height]).toEqual([44, 44]);
    }
    expect(
      page.all('ion-icon').map((icon) => icon.getAttribute('name')),
    ).toEqual(['remove-outline', 'add-outline']);
    const number = field().getBoundingClientRect();
    expect(number.left).toBeGreaterThan(less.right);
    expect(page.find('.unit').getBoundingClientRect().right).toBeLessThan(
      more.left,
    );
    expect(getComputedStyle(field()).fontFamily).toContain('BQ Digits');
    // Its label stands somewhere else.
    expect(page.all('.name, .source')).toEqual([]);
  });

  it('keeps its keys in place whatever its number is, also as long as there is none', async () => {
    const places = () => keys().map((key) => page.place(key));
    const before = places();
    for (const points of [null, 1, 99, 100]) {
      page.host.points.set(points);
      await page.drawn();
      expect(places()).withContext(`${points}`).toEqual(before);
    }
    // The number ends where its unit begins.
    const range = document.createRange();
    range.selectNodeContents(page.find('.unit'));
    expect(
      range.getBoundingClientRect().left -
        field().getBoundingClientRect().right,
    ).toBeLessThan(5);
    expect(getComputedStyle(field()).textAlign).toBe('end');
  });

  it('is not set again with − on its smallest value, and then − has nothing more to do', async () => {
    page.host.points.set(1);
    await page.drawn();
    const [less, more] = keys();
    expect(less.ariaDisabled).toBe('false');

    await press(less);

    expect(page.host.points()).toBeNull();
    expect(field().value).toBe('');
    expect(field().placeholder).toBe('–');
    expect(less.ariaDisabled).toBe('true');

    await press(less);
    expect(page.host.points()).toBeNull();
    await press(more);
    expect(page.host.points()).toBe(50);
  });

  it('goes down to that while − is held, and no further', async () => {
    page.host.points.set(3);
    await page.drawn();
    installFakeClock();
    keys()[0].dispatchEvent(
      new PointerEvent('pointerdown', { isPrimary: true, button: 0 }),
    );
    await advance(3000);

    expect(page.host.points()).toBeNull();
    // 2, 1 and none.
    expect(page.host.heard.length).toBe(3);

    keys()[0].dispatchEvent(new PointerEvent('pointerup'));
    await advance(400);
    uninstallFakeClock();
  });

  it('begins with − at the other side from right to left', async () => {
    page.host.dir.set('rtl');
    await page.drawn();

    const [less, more] = keys().map((key) => key.getBoundingClientRect());
    expect(less.left).toBeGreaterThan(more.right);
  });

  it('fits a card of a narrow phone with large text', async () => {
    await page.resize(272, 200);

    const { from, to } = page.place('app-stepper');
    expect(from).toBeGreaterThanOrEqual(0);
    expect(to).toBeLessThanOrEqual(272);
    expect(field().scrollWidth).toBeLessThanOrEqual(field().clientWidth + 1);
  });
});
