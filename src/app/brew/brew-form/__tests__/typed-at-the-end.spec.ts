import { typeKeys } from '../../../../components/ui/select-on-focus/__tests__/tap-field';
import {
  advance,
  discardPendingTimers,
  installFakeClock,
  uninstallFakeClock,
} from '../../../../test-utils/fake-clock';
import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { NewBrewFields } from '../../../../test-utils/new-brew-fields';
import { useSilentMoves } from '../../../../test-utils/silent-moves';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

const TDS = 'Total dissolved solids (TDS)';

/** A scale or a machine ends the shot by itself, also while somebody types in its form. */
describe('a field that is typed in as the shot ends by itself', () => {
  let form: OpenedForm<BrewNewPage>;

  useSilentMoves();
  beforeEach(() => runFramesAtOnce());

  afterEach(() => {
    form.close();
    discardPendingTimers();
    uninstallFakeClock();
  });

  async function runs(method: string): Promise<void> {
    form = new OpenedForm(BrewNewPage, {
      loadSpecificLastPreparation: { config: { uuid: method } },
    });
    await form.filled();
    installFakeClock();
    form.session.start();
    await advance();
  }

  async function ends(): Promise<void> {
    form.session.clock.set({ seconds: 95, milliseconds: 0 });
    form.session.stop({ measured: { water: 250 } });
    await advance();
  }

  /** By its label, as in a card, or by the name that it has on the plate. */
  function field(name: string): HTMLInputElement {
    const label = form
      .all<HTMLLabelElement>('label')
      .find(({ textContent }) => textContent.trim() === name);
    return (label?.control ?? form.number(name)) as HTMLInputElement;
  }

  /** Types there and stays. */
  async function type(name: string, text: string): Promise<HTMLInputElement> {
    const typed = field(name);
    typed.focus();
    typed.select();
    typeKeys(text);
    await advance();
    return typed;
  }

  /** The boxes of all cards, one behind the other. */
  const boxes = () =>
    new NewBrewFields({
      form: () => form.element,
      chosen: () => undefined,
    }).names();
  const isResultThere = () => form.all('app-result-plate').length === 1;

  for (const [method, name, key, text, stored] of [
    ['v60', 'Notes', 'note', 'sweet and round', 'sweet and round'],
    ['v60', TDS, 'tds', '1,35', 1.35],
    ['v60', 'Beverage quantity', 'brew_beverage_quantity', '212', 212],
    ['espresso', 'Brew Temperature', 'brew_temperature', '92,5', 92.5],
    ['espresso', 'Brew profile', 'pressure_profile', 'Lever', 'Lever'],
  ] as const) {
    it(`keeps its place, the focus and its text until it is left: ${name}`, async () => {
      await runs(method);
      const typed = await type(name, text);
      const before = await boxes();

      await ends();

      expect(document.activeElement).toBe(typed);
      expect(typed.value).toBe(text);
      expect(await boxes()).toEqual(before);
      expect(isResultThere()).toBeFalse();

      typed.blur();
      await advance();

      expect(await boxes()).not.toEqual(before);
      expect(isResultThere()).toBeTrue();
      const brew = form.brew.asBrew();
      expect([brew[key], brew.brew_time]).toEqual([stored, 95]);
    });
  }

  it('gives its text to the brew also on the way to the next one, and nothing moves meanwhile', async () => {
    await runs('v60');
    const tds = await type(TDS, '1,35');
    const before = await boxes();
    await ends();

    const note = await type('Notes', 'sweet');

    expect(document.activeElement).toBe(note);
    expect(tds.value).toBe('1,35');
    expect(form.brew.asBrew().tds).toBe(1.35);
    expect(await boxes()).toEqual(before);
  });
});
