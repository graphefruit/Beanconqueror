import { Component, signal, ViewEncapsulation } from '@angular/core';

import { ModalController } from '@ionic/angular';

import { IMill } from '../../../../interfaces/mill/iMill';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIImage } from '../../../../services/uiImage';
import { UILog } from '../../../../services/uiLog';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { MillFormComponent } from '../mill-form.component';

const NAMES = [
  'Original',
  'SSP Multi-Purpose',
  'SSP High Uniformity',
  'Gorilla Gear Titanium für Espresso',
  'ITALMILL',
  'Red Clix',
  'Blind Burrs',
];

const MILL = {
  name: 'DF64V',
  note: '',
  finished: false,
  attachments: [],
  has_adjustable_speed: false,
  has_timer: false,
  grind_scale: { kind: 'number', step: 0.25, min: 0, max: 90 },
  config: { uuid: 'df', unix_timestamp: 1 },
  burrs: NAMES.map((name, index) => ({
    name,
    archived: false,
    config: { uuid: index === 0 ? 'df' : `burr-${index}`, unix_timestamp: 1 },
  })),
} as unknown as IMill;

@Component({
  imports: [MillFormComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  styles: 'app-mill-form, ion-content { display: block; }',
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-mill-form [mill]="mill" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  protected readonly mill = MILL;
}

describe('The form of a grinder, as it is drawn', () => {
  let page: DrawnPart<HostComponent>;

  beforeEach(async () => {
    page = new DrawnPart();
    await page.open(HostComponent, [
      { provide: ModalController, useValue: {} },
      { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
      { provide: MillCommands, useValue: {} },
      {
        provide: UIImage,
        useValue: { deleteAddedPhotos: () => Promise.resolve() },
      },
      { provide: UIToast, useValue: {} },
      { provide: UILog, useValue: {} },
      { provide: UIAlert, useValue: {} },
      { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
    ]);
  });
  afterEach(() => page.close());

  const height = (selector: string) => {
    const { top, bottom } = page.place(selector);
    return Math.round(bottom - top);
  };

  for (const width of [320, 390]) {
    it(`breaks no line at ${width} where the speed is switched on`, async () => {
      await page.resize(width);
      const before = [height('#mill-form-speed'), height('#mill-form-timer')];
      const toggle = page.find<HTMLIonToggleElement>('#mill-form-speed');
      toggle.checked = true;
      toggle.dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
      await page.drawn();

      expect([height('#mill-form-speed'), height('#mill-form-timer')]).toEqual(
        before,
      );
      expect(page.all('.bq-stepper-row').length).toBe(2);
      for (const label of page.all('.bq-stepper-label')) {
        const { top, bottom } = page.place(label);
        expect(bottom - top).toBeLessThan(30);
      }
    });

    it(`keeps every control inside its card at ${width}`, async () => {
      for (const size of [100, 200]) {
        await page.resize(width, size);
        const card = page.place('.bq-form-section');
        for (const part of page.all(
          'app-segment, app-segment button, app-stepper, .preview, .preview *, .burr *',
        )) {
          const { from, to } = page.place(part);
          if (to > from && !part.closest('.visually-hidden')) {
            expect(from).toBeGreaterThanOrEqual(card.from);
            expect(to).toBeLessThanOrEqual(card.to);
          }
        }
      }
    });
  }

  it('sets the ends of the scale side by side on a phone, and below each other where it is narrow', async () => {
    await page.resize(390);
    const places = () =>
      page.all('.parts .part').map((part) => page.place(part));
    const [finest, coarsest] = places();
    expect(finest.top).toBe(coarsest.top);
    expect(coarsest.from - finest.to).toBe(12);

    await page.resize(320);
    const [above, below] = places();
    expect(below.top).toBeGreaterThan(above.bottom);
  });

  it('lists seven burrs, each by its whole name', () => {
    expect(
      page.all('.burr .name').map((name) => name.textContent?.trim()),
    ).toEqual(NAMES);
    for (const name of page.all('.burr .name')) {
      expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
    }
  });
});
