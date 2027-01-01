import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import type { IBrew } from '../../../../interfaces/brew/iBrew';
import {
  EntityChooser,
  type EntityChoice,
} from '../../../../services/entity-chooser';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { BrewWay } from '../../../../stores/brews/brew-entry-open-rules';
import {
  HeldBrew,
  provideQuietChoices,
} from '../../brew-form/__tests__/held-brew';
import { open as openMethod } from '../method';
import { open as openMill } from '../mill';
import type { SheetOpener } from '../sheet-opener';
import { open as openTools } from '../tools';
import { open as openVessel } from '../vessel';
import { open as openWater } from '../water';

describe('what a brew is made with, in its sheets', () => {
  let asked: unknown[][];
  let brew: HeldBrew;

  /** Opens a sheet, and somebody answers that; undefined closes it. */
  async function choose(
    open: SheetOpener,
    answer: EntityChoice | undefined,
    way?: BrewWay,
  ): Promise<void> {
    asked = [];
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideQuietChoices(),
        {
          provide: EntityChooser,
          useValue: {
            choose: (...call: unknown[]) => {
              asked.push(call);
              return Promise.resolve(answer);
            },
          },
        },
      ],
    });
    brew = new HeldBrew(way ?? ({ by: 'method', method: 'espresso' } as never));
    await TestBed.runInInjectionContext(() =>
      open({ leadTo: () => undefined }),
    );
  }
  const values = () => brew.state.entry().draft.values;
  const STORED = {
    by: 'edit',
    brew: brewAt(50, {
      bean: 'kenya',
      method_of_preparation: 'espresso',
      mill: 'niche',
    }) as unknown as IBrew,
  } as never;

  it('is the method, by its uuid', async () => {
    await choose(openMethod, { uuids: ['v60'] });
    expect(asked[0][0]).toBe('preparation');
    expect(asked[0][1]).toEqual({
      selectedValues: ['espresso'],
      showFinished: false,
    });
    expect(values().method_of_preparation).toBe('v60');
  });

  it('is the grinder, those of the method first, and with its burrs', async () => {
    await choose(openMill, { uuids: ['comandante'], burr: 'red-clix' });
    expect(asked[0][1]).toEqual(
      jasmine.objectContaining({
        withBurrs: true,
        keepsBurr: false,
        preparationId: 'espresso',
      }),
    );
    expect([values().mill, values().mill_burr]).toEqual([
      'comandante',
      'red-clix',
    ]);
  });

  it('is water, a vessel or none, and tools', async () => {
    await choose(openWater, { uuids: ['volvic'] });
    expect(values().water).toBe('volvic');

    await choose(openVessel, { uuids: ['jug'] });
    expect(values().vessel).toBe('jug');
    await choose(openVessel, { uuids: [] });
    expect(values().vessel).toBe('');

    await choose(openTools, { uuids: ['sieve', 'paper'] });
    expect(values().method_of_preparation_tools).toEqual(['sieve', 'paper']);
    await choose(openTools, { uuids: [] });
    expect(values().method_of_preparation_tools).toEqual([]);
  });

  it('stays as it was where a sheet is closed', async () => {
    for (const open of [
      openMethod,
      openMill,
      openWater,
      openVessel,
      openTools,
    ]) {
      await choose(open, undefined);
      expect(asked.length).toBe(1);
      expect(brew.state.isBegun()).toBeFalse();
    }
  });

  it('has the archive for a brew that is stored', async () => {
    for (const open of [openMethod, openMill, openWater, openTools]) {
      await choose(open, undefined, STORED);
      expect(asked[0][1]).toEqual(
        jasmine.objectContaining({ showFinished: true }),
      );
    }
    expect(kitchen().mills.length).toBeGreaterThan(1);
  });
});
