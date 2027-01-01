import { TestBed } from '@angular/core/testing';

import { UIBrewHelper } from '../../../services/uiBrewHelper';
import { UIToast } from '../../../services/uiToast';
import type { ArchivedValues } from '../../../stores/beans/bean-archive-rules';
import { BrewSaveHarness } from '../../../test-utils/brew-save-harness';
import { advance, drainMicrotasks } from '../../../test-utils/fake-clock';
import { BeanArchiveFlow } from '../../beans/bean-archive/bean-archive-flow';
import { BeanArchiveSheetComponent } from '../../beans/bean-archive/bean-archive-sheet.component';
import { newBrewPage } from '../brew-screens';

const SWEET: ArchivedValues = { rating: 4, note: 'Sweet' };

/** 9 g of each of two beans, which leave next to nothing in both packages. */
describe('The packages that a brew has emptied', () => {
  let world: BrewSaveHarness;
  /** Those that were asked about, with the grams that are left. */
  let asked: [name: string, left: number][];
  /** What happens as long as a question stands there, and what it is answered with. */
  let answer: (nth: number) => Promise<ArchivedValues | undefined>;

  // Loaded once from the server, which the clock of a case does not wait for.
  beforeAll(() => newBrewPage());

  beforeEach(async () => {
    world = new BrewSaveHarness();
    world.packages.brazil = 21;
    world.settings.brew_save_automatic_active = true;
    asked = [];
    answer = () => Promise.resolve(undefined);
    let isAsked = false;
    spyOn(BeanArchiveSheetComponent, 'ask').and.callFake(
      async (_modals, _texts, _tablet, { name, left, save }) => {
        expect(isAsked).withContext('two questions at once').toBeFalse();
        isAsked = true;
        asked.push([name, left]);
        const given = await answer(asked.length);
        const isStored = given !== undefined && (await save(given));
        isAsked = false;
        return isStored ? given : undefined;
      },
    );
    await world.start();
    Object.assign(TestBed.inject(UIToast), {
      showUndoToast: () => Promise.resolve(false),
    });
    (
      TestBed.inject(BeanArchiveFlow).archiveEmptied as jasmine.Spy
    ).and.callThrough();
  });

  afterEach(() => world.close());

  const inStock = () =>
    world
      .beans()
      .filter(({ finished }) => !finished)
      .map(({ name }) => name);
  const openAnother = () => {
    void TestBed.inject(UIBrewHelper).addBrew();
    return drainMicrotasks();
  };

  const WAYS: Readonly<Record<string, () => Promise<void>>> = {
    'by hand': async () => {
      await world.openNew('repeat');
      world.record();
      await world.save();
    },
    'without its form': () => world.quickRepeat(),
  };
  for (const [way, save] of Object.entries(WAYS)) {
    describe(`and that was saved ${way}`, () => {
      it('are asked about one after the other, each by its name and with its own rest', async () => {
        answer = () => Promise.resolve(SWEET);

        await save();

        expect(asked).toEqual([
          ['Kenya', 2],
          ['Brazil', 3],
        ]);
        expect(inStock()).toEqual([]);
        expect(world.beans().map(({ note }) => note)).toEqual([
          'Sweet',
          'Sweet',
        ]);
      });

      it('stay as they are where a question is wiped away, and the next one comes all the same', async () => {
        const before = world.beans().map(({ rating, note }) => [rating, note]);

        await save();

        expect(asked.map(([name]) => name)).toEqual(['Kenya', 'Brazil']);
        expect(inStock()).toEqual(['Kenya', 'Brazil']);
        expect(world.beans().map(({ rating, note }) => [rating, note])).toEqual(
          before,
        );
        expect(world.brews().length).toBe(2);
      });

      it('keep "+" waiting until both are answered', async () => {
        const opened: number[] = [];
        answer = async (nth) => {
          if (nth === 1) {
            await openAnother();
          }
          opened.push(world.formsOpened());
          return undefined;
        };

        await save();
        await advance();

        expect(opened).toEqual([0, 0]);
        expect(world.formsOpened()).toBe(1);
      });
    });
  }

  it('do not hold up the upload', async () => {
    const uploaded: number[] = [];
    answer = () => {
      uploaded.push(world.followUps().visualizer.length);
      return Promise.resolve(undefined);
    };

    await WAYS['by hand']();

    expect(uploaded).toEqual([1, 1]);
  });

  it('are not asked about where the brew has saved itself, as nobody may be there', async () => {
    await world.openNew('repeat');
    world.record();

    await world.brewUntilItSavesItself();

    expect(world.brews().length).toBe(2);
    expect(asked).toEqual([]);
  });
});
