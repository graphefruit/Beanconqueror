import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Announcer } from '../../../../../services/a11y/announcer.service';
import type { FieldView } from '../../../../../stores/brews/field-view';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { buttonsIn, tap } from '../../../../../test-utils/tap';
import { typeText } from '../../../../../test-utils/type-into';
import type { Told } from '../../told';
import { FieldClockComponent } from '../field-clock.component';
import { MILL_TIMER, missing } from './example-fields';

@Component({
  imports: [FieldClockComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
    '../../../../../test-utils/drawn-part.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-field-clock [view]="view()" (told)="hear($event)" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(334);
  public readonly view = signal<FieldView>(missing(MILL_TIMER));
  public readonly told: Told[] = [];
  /** What the brew shows once it has heard of a press. */
  public next: FieldView | undefined;

  public hear(told: Told): void {
    this.told.push(told);
    if (this.next) {
      this.view.set(this.next);
    }
  }
}

const RUNS: FieldView = { ...MILL_TIMER, text: '0:07', state: 'runs' };
const START = 'Timer starten: Mühlen Timer';
const PAUSE = 'Timer anhalten: Mühlen Timer';
const RESUME = 'Timer fortsetzen: Mühlen Timer';
const RESET = 'Timer zurücksetzen: Mühlen Timer';

describe('FieldClockComponent', () => {
  let page: DrawnPart<HostComponent>;
  let said: jasmine.Spy<Announcer['announce']>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent);
    said = spyOn(TestBed.inject(Announcer), 'announce');
  });
  afterEach(() => page.close());

  const keys = () => buttonsIn(page.find('.page')).map(({ name }) => name);
  const signs = () =>
    page.all<HTMLIonIconElement>('ion-icon').map(({ name }) => name);

  async function show(view: FieldView): Promise<void> {
    page.host.view.set(view);
    await page.drawn();
  }

  /** Taps a key, which makes this of the field. */
  async function press(name: string, next: FieldView): Promise<void> {
    page.host.next = next;
    tap(page.find('.page'), name);
    await page.drawn();
  }

  it('can be started while it is empty', async () => {
    expect(keys()).toEqual([START]);
    expect(signs()).toEqual(['beanconqueror-nodo-stopwatch-play']);
    expect(page.find<HTMLInputElement>('input').value).toBe('');

    await press(START, RUNS);

    expect(page.host.told).toEqual([
      { do: 'clock', field: 'mill_timer', press: 'start' },
    ]);
  });

  it('can only be paused while it runs, and is not typed in then', async () => {
    await show(RUNS);
    expect(keys()).toEqual([PAUSE]);
    expect(signs()).toEqual(['beanconqueror-nodo-stopwatch-pause']);
    expect(page.all('input')).toEqual([]);
    expect(page.find('[role="group"]').ariaLabel).toBe('Mühlen Timer: 0:07');

    await press(PAUSE, { ...MILL_TIMER, text: '0:07' });

    expect(page.host.told).toEqual([
      { do: 'clock', field: 'mill_timer', press: 'pause' },
    ]);
  });

  it('goes on from a time of this brew, or back to nothing', async () => {
    await show(MILL_TIMER);
    expect(keys()).toEqual([RESET, RESUME]);

    await press(RESET, missing(MILL_TIMER));

    expect(page.host.told).toEqual([
      { do: 'clock', field: 'mill_timer', press: 'reset' },
    ]);
    expect(keys()).toEqual([START]);
  });

  it('starts from a time that is only taken over', async () => {
    await show({ ...MILL_TIMER, from: 'prefilled' });

    expect(keys()).toEqual([RESET, START]);
  });

  it('leaves its main key where it is, with the focus on it', async () => {
    const main = page.find('button');
    const { from, top } = page.place(main);
    main.focus();

    await press(START, RUNS);
    await press(PAUSE, MILL_TIMER);
    expect(page.all('button').at(-1)).toBe(main);
    expect(page.place(main)).toEqual(jasmine.objectContaining({ from, top }));
    expect(document.activeElement).toBe(main);

    // The key that brought the time back to nothing is gone with it.
    page.find('button').focus();
    await press(RESET, missing(MILL_TIMER));
    expect(document.activeElement).toBe(main);
  });

  it('is 56 high, its keys 44 by 44', async () => {
    await show(MILL_TIMER);

    expect(page.find('app-cell').getBoundingClientRect().height).toBe(56);
    for (const key of page.all('button')) {
      const { width, height } = key.getBoundingClientRect();
      expect([width, height]).toEqual([44, 44]);
    }
  });

  it('says what a key has done, and not each second', async () => {
    const all = () => said.calls.allArgs().map(([message]) => message);
    await press(START, RUNS);
    expect(all()).toEqual(['Mühlen Timer: läuft']);

    await show({ ...RUNS, text: '0:08' });
    await show({ ...RUNS, text: '0:09' });
    expect(all().length).toBe(1);

    await press(PAUSE, { ...MILL_TIMER, text: '0:09' });
    await press(RESET, missing(MILL_TIMER));
    expect(all().slice(1)).toEqual([
      'Mühlen Timer: 0:09',
      'Mühlen Timer: leer',
    ]);
  });

  it('can be typed as any time', async () => {
    await show(MILL_TIMER);

    typeText(page.find<HTMLInputElement>('input'), '130');

    expect(page.host.told).toEqual([
      { do: 'enter', field: 'mill_timer', text: '1:30' },
    ]);
  });
});
