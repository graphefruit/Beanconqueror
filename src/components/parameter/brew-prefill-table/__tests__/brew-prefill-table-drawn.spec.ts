import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { SettingsCommands } from '../../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { provideSettingsEditor } from '../../custom-parameter-editor';
import { BrewPrefillTableComponent } from '../brew-prefill-table.component';

@Component({
  imports: [BrewPrefillTableComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
  ],
  template: `<div class="page" lang="de" [style.width.px]="width()">
    <app-brew-prefill-table name="V60" [data]="preparation" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  protected readonly preparation = ownMethod();
}

function ownMethod(): Preparation {
  const preparation = new Preparation();
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  preparation.use_custom_parameters = true;
  // With a column for a new brew, too.
  preparation.manage_parameters.set_last_coffee_brew = true;
  return preparation;
}

describe('the table of what a brew takes over, as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() =>
    part.open(HostComponent, [
      provideSettingsEditor(),
      { provide: PreparationCommands, useValue: {} },
      { provide: SettingsCommands, useValue: {} },
      {
        provide: SettingsStore,
        useValue: { settings: signal(new Settings()) },
      },
      { provide: UIAlert, useValue: {} },
      { provide: UIAnalytics, useValue: {} },
    ]),
  );
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  /** The widest word of what is shown of each head, and the room it has. */
  const heads = () =>
    part.all('thead th').map((head) => {
      const shown = [...head.children].find(
        (words) => words.getBoundingClientRect().width > 1,
      );
      const { paddingInlineStart, paddingInlineEnd } = getComputedStyle(head);
      const room =
        head.getBoundingClientRect().width -
        parseFloat(paddingInlineStart) -
        parseFloat(paddingInlineEnd);
      const word = document.createElement('span');
      word.style.cssText = 'position: absolute; white-space: nowrap';
      head.append(word);
      const widths = shown.textContent.split(/\s+/).map((text) => {
        word.textContent = text;
        return word.getBoundingClientRect().width;
      });
      word.remove();
      return Math.max(...widths) <= room + 0.1;
    });

  for (const width of [375, 390, 430, 600]) {
    it(`parts no word of its heads at any text size, ${width} wide`, async () => {
      for (const textSize of [100, 115, 125, 130, 150, 180]) {
        await part.resize(width, textSize);
        refreshTextScale(document);
        await part.drawn();
        expect(heads().length).toBe(2);
        expect(heads()).withContext(`${textSize} %`).toEqual([true, true]);
      }
    });
  }

  it('leaves the names of the fields room for their words, and its last head a distance to the edge', async () => {
    for (const [width, textSize] of [
      [343, 125],
      [358, 125],
      [358, 130],
      [398, 125],
    ]) {
      await part.resize(width, textSize);
      refreshTextScale(document);
      await part.drawn();
      const name = part
        .all('tbody th')
        .find((head) => head.textContent.trim() === 'Bohnensorte');
      const words = document.createRange();
      words.selectNodeContents(name);
      const at = `${width} wide at ${textSize} %`;
      expect(
        new Set([...words.getClientRects()].map(({ top }) => Math.round(top)))
          .size,
      )
        .withContext(at)
        .toBe(1);
      words.selectNodeContents(
        [...part.all('thead th').at(-1).children].find(
          (shown) => shown.getBoundingClientRect().width > 1,
        ),
      );
      expect(
        part.find('.table').getBoundingClientRect().right -
          words.getBoundingClientRect().right,
      )
        .withContext(at)
        .toBeGreaterThan(8);
    }
  });
});
