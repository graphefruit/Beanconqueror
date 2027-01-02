import { signal } from '@angular/core';

import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { AppClock } from '../../../../stores/core/app-clock';
import { SheetOnPhone } from '../../../../test-utils/sheet-on-phone';
import { tap } from '../../../../test-utils/tap';
import { chooseRoast } from '../roast-filter-sheet.component';

const WHOLE = { lower: 0, upper: 5, from: '', to: '' };
const NOW = Date.UTC(2026, 11, 24, 12);

describe('RoastFilterSheetComponent as it is drawn', () => {
  const sheet = new SheetOnPhone();

  beforeEach(() =>
    sheet.start([
      { provide: VALUE_PICKER_PORT, useValue: {} },
      { provide: AppClock, useValue: { now: signal(NOW), take: () => NOW } },
    ]),
  );
  afterEach(() => sheet.close());

  for (const [width, textSize] of [
    [320, 100],
    [320, 130],
    [320, 200],
    [390, 100],
    [390, 160],
    [390, 200],
  ]) {
    it(`stays where it is as days are chosen, at ${width} and ${textSize} %`, async () => {
      await sheet.open({ width, height: 844, textSize }, (modals) =>
        chooseRoast(modals, false, {
          roast: WHOLE,
          whole: WHOLE,
          format: 'DD.MM.YYYY',
        }),
      );
      const places = () => [
        sheet.box('.degree').top,
        sheet.box('app-sheet-keys').top,
      ];
      const before = places();

      for (const _ of ['from', 'to']) {
        tap(sheet.find('app-roast-filter-sheet'), 'Heute');
        await sheet.settled();
        expect(places()).toEqual(before);
      }
    });
  }
});
