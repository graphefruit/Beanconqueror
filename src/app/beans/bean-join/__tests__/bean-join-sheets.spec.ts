import { NgComponentOutlet } from '@angular/common';
import {
  Component,
  computed,
  signal,
  Type,
  ViewEncapsulation,
} from '@angular/core';

import moment from 'moment';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import { BEAN_ROASTING_TYPE_ENUM } from '../../../../enums/beans/beanRoastingType';
import { IBean } from '../../../../interfaces/bean/iBean';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  BeanUsageStore,
  buildBeanUsage,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { packSuggestions } from '../../../../stores/beans/pack-suggestion-rules';
import { AppClock } from '../../../../stores/core/app-clock';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { DrawnPart } from '../../../../test-utils/drawn-part';
import { BeanJoinSheetComponent } from '../bean-join-sheet.component';
import { BeanSameSheetComponent } from '../bean-same-sheet.component';

const NOW = Date.parse('2026-12-22T12:00:00.000Z');
const day = (date: string) => `${date}T09:00:00.000Z`;

function bag(uuid: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), {
    name: 'Kiambu AA',
    roaster: 'Nord',
    weight: 250,
    roastingDate: day('2026-12-08'),
    bean_roasting_type: 'FILTER',
    ...fields,
  });
  bean.config.uuid = uuid;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}

const BREWS = ['one', 'two'].map((uuid) => ({
  bean: 'opened',
  bean_weight_in: 36,
  config: { uuid, unix_timestamp: NOW / 1000 },
}));

/** The sheet in the modal that it closes, as high as on a phone. */
@Component({
  imports: [NgComponentOutlet],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  styles: `
    .page > app-bean-join-sheet,
    .page > app-bean-same-sheet {
      display: flex;
      flex-direction: column;
      height: 520px;
    }
  `,
  template: `<div class="page bq-page" [style.width.px]="width()">
    <ng-container *ngComponentOutlet="sheet(); inputs: inputs()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
  public readonly sheet = signal<Type<unknown> | null>(null);
  public readonly inputs = signal<Record<string, unknown>>({});
}

describe('The sheets that join bags', () => {
  const part = new DrawnPart<HostComponent>();
  const entries = signal<readonly IBean[]>([]);
  let announce: jasmine.Spy;
  let closed: jasmine.Spy;
  let locale: string;
  const today = signal(NOW);

  const rows = () => part.all('app-bean-tick-row button');
  const said = () =>
    rows().map((row) =>
      row
        .querySelector('.visually-hidden')
        .textContent.replaceAll('\u00a0', ' '),
    );
  const ticks = () =>
    rows().map((row) => row.getAttribute('aria-checked') === 'true');
  const keys = () => part.all('app-sheet-keys button');
  const tick = async (at: number) => {
    rows()[at].click();
    await part.drawn();
  };

  beforeEach(async () => {
    locale = moment.locale();
    moment.locale('de');
    today.set(NOW);
    announce = jasmine.createSpy('announce');
    closed = jasmine.createSpy('dismiss').and.resolveTo(true);
    await part.open(HostComponent, [
      {
        provide: BeanStore,
        useValue: {
          entries,
          byUuid: computed(
            () => new Map(entries().map((bean) => [bean.config.uuid, bean])),
          ),
        },
      },
      {
        provide: BeanUsageStore,
        useValue: { usage: signal(buildBeanUsage(BREWS)) },
      },
      { provide: AppClock, useValue: { today } },
      { provide: Announcer, useValue: { announce } },
      {
        provide: SettingsStore,
        useValue: {
          settings: signal(
            Object.assign(new Settings(), { show_archived_beans: true }),
          ),
        },
      },
    ]);
  });
  afterEach(() => {
    part.close();
    refreshTextScale(document);
    moment.locale(locale);
  });

  async function show(
    sheet: Type<unknown>,
    beans: readonly IBean[],
    inputs: () => Record<string, unknown>,
  ): Promise<void> {
    entries.set(beans);
    part.host.inputs.set(inputs());
    part.host.sheet.set(sheet);
    await part.drawn();
    // The rows are drawn once the height of the list is known.
    for (let i = 0; i < 40 && rows().length === 0; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await part.drawn();
    }
    spyOn(HTMLElement.prototype, 'closest').and.callFake(function (
      this: HTMLElement,
      selector: string,
    ) {
      return selector === 'ion-modal'
        ? ({ dismiss: closed } as unknown as Element)
        : Element.prototype.closest.call(this, selector);
    });
  }

  describe('by hand', () => {
    const OWN = bag('own');
    const HUILA = bag('huila', {
      name: 'Huila',
      decaffeinated: true,
      roastingDate: day('2026-12-09'),
    });
    const SPLIT = ['p1', 'p2'].map((uuid) =>
      bag(uuid, {
        name: 'Daterra',
        roaster: 'Süd',
        frozenDate: day('2026-12-10'),
        frozenGroupId: 'split',
      }),
    );
    const byHand = (beans: readonly IBean[]) =>
      show(BeanJoinSheetComponent, [OWN, ...beans], () => ({ bean: OWN }));

    it('names roaster, roast day, portions and the archive of each bag', async () => {
      await byHand([...SPLIT, HUILA, bag('old', { finished: true })]);

      expect(said()).toEqual([
        'Huila, Nord, Geröstet 9. Dezember',
        'Kiambu AA, Nord, Geröstet 8. Dezember, im Archiv',
        'Daterra, Süd, Geröstet 8. Dezember, 2 Portionen',
      ]);
    });

    it('waits for a tick, and closes with a bean of each bag', async () => {
      await byHand([...SPLIT, HUILA]);
      const [key] = keys();
      expect(key.getAttribute('aria-disabled')).toBe('true');
      key.click();
      expect(closed).not.toHaveBeenCalled();

      await tick(1);
      expect(key.getAttribute('aria-disabled')).toBeNull();
      key.click();
      expect(closed).toHaveBeenCalledOnceWith(
        { uuids: ['own', 'p1'], leftOut: [] },
        'choose',
      );
    });

    it('finds by name and by roaster, and says so where there is nothing', async () => {
      await byHand([...SPLIT, HUILA]);
      const search = async (value: string) => {
        part
          .find('ion-searchbar')
          .dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
        await part.drawn();
      };

      await search('sued');
      expect(said().length).toBe(1);
      expect(said()[0]).toContain('Daterra');
      await search('hui');
      expect(said()[0]).toContain('Huila');
      await search('xyz');
      expect(rows().length).toBe(0);
      expect(part.find('app-empty-state').textContent).toContain('xyz');
    });

    it('says what differs without moving the row that was ticked', async () => {
      await byHand([HUILA, ...SPLIT]);
      for (const [width, textSize] of [
        [390, 100],
        [320, 100],
        [320, 200],
      ]) {
        await part.resize(width, textSize);
        refreshTextScale(document);
        await part.drawn();
        // With large words at the top of the list, where the note does not reach its tick.
        if (textSize > 100) {
          rows()[0].scrollIntoView({ block: 'start' });
        }
        const top = () => part.place(rows()[0]).top;
        const before = top();

        await tick(0);
        expect(part.find('.different').textContent).toContain(
          'Verschieden: Entkoffeiniert',
        );
        expect(Math.abs(top() - before))
          .withContext(`${width} at ${textSize} %`)
          .toBeLessThanOrEqual(1);
        expect(announce).toHaveBeenCalledWith('Verschieden: Entkoffeiniert');

        await tick(0);
        expect(part.all('.different').length).toBe(0);
        expect(announce.calls.mostRecent().args[0]).toBe(
          'Die gewählten Packungen unterscheiden sich nicht mehr.',
        );
      }
    });

    it('moves the row above the note where that would cover its tick', async () => {
      await byHand([
        bag('far', {
          name: 'Huila',
          decaffeinated: true,
          bean_roasting_type: BEAN_ROASTING_TYPE_ENUM.ESPRESSO,
        }),
        ...SPLIT,
      ]);
      await part.resize(320, 200);
      refreshTextScale(document);
      await part.drawn();

      await tick(0);

      const box = part.place(rows()[0].querySelector('.box'));
      expect(box.bottom).toBeLessThanOrEqual(
        part.place(part.find('ion-content')).bottom,
      );
      expect(box.top).toBeGreaterThanOrEqual(
        part.place(part.find('ion-content')).top,
      );
    });

    it('lets the bean scroll with the list on a phone on its side', async () => {
      const width = spyOnProperty(window, 'innerWidth').and.returnValue(844);
      const height = spyOnProperty(window, 'innerHeight').and.returnValue(390);
      await byHand([HUILA]);
      expect(part.all('ion-content app-bean-who').length).toBe(1);
      expect(part.all('ion-content ion-searchbar').length).toBe(0);

      width.and.returnValue(390);
      height.and.returnValue(844);
      window.dispatchEvent(new Event('resize'));
      await part.drawn();
      expect(part.all('ion-content app-bean-who').length).toBe(0);
    });

    it('ticks all bags of another card together and says so', async () => {
      const group = ['g1', 'g2'].map((uuid) =>
        bag(uuid, { packGroupId: 'other' }),
      );
      await byHand([...group, HUILA]);
      expect(rows().length).toBe(3);

      await tick(2);

      expect(ticks()).toEqual([false, true, true]);
      expect(announce).toHaveBeenCalledOnceWith(
        'Alle Packungen dieser Karte sind gewählt.',
      );
    });
  });

  describe('for a suggestion', () => {
    const OPENED = bag('opened');
    const FULL = bag('full', {
      name: ' kiambu aa',
      roastingDate: day('2026-12-12'),
    });
    const OLD = bag('old', {
      finished: true,
      roastingDate: day('2026-10-20'),
    });
    const suggested = (beans: readonly IBean[]) =>
      show(BeanSameSheetComponent, beans, () => ({
        suggestion: packSuggestions(beans, [])[0],
      }));

    it('ticks all bags, the latest roast first, each with its rest, state and brews', async () => {
      await suggested([OPENED, FULL, OLD]);

      expect(part.find('app-bean-who').textContent).toContain('Kiambu AA');
      expect(ticks()).toEqual([true, true, true]);
      expect(said()).toEqual([
        'Geröstet 12. Dezember, 250 Gramm, voll, „kiambu aa“',
        'Geröstet 8. Dezember, 178 von 250 Gramm, angebrochen, 2 Brühungen',
        'Geröstet 20. Oktober, 250 Gramm, im Archiv',
      ]);
    });

    it('says how much a bag in portions holds', async () => {
      const split = ['p1', 'p2'].map((uuid) =>
        bag(uuid, {
          weight: 80,
          frozenDate: day('2026-12-10'),
          frozenGroupId: 'split',
        }),
      );
      await suggested([FULL, ...split]);
      expect(said()[1]).toBe(
        'Geröstet 8. Dezember, Gefroren, 160 Gramm in 2 Portionen',
      );
    });

    it('needs two cards to join, and tells which bag was left out', async () => {
      await suggested([OPENED, FULL, OLD]);
      const [, join] = keys();
      await tick(0);
      await tick(2);
      expect(join.getAttribute('aria-disabled')).toBe('true');
      await tick(0);
      join.click();

      expect(closed).toHaveBeenCalledOnceWith(
        { uuids: ['full', 'opened'], leftOut: ['old'] },
        'choose',
      );
    });

    it('leaves out what was taken out, also on the next day', async () => {
      await suggested([OPENED, FULL, OLD]);
      await tick(2);

      today.set(NOW + 86_400_000);
      await part.drawn();

      expect(ticks()).toEqual([true, true, false]);
    });

    it('closes for good with "Nicht vorschlagen", and with the cross for now', async () => {
      await suggested([OPENED, FULL]);
      keys()[0].click();
      part.find('app-sheet-head .close').click();

      expect(closed.calls.allArgs()).toEqual([
        [undefined, 'never'],
        [undefined, 'cancel'],
      ]);
    });
  });
});
