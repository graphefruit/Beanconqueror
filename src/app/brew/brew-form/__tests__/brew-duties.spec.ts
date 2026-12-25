import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import {
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { createMockUILog } from '../../../../test-utils/mock-services';
import { BrewNewPage } from '../brew-new.page';
import { BrewStoredPage } from '../brew-stored.page';
import { OpenedForm } from './opened-form';

type Page = BrewNewPage | BrewStoredPage;

const PAGES: readonly (readonly [string, Type<Page>, object])[] = [
  ['a new brew', BrewNewPage, {}],
  [
    'a stored brew',
    BrewStoredPage,
    { brew: brewAt(50, {}) as unknown as IBrew },
  ],
];

describe('what the page of a brew does besides its form', () => {
  let form: OpenedForm<Page>;
  /** Who wants the screen on. */
  let holders: object[];

  beforeEach(() => {
    runFramesAtOnce();
    holders = [];
    TestBed.overrideProvider(UILog, { useValue: createMockUILog() });
    TestBed.overrideProvider(UIHelper, {
      useValue: {
        deviceKeepAwake: (by: object) => holders.push(by),
        deviceAllowSleepAgain: (by: object) =>
          (holders = holders.filter((one) => one !== by)),
      },
    });
  });

  afterEach(() => form.close());

  const open = async (
    page: Type<Page>,
    inputs: object,
    settings: Record<string, unknown> = {},
  ) => {
    const stored = kitchen();
    form = new OpenedForm(page, inputs as Record<string, unknown>, {
      ...stored,
      settings: { ...stored.settings, ...settings },
    });
    await form.filled();
  };

  for (const [brew, page, inputs] of PAGES) {
    describe(`with ${brew}`, () => {
      it('keeps the screen on until it closes', async () => {
        await open(page, inputs, { wake_lock: true });
        expect(holders.length).toBe(1);
        expect(holders[0]).toBeDefined();

        form.close();

        expect(holders).toEqual([]);
      });

      it('lets the screen go off where the user has not set that', async () => {
        await open(page, inputs, { wake_lock: false });

        expect(holders).toEqual([]);
      });
    });
  }
});
