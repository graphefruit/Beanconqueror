import { SheetOnPhone } from '../../../../test-utils/sheet-on-phone';
import {
  FilterSheetComponent,
  FilterSheetModel,
} from '../filter-sheet.component';

const MODEL: FilterSheetModel = {
  sorts: ['Name', 'Röster', 'Röstdatum', 'Bewertung', 'Alter', 'Benutzt'].map(
    (label) => ({ value: label, label }),
  ),
  orders: () => ['Aufsteigend', 'Absteigend'],
  only: [{ value: 'favourite', label: 'Nur Favoriten', count: 2 }],
  groups: [
    { title: 'Röstkategorie', options: [{ value: 'OMNI', label: 'Omni' }] },
  ],
  range: {
    title: 'Bewertung',
    min: 0,
    max: 5,
    step: 1,
    text: ({ lower, upper }) => `${lower}–${upper}`,
  },
  result: () => '12 Bohnen',
};

/** `--bq-track` and `--bq-brass` of the light mode. */
const SAND = 'rgb(230, 216, 199)';
const BRASS = 'rgb(130, 86, 52)';

describe('the slider of FilterSheetComponent as it is drawn', () => {
  const sheet = new SheetOnPhone();
  const slider = () => sheet.find('ion-range');
  const part = (selector: string) =>
    slider().shadowRoot.querySelector(selector);

  const open = (width: number, textSize: number) =>
    sheet.open({ width, textSize }, (modals) =>
      FilterSheetComponent.open(modals, false, MODEL, {
        sort: 'Name',
        reversed: false,
        only: [],
        picked: [],
      }),
    );

  beforeEach(() => sheet.start());
  afterEach(() => sheet.close());

  it('has a bar of 8 in brass on sand and knobs of 26 that are reached on 44', async () => {
    await open(390, 100);
    const bar = getComputedStyle(part('.range-bar'));
    const active = getComputedStyle(part('.range-bar-active'));

    expect([bar.height, bar.backgroundColor]).toEqual(['8px', SAND]);
    expect(bar.borderRadius).not.toBe('0px');
    expect(active.backgroundColor).toBe(BRASS);
    // Its shadow would show beside the lower one of two knobs.
    expect(active.boxShadow).toBe('none');
    expect(sheet.box(part('.range-knob')).width).toBe(26);
    expect(sheet.box(slider()).height).toBe(44);
    expect(sheet.box(part('.range-knob-handle')).height).toBeGreaterThanOrEqual(
      44,
    );
    expect(sheet.box(part('.range-knob')).left).toBeCloseTo(
      sheet.box('.range-head').left,
      0,
    );
  });

  for (const [width, textSize] of [
    [320, 100],
    [320, 200],
    [390, 200],
  ]) {
    it(`stays in sight as the key that sets back comes below it, at ${width} and ${textSize} %`, async () => {
      await open(width, textSize);
      // Right above the foot, as a finger finds it at the end of the sheet.
      const scroller = await sheet
        .find<HTMLIonContentElement>('ion-content')
        .getScrollElement();
      const before = sheet.box('ion-footer').top;
      scroller.scrollTop += sheet.box(slider()).bottom - before;
      expect(sheet.box(slider()).bottom).toBeLessThanOrEqual(before + 1);

      slider().dispatchEvent(
        new CustomEvent('ionChange', {
          detail: { value: { lower: 2, upper: 5 } },
          bubbles: true,
        }),
      );
      await sheet.settled();

      const foot = sheet.box('ion-footer').top;
      expect(foot).toBeLessThan(before);
      expect(sheet.box(slider()).bottom).toBeLessThanOrEqual(foot + 1);
    });
  }
});
