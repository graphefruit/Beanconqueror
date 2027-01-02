import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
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
import { MillModelSheetComponent } from '../mill-model-sheet.component';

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
    @for (mill of [mill()]; track mill) {
      <app-mill-form [mill]="mill" />
    }
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly mill = signal<IMill | undefined>(MILL);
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
  afterEach(() => {
    page.close();
    refreshTextScale(document);
  });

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

  it('puts the focus on the scale beside the list once that is shown', async () => {
    const fixture = TestBed.createComponent(MillFormComponent);
    fixture.componentRef.setInput('mill', MILL);
    fixture.componentRef.setInput('focus', 'scale');
    const form = fixture.nativeElement as HTMLElement;
    // As Ionic does with what it has not drawn yet.
    form.style.visibility = 'hidden';
    fixture.detectChanges();
    const frames = async (count: number) => {
      for (let frame = 0; frame < count; frame++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    };
    await frames(3);
    form.style.visibility = '';
    await frames(10);
    expect(document.activeElement?.closest('app-mill-scale')).not.toBeNull();
  });

  it('breaks the name of the bean feed rather than set it under its switch', async () => {
    await page.resize(320, 200);
    refreshTextScale(document);
    await page.drawn();
    const toggle = page.find<HTMLIonToggleElement>('#mill-form-feed');
    const words = document.createRange();
    words.selectNodeContents(toggle);
    const track = toggle.shadowRoot.querySelector('.native-wrapper');
    expect(words.getBoundingClientRect().right).toBeLessThanOrEqual(
      track.getBoundingClientRect().left,
    );
  });

  it('sets the ends of the scale side by side on a phone, and below each other where it is narrow', async () => {
    await page.resize(390);
    const places = () =>
      page.all('.parts .part').map((part) => page.place(part));
    const [finest, coarsest] = places();
    expect(finest.top).toBe(coarsest.top);
    expect(coarsest.from - finest.to).toBe(12);

    // The width of many iPhones.
    await page.resize(375);
    const [left, right] = places();
    expect(left.top).toBe(right.top);

    await page.resize(320);
    const [above, below] = places();
    expect(below.top).toBeGreaterThan(above.bottom);
  });

  const MICRONS = { kind: 'micron', step: 1, min: 0, max: 2000 } as const;

  /** Draws the form of another grinder. */
  const open = async (mill?: Partial<IMill>) => {
    page.host.mill.set(mill && { ...MILL, ...mill });
    await page.drawn();
  };

  /** Shows the text at `size` percent, and the form goes by it as in the app. */
  const enlarge = async (size: number) => {
    await page.resize(390, size);
    refreshTextScale(document);
    await page.drawn();
  };

  it('shows the longest number of a scale whole at every size of the text', async () => {
    for (const [grind_scale, shown] of [
      [MICRONS, '2000'],
      [{ kind: 'number', step: 0.25, min: 0, max: 1999.75 }, '1999,75'],
    ] as const) {
      await open({ grind_scale });
      for (const width of [320, 375, 390]) {
        for (const size of [100, 130, 150, 200]) {
          await page.resize(width, size);
          const field = page.all<HTMLInputElement>('.parts input')[1];
          const pen = document.createElement('canvas').getContext('2d');
          pen.font = getComputedStyle(field).font;
          expect(field.value).toBe(shown);
          expect(field.clientWidth)
            .withContext(`${shown}, ${width} at ${size} %`)
            .toBeGreaterThanOrEqual(pen.measureText(field.value).width);
        }
      }
    }
    await page.resize(390, 200);
    const [finest, coarsest] = page
      .all('.parts .part')
      .map((part) => page.place(part));
    expect(coarsest.top).toBeGreaterThan(finest.bottom);
  });

  it('keeps the number of the preview farther from the keys than these from each other', async () => {
    for (const grind_scale of [
      MICRONS,
      { kind: 'number', step: 1, min: 0, max: 90 } as const,
    ]) {
      await open({ grind_scale });
      for (const width of [320, 390]) {
        await page.resize(width);
        const [minus, plus] = page
          .all('.preview .ring')
          .map((ring) => page.place(ring));
        const value = page.place('.preview .value');
        expect(minus.from - value.to).toBeGreaterThanOrEqual(14);
        expect(minus.top).toBeLessThan(value.bottom);
        expect(plus.top).toBe(minus.top);
      }
    }
  });

  it('names the preview in two lines on a phone', async () => {
    const turns = { kind: 'turns', turns: 3, numbers: 10, ticks: 10 } as const;
    for (const [grind_scale, longest] of [
      [MILL.grind_scale, '89,75'],
      [MICRONS, '2000'],
      [turns, '2.9.9'],
    ] as const) {
      await open({ grind_scale });
      await page.resize(390);
      const label = page.find('.preview .label');
      const { top, bottom } = page.place(label);
      const line = parseFloat(getComputedStyle(label).lineHeight);
      expect(Math.round((bottom - top) / line))
        .withContext(grind_scale.kind)
        .toBe(2);

      // The room it keeps is that of its longest number, so a step moves nothing.
      const value = page.find('.preview .value');
      const room = value.clientWidth;
      value.style.minWidth = '0';
      const digits = value.querySelector('span');
      digits.textContent = longest;
      expect(value.clientWidth).toBeLessThanOrEqual(room);
    }
  });

  it('keeps the fields in place at large text while the name is typed', async () => {
    const top = () =>
      page.place('.bq-form-section').top - page.place('app-detail-head').top;
    const type = async (name: string) => {
      const field = page.find<HTMLTextAreaElement>('#mill-form-name textarea');
      field.focus({ preventScroll: true });
      field.value = name;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await page.drawn();
    };
    for (const size of [130, 200]) {
      await enlarge(size);
      await open();
      const unnamed = top();
      await type('B');
      expect(page.find('app-detail-head').textContent).toContain('B');
      expect(top()).withContext(`new at ${size} %`).toBe(unnamed);

      await open({ name: 'Turin DF64V', model: 'df64v' });
      const asModel = top();
      await type('Turin DF64V B');
      expect(page.find('app-detail-head .lines').textContent).toContain(
        'Turin DF64V',
      );
      expect(top()).withContext(`with a model at ${size} %`).toBe(asModel);
    }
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

@Component({
  imports: [MillModelSheetComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  styles: 'app-mill-model-sheet, ion-content { display: block; }',
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-mill-model-sheet />
  </div>`,
})
class ModelSheetHostComponent {
  public readonly width = signal(390);
}

describe('The choice of a model, as it is drawn', () => {
  it('draws a line across the sheet above each maker', async () => {
    const page = new DrawnPart<ModelSheetHostComponent>();
    await page.open(ModelSheetHostComponent);
    const makers = page.all('h2.bq-section-title');

    expect(makers.length).toBeGreaterThan(1);
    for (const maker of makers) {
      const { borderTopWidth, borderTopStyle } = getComputedStyle(maker);
      expect([borderTopWidth, borderTopStyle]).toEqual(['1px', 'solid']);
      const { from, to } = page.place(maker);
      expect([from, to]).toEqual([6, 384]);
    }
    page.close();
  });
});
