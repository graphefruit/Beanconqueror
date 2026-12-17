import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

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
import { BeanPickSheetComponent } from '../bean-pick-sheet.component';

function stored(uuid: string, name: string, fields: Partial<IBean> = {}) {
  const bean = Object.assign(new Bean(), { name, ...fields });
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const WORDS = {
  title: 'Bohnensorte',
  done: 'Fertig',
  search: 'Suchen',
  none: (query: string) => `Nichts zu „${query}“`,
};

describe('BeanPickSheetComponent', () => {
  const entries = signal<IBean[]>([]);
  let fixture: ComponentFixture<BeanPickSheetComponent>;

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
    element()
      .querySelector('ion-searchbar')
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value: query } }));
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
    TestBed.configureTestingModule({
      providers: [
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
        { provide: ModalController, useValue: {} },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(BeanPickSheetComponent);
    fixture.componentRef.setInput('words', WORDS);
    fixture.componentRef.setInput('chosen', ['done']);
    await settle();
  });

  it('offers every bean as a card to tick, under the head of its state', () => {
    expect(element().querySelector('ion-searchbar')).toBeNull();
    expect(element().querySelector('[role="heading"]').textContent).toBe(
      'Bohnensorte',
    );
    expect(shown()).toEqual([
      '# Vorrätig, 1 Bohne',
      'Kiambu false',
      '# Gefroren, 1 Bohne',
      'Sidamo false',
      '# Archiviert, 1 Bohne',
      'Alto true',
    ]);
    expect(element().querySelector('.status').textContent.trim()).toBe(
      '1 ausgewählt',
    );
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

  it('ticks by a tap on the card and closes with the beans ticked', async () => {
    fixture.componentInstance['toggle']('open');
    await settle();
    expect(shown()).toContain('Kiambu true');
    expect(element().querySelector('.status').textContent.trim()).toBe(
      '2 ausgewählt',
    );

    fixture.componentInstance['toggle']('open');
    fixture.componentInstance['toggle']('done');
    await settle();
    // Nothing ticked, nothing to count.
    expect(element().querySelector('.status').textContent.trim()).toBe('');
    fixture.componentInstance['toggle']('done');
    fixture.componentInstance['toggle']('open');
    await settle();

    const dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    const modal = document.createElement('ion-modal');
    Object.assign(modal, { dismiss });
    modal.append(element());
    element().querySelector<HTMLElement>('ion-button.done').click();
    await settle();
    expect(dismiss).toHaveBeenCalledWith(
      { chosen: ['done', 'open'] },
      'choose',
    );
  });

  it('finds by name, roaster and what else the bean list searches from nine beans, and says when none matches', async () => {
    entries.set([
      ...entries(),
      ...Array.from({ length: 6 }, (_, at) => stored(`b${at}`, `Bohne ${at}`)),
    ]);
    await settle();
    expect(element().querySelector('ion-searchbar')).not.toBeNull();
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
      'Nichts zu „xyz“',
    );
  });

  it('opens through the chooser of the sheets and gives the beans ticked', async () => {
    const present = jasmine.createSpy('present').and.resolveTo();
    const modals = {
      create: jasmine.createSpy('create').and.resolveTo({
        present,
        onWillDismiss: () =>
          Promise.resolve({ data: { chosen: ['open'] }, role: 'choose' }),
        onDidDismiss: () =>
          Promise.resolve({ data: { chosen: ['open'] }, role: 'choose' }),
      }),
    } as unknown as ModalController;
    expect(
      await BeanPickSheetComponent.pick(modals, false, ['done'], WORDS),
    ).toEqual(['open']);
  });
});
