import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { IonContent } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { toPlainData } from '../../../../stores/core/read-only';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BeanPickRowsComponent } from '../bean-pick-rows.component';

function stored(uuid: string, name: string, fields: Partial<IBean> = {}) {
  const bean = Object.assign(new Bean(), { name, ...fields });
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

describe('BeanPickRowsComponent', () => {
  const entries = signal<IBean[]>([]);
  let fixture: ComponentFixture<BeanPickRowsComponent>;
  let toggled: string[];
  /** The content the rows scroll in, as the page of the filter gives it. */
  let scroller: HTMLElement;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await fixture.whenStable();
  }

  /** Each card with whether it is ticked, the head of a state before its first. */
  function shown(): string[] {
    const sheet = fixture.componentInstance;
    const heads = sheet['heads']();
    return sheet['rows']().flatMap((row) => [
      ...(row.head ? [`# ${heads[row.head.state].say}`] : []),
      `${row.title} ${row.chosen}`,
    ]);
  }

  function search(query: string): void {
    fixture.componentRef.setInput('query', query);
  }

  beforeEach(async () => {
    entries.set([
      stored('open', 'Kiambu', {
        roaster: 'The Barn',
        roastingDate: '2025-11-20T10:00:00.000Z',
        weight: 250,
        bean_roasting_type: 'FILTER' as IBean['bean_roasting_type'],
      }),
      stored('frozen', 'Sidamo', {
        roaster: 'Nord',
        frozenDate: '2026-01-10T10:00:00.000Z',
        frozenId: 'K01',
      }),
      stored('done', 'Alto', { finished: true }),
    ]);
    scroller = document.createElement('div');
    scroller.style.cssText = 'height: 2000px; overflow: auto';
    document.body.append(scroller);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: IonContent,
          useValue: { getScrollElement: () => Promise.resolve(scroller) },
        },
        provideTranslateService(),
        { provide: BeanStore, useValue: { entries } },
        {
          provide: BeanUsageStore,
          useValue: {
            usage: signal(
              new Map<string, BeanUsage>([
                ['open', { brews: 4, grams: 72, lastBrewAt: 0 }],
              ]),
            ),
          },
        },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal(toPlainData<ISettings>(new Settings())),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BeanPickRowsComponent);
    scroller.append(fixture.nativeElement as HTMLElement);
    toggled = [];
    fixture.componentRef.setInput('toggle', (uuid: string) =>
      toggled.push(uuid),
    );
    fixture.componentRef.setInput('picked', ['done']);
    await settle();
  });

  afterEach(() => scroller.remove());

  it('offers every bean as a card to tick, under the head of its state', () => {
    expect(shown()).toEqual([
      '# Vorrätig, 1 Bohne',
      'Kiambu false',
      '# Gefroren, 1 Bohne',
      'Sidamo false',
      '# Archiviert, 1 Bohne',
      'Alto true',
    ]);
    expect(element().querySelector('.none').textContent).toBe('');
  });

  it('shows the roaster, the freezing and three columns under their labels, said in that order', () => {
    const [kiambu, sidamo] = fixture.componentInstance['rows']();
    const cells = (row: typeof kiambu) =>
      row.cells.map((cell) => `${cell.label} ${cell.shown}`);
    expect(kiambu.title).toBe('Kiambu');
    expect(kiambu.roaster).toEqual(['The Barn']);
    expect(kiambu.frozen).toBe('');
    expect(cells(kiambu)).toEqual([
      jasmine.stringMatching(/^Röstdatum 20\.\s.+\s2025$/),
      'Verbraucht 72 von 250\u00a0g',
      'Röstkategorie Filter',
    ]);
    expect(kiambu.said).toMatch(
      /^, The Barn, Röstdatum: .+, Verbraucht: 72 von 250\u00a0g, Röstkategorie: Filter$/,
    );

    // Frozen: its line with the snowflake; a value not recorded keeps its column.
    expect(sidamo.snow).toBeTrue();
    expect(sidamo.frozen).toMatch(/^Gefroren · K01 · seit 10\.\s/);
    expect(cells(sidamo)).toEqual([
      'Röstdatum –',
      'Verbraucht –',
      'Röstkategorie –',
    ]);
    expect(sidamo.said).toMatch(
      /^, Nord, Gefroren · K01 · seit .+, Röstdatum: nicht erfasst, Verbraucht: nicht erfasst, Röstkategorie: nicht erfasst$/,
    );
  });

  it('draws a line between two beans, none below the head of a state', async () => {
    entries.set([...entries(), stored('zulu', 'Zulu')]);
    await settle();
    const lined = [...element().querySelectorAll('app-list-row')].map((row) => [
      row.querySelector('.title .first').textContent,
      getComputedStyle(row, '::before').content !== 'none',
    ]);
    expect(lined).toEqual([
      ['Kiambu', false],
      ['Zulu', true],
      ['Sidamo', false],
      ['Alto', false],
    ]);
  });

  it('ticks as the page says and keeps the beans ticked when it opened on top', async () => {
    element().querySelector<HTMLElement>('[role="checkbox"]').click();
    expect(toggled).toEqual(['open']);

    fixture.componentRef.setInput('picked', ['done', 'open']);
    await settle();
    expect(shown()).toContain('Kiambu true');

    entries.set([...entries(), stored('zulu', 'Zulu')]);
    fixture.componentRef.setInput('pinned', ['zulu']);
    await settle();
    expect(shown().slice(0, 3)).toEqual([
      '# Vorrätig, 2 Bohnen',
      'Zulu false',
      'Kiambu true',
    ]);
  });

  it('ticks all bags of a coffee with one box above them, and each alone still', async () => {
    const coffee = { packGroupId: 'kiambu' };
    entries.set([
      stored('past', 'Kiambu', { ...coffee, finished: true }),
      stored('new', 'Kiambu', coffee),
      stored('other', 'Zulu'),
    ]);
    // As the page of the filter does with each tap.
    const picked = new Set<string>();
    fixture.componentRef.setInput('toggle', (uuid: string) => {
      if (!picked.delete(uuid)) {
        picked.add(uuid);
      }
    });
    const tap = async (at: number) => {
      element().querySelectorAll<HTMLElement>('[role="checkbox"]')[at].click();
      fixture.componentRef.setInput('picked', [...picked]);
      await settle();
    };
    fixture.componentRef.setInput('picked', []);
    await settle();
    const boxes = () =>
      [...element().querySelectorAll('[role="checkbox"]')].map((box) =>
        box.getAttribute('aria-checked'),
      );

    const all = element().querySelector('.all [role="checkbox"]');
    expect(all.getAttribute('aria-label')).toBe(
      'Alle Packungen, 2, von Kiambu',
    );
    expect(all.querySelector('.title .first').textContent).toBe('Alle');
    expect(
      [...element().querySelectorAll('app-list-row')].map((row) => [
        row.classList.contains('packed'),
        row.querySelector('.side')?.textContent,
      ]),
    ).toEqual([
      [false, undefined],
      [true, undefined],
      [true, 'Archiviert'],
      [false, undefined],
    ]);

    await tap(1);
    expect(boxes()).toEqual(['mixed', 'true', 'false', 'false']);
    await tap(0);
    expect(boxes()).toEqual(['true', 'true', 'true', 'false']);
    expect([...picked]).toEqual(['new', 'past']);
    await tap(0);
    expect(boxes()).toEqual(['false', 'false', 'false', 'false']);
    expect(picked.size).toBe(0);
  });

  it('keeps the columns of the bags of a coffee as long as those of the beans around them', async () => {
    const coffee = { packGroupId: 'kiambu' };
    entries.set([
      stored('past', 'Kiambu', { ...coffee, finished: true }),
      stored('new', 'Kiambu', coffee),
      stored('other', 'Zulu'),
    ]);
    // As the tokens of the app say (bq-tokens.scss).
    for (const [name, value] of [
      ['space-1', '4px'],
      ['space-2', '8px'],
      ['space-3', '12px'],
      ['space-4', '16px'],
      ['space-6', '24px'],
      ['space-8', '32px'],
      ['gutter', '16px'],
    ]) {
      scroller.style.setProperty(`--bq-${name}`, value);
    }
    const columns = async (width: number) => {
      // The page around the rows has the gutter that they take back.
      scroller.style.width = `${width - 32}px`;
      scroller.style.marginInline = '16px';
      await settle();
      return [...element().querySelectorAll('app-list-row')]
        .filter((row) => !row.classList.contains('all'))
        .map(
          (row) =>
            getComputedStyle(
              row.querySelector('.cells'),
            ).gridTemplateColumns.split(' ').length,
        );
    };
    expect(await columns(320)).toEqual([3, 3, 3]);
    expect(await columns(318)).toEqual([1, 1, 1]);

    // The words of the line of the name, "Archived" too, end 8 before the box.
    await columns(390);
    const line = element().querySelector('.packed .line');
    const box = element().querySelector('.packed .tick');
    expect(
      box.getBoundingClientRect().left -
        line.getBoundingClientRect().right +
        parseFloat(getComputedStyle(line).paddingInlineEnd),
    ).toBeCloseTo(8, 1);
  });

  it('finds by name, roaster and what else the bean list searches, and says when none matches', async () => {
    search('barn');
    await settle();
    expect(shown()).toEqual(['Kiambu false']);
    // The frozen id, as written on the bag in the freezer.
    search('k01');
    await settle();
    expect(shown()).toEqual(['Sidamo false']);

    search('xyz');
    await settle();
    expect(shown()).toEqual([]);
    expect(element().querySelector('.none').textContent).toBe(
      'Kein Wert passt zu „xyz“.',
    );
  });
});
