import {
  Component,
  CUSTOM_ELEMENTS_SCHEMA,
  signal,
  ViewEncapsulation,
} from '@angular/core';

import { ThumbnailService } from '../../../../services/thumbnail/thumbnail.service';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import type { ChangedOf } from '../../../../stores/brews/changed-value-rules';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { ChangeSheetComponent } from '../change-sheet.component';
import type { ChangedRow, ChangeView, KeptRow } from '../change-view';

const figure = (number: string, unit = '') => [{ number, unit }];

function row(
  of: ChangedOf,
  name: string,
  before: ChangedRow['before'],
  now: ChangedRow['now'],
  isInWords = false,
): ChangedRow {
  return { of, name, before, now, isInWords, said: `${name} in words` };
}

const DOSE: KeptRow = {
  of: 'grind_weight',
  name: 'Dosis',
  text: ['Dosis ', ...figure('18', 'g'), ' bleibt'],
  by: 'von dir',
  isForAnother: false,
  take: {
    text: [...figure('15', 'g'), ' übernehmen'],
    taken: 'Dosis 15 g übernommen',
  },
};

const WATER = row(
  'water',
  'Wasser',
  'Leitungswasser gefiltert mit Peak Water, Stufe 4',
  'Donaudampfschifffahrtsgesellschaftskapitänswasser',
  true,
);

/** From an espresso to a V60, whose last brew had another grinder. */
const FILTER: ChangeView = {
  title: 'Zubereitung gewechselt',
  besides: [],
  tiles: [
    { picture: { icon: 'cafe-outline' }, name: 'V60', instead: 'statt YOU' },
    {
      picture: { icon: 'cafe-outline' },
      name: 'Comandante C40 · Red Clix',
      instead: 'statt Niche Zero',
    },
  ],
  from: ['Ausgefüllt wie heute, ', ...figure('09:15')],
  grind: row('grind_size', 'Mahlgrad', figure('14,5'), figure('24', 'Klicks')),
  rows: [
    row('brew_quantity', 'Wassermenge', '–', figure('250', 'g')),
    row('brew_temperature', 'Brühtemperatur', figure('93'), figure('94', '°C')),
    row('stop', 'Stopp bei Gewicht', figure('36', 'g'), 'entfällt'),
  ],
  kept: [DOSE],
};

@Component({
  imports: [ChangeSheetComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
    '../../../../test-utils/drawn-part.scss',
  ],
  // Ionic lays its own element out over the whole window once another spec has loaded it.
  template: `<div class="page" [style.width.px]="width()" [dir]="dir()">
    <ion-modal style="display: contents">
      <app-change-sheet [change]="change" [take]="take" [asks]="asks()" />
    </ion-modal>
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly dir = signal<'ltr' | 'rtl'>('ltr');
  public readonly change = signal<ChangeView | undefined>(FILTER);
  public readonly asks = signal(false);
  public readonly taken: ChangedOf[] = [];
  public readonly take = (of: ChangedOf) => {
    this.taken.push(of);
    this.change.update((view) => ({ ...view, kept: [] }));
  };
}

describe('ChangeSheetComponent', () => {
  let page: DrawnPart<HostComponent>;
  let closed: (string | undefined)[];

  beforeEach(async () => {
    closed = [];
    page = new DrawnPart();
    const noPicture = () => Promise.resolve(undefined);
    await page.open(HostComponent, [
      { provide: ThumbnailService, useValue: { getThumbnailSrc: noPicture } },
      { provide: UIFileHelper, useValue: { getInternalFileSrc: noPicture } },
    ]);
    Object.assign(page.find('ion-modal'), {
      dismiss: (_data: unknown, role?: string) => {
        closed.push(role);
        return Promise.resolve(true);
      },
    });
  });
  afterEach(() => page.close());

  const texts = (selector: string) =>
    page
      .all(selector)
      .map(({ innerText }) => innerText.replace(/\s+/g, ' ').trim());
  const keys = () => page.all<HTMLButtonElement>('app-sheet-keys button');
  const starts = (selector: string) =>
    new Set(page.all(selector).map((part) => page.place(part).from));

  it('has a picture with each name, both as wide as the other', () => {
    const [v60, comandante] = page.all('.tile').map((tile) => page.place(tile));

    expect(texts('.chosen')).toEqual(['V60', 'Comandante C40 , Red Clix']);
    expect(texts('.instead')).toEqual(['statt YOU', 'statt Niche Zero']);
    expect([v60.from, comandante.to]).toEqual([16, 374]);
    expect(comandante.from - v60.to).toBe(6);
    expect(v60.top).toBe(comandante.top);
    const { from, to, top, bottom } = page.place('.tile app-thumb');
    expect(to - from).toBe(56);
    expect([top, bottom]).toEqual([v60.top, v60.bottom]);
  });

  it('leads with the grind size and sets the others in columns below', () => {
    expect(texts('.grind .values')).toEqual(['14,5 → 24 Klicks']);
    const seen = page
      .all('.rows li > [aria-hidden]')
      .map(({ innerText }) => innerText.trim());
    expect(seen.join(' ')).toBe(
      'Wassermenge – → 250 g Brühtemperatur 93 → 94 °C Stopp bei Gewicht 36 g → entfällt',
    );
    const size = (selector: string) =>
      parseFloat(getComputedStyle(page.find(selector)).fontSize);
    expect(size('.grind .now .bq-figure')).toBe(48);
    expect(size('.grind .before .bq-figure')).toBe(32);
    expect(starts('.rows .to').size).toBe(1);
    expect(starts('.rows .now').size).toBe(1);
    expect(page.all('.rows li').map((li) => li.offsetHeight)).toEqual([
      44, 44, 44,
    ]);
  });

  it('says each of them in one sentence, and not once more in pieces', () => {
    for (const part of page.all('.grind, .rows li')) {
      const [said, ...drawn] = part.children;
      expect(said.classList).toContain('visually-hidden');
      expect(said.textContent).toContain('in words');
      expect(drawn.every((one) => one.ariaHidden === 'true')).toBeTrue();
    }
  });

  it('takes the other value over and leads on to its own keys', async () => {
    const take = page.find<HTMLButtonElement>('.kept button');
    expect(accessibleName(take)).toBe('Dosis: 15 g übernehmen');
    expect(take.offsetHeight).toBe(44);

    take.click();
    await page.drawn();

    expect(page.host.taken).toEqual(['grind_weight']);
    expect(page.all('.kept')).toEqual([]);
    expect(document.activeElement).toBe(keys()[1]);
    expect(closed).toEqual([]);
  });

  it('says whose grind size it is where that is for another grinder', async () => {
    expect(page.all('.kept ion-icon')).toEqual([]);

    const own: KeptRow = {
      ...DOSE,
      by: 'von dir · für Niche',
      isForAnother: true,
    };
    page.host.change.set({ ...FILTER, kept: [own] });
    await page.drawn();

    const by = page.find('.kept .by');
    expect(by.innerText.trim()).toBe('von dir · für Niche');
    expect(getComputedStyle(by).color).toBe('rgb(138, 75, 0)');
    expect(page.find('.kept ion-icon').ariaHidden).toBe('true');
  });

  it('is closed by both keys and by ✕, and only the first takes the choice back', () => {
    expect(texts('app-sheet-keys button')).toEqual(['Rückgängig', 'Schließen']);

    keys()[0].click();
    keys()[1].click();
    page.find('app-sheet-head .close').click();

    expect(closed).toEqual(
      ['undo', undefined, undefined].map((role) => role ?? 'cancel'),
    );
  });

  it('asks before anything is changed, and only its main key says yes', async () => {
    page.host.asks.set(true);
    page.host.change.update((view) => ({
      ...view,
      besides: ['Die Sanremo YOU wird getrennt.'],
    }));
    await page.drawn();
    expect(texts('.from')[0]).toBe('Die Sanremo YOU wird getrennt.');

    const [cancel, apply] = keys();
    expect(apply.classList).toContain('main');
    cancel.click();
    page.find('app-sheet-head button').click();
    apply.click();
    expect(closed).toEqual(['cancel', 'cancel', 'apply']);
  });

  it('closes by itself once nothing is left to tell of, and leaves as it was', async () => {
    page.host.change.set(undefined);
    await page.drawn();

    expect(closed).toEqual(['cancel']);
    expect(page.find('h1').textContent).toContain('Zubereitung gewechselt');
    expect(page.all('.rows li').length).toBe(3);
  });

  it('is in reach of the keyboard where there is more of it than room, also at its end', async () => {
    const reached = () => {
      const content = page.find('.content');
      return [content.tabIndex, content.role, content.ariaLabel];
    };
    const frames = async (isOver: () => boolean) => {
      for (let i = 0; i < 60 && !isOver(); i++) {
        await new Promise((next) => requestAnimationFrame(next));
        await page.drawn();
      }
    };
    const isReached = () => page.find('.content').tabIndex === 0;
    const hasMore = () =>
      page.find('app-sheet-keys').classList.contains('more');
    const IN_REACH = [0, 'region', 'Zubereitung gewechselt'];
    const room = page.find<HTMLIonContentElement>('ion-content');
    room.style.height = '2000px';
    await frames(() => !isReached());
    expect(reached()).toEqual([-1, null, null]);

    room.style.height = '100px';
    await frames(() => isReached() && hasMore());
    expect(reached()).toEqual(IN_REACH);

    await room.scrollToBottom(0);
    await frames(() => !hasMore());
    expect(hasMore()).toBeFalse();
    expect(reached()).toEqual(IN_REACH);
  });

  it('has no place for what there is not', async () => {
    const { title, tiles } = FILTER;
    page.host.change.set({
      title,
      besides: [],
      tiles: tiles.slice(0, 1),
      from: [],
      rows: [],
      kept: [],
    });
    await page.drawn();

    expect(page.all('.from, .grind, .rows, .kept')).toEqual([]);
  });

  it('points from the old to the new value also from right to left', async () => {
    const turned = () => getComputedStyle(page.find('.rows .to')).transform;
    expect(turned()).toBe('none');

    page.host.dir.set('rtl');
    await page.drawn();

    expect(turned()).toBe('matrix(-1, 0, 0, 1, 0, 0)');
    const [before, now] = ['.rows .before', '.rows .now'].map((part) =>
      page.place(part),
    );
    expect(before.to).toBeLessThanOrEqual(now.from);
  });

  for (const [width, textSize] of [
    [320, 100],
    [390, 130],
    [320, 200],
    [390, 200],
  ]) {
    it(`cuts nothing off at ${width} with ${textSize} % text`, async () => {
      await page.resize(width, textSize);

      const parts = page.all(
        '.content *:not(.visually-hidden, ion-icon, .bq-dot *)',
      );
      const outside = parts.filter((part) => {
        const { from, to } = page.place(part);
        return to > from && (from < 0 || to > width);
      });
      expect(outside.map(({ className }) => className)).toEqual([]);
      const overlaps = page.all('.rows li').filter((li) => {
        const [name, before] = ['.name', '.before'].map((part) =>
          page.place(li.querySelector(part)),
        );
        return name.top < before.bottom && before.top < name.bottom
          ? name.to > before.from
          : false;
      });
      expect(overlaps).toEqual([]);
    });
  }

  for (const width of [320, 390]) {
    it(`gives words the whole width at ${width}, and leaves the numbers theirs`, async () => {
      const columns = () =>
        page
          .all('.rows li:first-child > *')
          .map((part) => Math.round(page.place(part).from));
      await page.resize(width, 100);
      const alone = columns();

      page.host.change.set({ ...FILTER, rows: [...FILTER.rows, WATER] });
      await page.drawn();

      expect(columns()).toEqual(alone);
      const line = parseFloat(
        getComputedStyle(page.find('.rows li')).lineHeight,
      );
      const [name, now] = ['.name', '.now'].map((part) =>
        page.place(page.find(`.rows li:last-child ${part}`)),
      );
      expect(name.bottom - name.top).toBeLessThan(line * 1.5);
      expect(now.top).toBeGreaterThan(name.bottom);
      expect(now.to).toBeLessThanOrEqual(page.place('.rows').to);
    });
  }

  it('gives the names all of the room at very large text', async () => {
    await page.resize(390, 200);

    expect(page.place('.tile app-thumb').to).toBe(
      page.place('.tile app-thumb').from,
    );
    const [v60, comandante] = page.all('.tile').map((tile) => page.place(tile));
    expect(comandante.top).toBeGreaterThanOrEqual(v60.bottom);
    const li = page.find('.rows li');
    expect(page.place(li.querySelector('.before')).top).toBeGreaterThanOrEqual(
      page.place(li.querySelector('.name')).bottom,
    );
  });
});
