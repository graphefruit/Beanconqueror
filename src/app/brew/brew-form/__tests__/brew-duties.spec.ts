import type { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { Shot } from '../../../../brew-session/brew-session';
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

      describe('and a screen that may go off by the settings', () => {
        beforeEach(() => open(page, inputs, { wake_lock: false }));

        it('lets it go off before the brew and after it, and never in it', async () => {
          expect(holders).withContext('before').toEqual([]);

          form.session.start();
          await form.drawn();
          expect(holders.length).withContext('while it runs').toBe(1);

          form.session.stop();
          await form.drawn();
          expect(holders).withContext('after').toEqual([]);
        });

        it('keeps it on from the tap on "Start" on', async () => {
          const { session } = form;
          for (const begin of [
            () => session.wait('scale'),
            () => session.wait('machine'),
            () => session.state.set({ phase: 'starting' }),
          ]) {
            begin();
            await form.drawn();
            expect(holders.length).withContext(session.state().phase).toBe(1);
          }
        });
      });

      it('stores what the shot has taught of the lag of the webhook', async () => {
        await open(page, inputs);
        form.session.start();
        expect(form.changes).toEqual([]);

        form.session.stop({ lesson: { of: 'webhook', used: 0.8, lag: 0.95 } });

        expect(form.changes).toEqual([
          { brew_by_weight_webhook: { learnedLagTime: 0.95 } },
        ]);
      });
    });
  }

  const LESSONS: readonly (readonly [string, Shot['lesson']])[] = [
    ['that teaches nothing', undefined],
    ['that has met its weight', { of: 'webhook', used: 0.8, lag: 0.8 }],
    ['of a machine', { of: 'machine', used: 0.8, lag: 0.95 }],
  ];
  for (const [shot, lesson] of LESSONS) {
    it(`leaves the lag of the webhook alone after a shot ${shot}`, async () => {
      await open(BrewNewPage, {});

      form.session.start();
      form.session.stop({ lesson });

      expect(form.changes).toEqual([]);
    });
  }
});
