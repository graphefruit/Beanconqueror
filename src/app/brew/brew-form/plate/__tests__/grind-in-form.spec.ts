import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { OpenedForm } from '../../__tests__/opened-form';
import {
  tapField,
  typeKeys,
} from '../../../../../components/ui/select-on-focus/__tests__/tap-field';
import type { IGrindScale } from '../../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../../services/a11y/announcer.service';
import {
  brewAt,
  kitchen,
  list,
  mill,
  settings,
  type Kitchen,
} from '../../../../../stores/brews/__tests__/kitchen-to-brew-in';
import { DRAFT_FIELDS } from '../../../../../stores/brews/brew-draft';
import { runFramesAtOnce } from '../../../../../test-utils/frames-at-once';
import { itKnownWrong } from '../../../../../test-utils/known-wrong';
import { buttonName } from '../../../../../test-utils/tap';
import { BrewEntryEditor } from '../../brew-entry-editor';
import { BrewFormSources, type FormSources } from '../../brew-form-sources';
import { BrewNewPage } from '../../brew-new.page';

const NICHE: IGrindScale = { kind: 'number', step: 0.5, min: 0, max: 50 };
const COMANDANTE: IGrindScale = { kind: 'clicks', step: 1, min: 0, max: 40 };

/** An espresso of Kenya on the Niche, unless a case says something else. */
const groundAt = (at: number, grind_size: string, changes: object = {}) =>
  brewAt(at, {
    bean: 'kenya',
    method_of_preparation: 'espresso',
    mill: 'niche',
    grind_size,
    grind_weight: 18,
    ...changes,
  });

const MILLS = [
  mill('niche', { grind_scale: NICHE }),
  mill('comandante', { grind_scale: COMANDANTE }),
  mill('office'),
];
const BREWS = [groundAt(10, '14'), groundAt(20, '16'), groundAt(30, '14.5')];

describe('the grind size in the form of a brew', () => {
  let form: OpenedForm<BrewNewPage>;
  let said: jasmine.Spy<Announcer['announce']>;

  beforeEach(() => runFramesAtOnce());
  afterEach(() => form.close());

  /** Prefilled like the last brew of all. */
  async function open(stored: Partial<Kitchen> = {}): Promise<void> {
    form = new OpenedForm(
      BrewNewPage,
      {},
      kitchen({ mills: MILLS, brews: BREWS, ...stored }),
    );
    said = spyOn(TestBed.inject(Announcer), 'announce');
    await form.filled();
  }

  const field = () =>
    form.find<HTMLInputElement>('input[aria-label^="Grind Setting"]');
  const keys = () =>
    form.all<HTMLButtonElement>(
      'app-grind-row button, app-earlier-grinds button',
    );
  const key = (name: string) => {
    const found = keys().find((one) => buttonName(one).startsWith(name));
    expect(found).withContext(name).toBeDefined();
    return found;
  };
  const earlier = () =>
    form.all('app-earlier-grinds .earlier').map((one) => one.innerText.trim());
  const spoken = () => said.calls.allArgs().map(([text]) => text);
  const stored = () => form.brew.entry().draft.values.grind_size;

  async function tap(name: string): Promise<void> {
    key(name)?.click();
    await form.drawn();
  }

  it('leads the plate, beside it what this bean was ground at before', async () => {
    await open();
    expect(field().value).toBe('14,5');
    expect(earlier()).toEqual(['16', '14']);
    expect(buttonName(key('Finer'))).toBe('Finer, to 14');
  });

  it('is set by a step and by a tap on an earlier one, and says each', async () => {
    await open();
    await tap('Coarser');
    expect([field().value, stored()]).toEqual(['15', '15']);
    expect(earlier()).toEqual(['14,5', '16']);

    await tap('Use grind setting 16');
    expect([field().value, stored()]).toEqual(['16', '16']);
    expect(earlier()).toEqual(['14,5', '14']);
    expect(spoken()).toEqual(['Grind setting 15', 'Grind setting 16']);
    // One that comes while the last one waits takes its place.
    expect(new Set(said.calls.allArgs().map(([, , id]) => id)).size).toBe(1);
    expect(said.calls.first().args[2]).toBeTruthy();
  });

  it('counts a number that is still being typed before a step', async () => {
    await open();
    tapField(field(), 0);
    typeKeys('20');
    await tap('Coarser');
    expect(field().value).toBe('20,5');
  });

  it('is said in what the grinder counts in', async () => {
    await open({
      brews: [
        groundAt(10, '23', { mill: 'comandante' }),
        groundAt(20, '24', { mill: 'comandante' }),
      ],
    });
    expect(form.find('app-grind-row .name').innerText.trim()).toBe('clicks');
    await tap('Finer');
    await tap('Use grind setting 24 clicks');
    expect(spoken()).toEqual([
      'Grind setting 23 clicks',
      'Grind setting 24 clicks',
    ]);
  });

  it('comes from another bean as long as nobody has ground this one', async () => {
    await open({ brews: [groundAt(10, '14', { bean: 'brazil' })] });
    form.get(BrewEntryEditor).chooseBean('kenya');
    await form.drawn();

    expect(field().value).toBe('14');
    expect(buttonName(key('from another bean'))).toContain(
      'See the grind settings with this bean',
    );
    await tap('Coarser');
    expect(form.all('app-earlier-grinds')).toEqual([]);
  });

  it('says so as well where the last brew has brought it along without its bean', async () => {
    const lists = list(DRAFT_FIELDS.filter((field) => field !== 'bean_type'));
    await open({
      settings: settings(true, { default_last_coffee_parameters: lists }),
    });

    // Brazil stands first in the list.
    expect(form.brew.entry().draft.values.bean).toBe('brazil');
    expect(field().value).toBe('14,5');
    expect(key('from another bean')).toBeDefined();
  });

  it('that somebody has set for another grinder says so, and both keys lead to the last one on this', async () => {
    await open({
      brews: [...BREWS, groundAt(5, '24', { mill: 'comandante' })],
    });
    tapField(field(), 0);
    typeKeys('13');
    field().blur();
    form.get(BrewEntryEditor).chooseMill('comandante');
    await form.drawn();

    expect(field().value).toBe('13');
    expect(form.find('app-grind-row .hint').innerText.trim()).toBe(
      'yours · for niche',
    );
    expect(buttonName(key('Finer'))).toBe('Finer, to 24 clicks');
    expect(buttonName(key('Coarser'))).toBe('Coarser, to 24 clicks');

    await tap('Coarser');
    expect(field().value).toBe('24');
    expect(form.all('app-grind-row .hint')).toEqual([]);
  });

  describe('while prefilling is off', () => {
    beforeEach(async () => {
      await open({ settings: settings(false) });
      form.get(BrewEntryEditor).chooseMill('comandante');
      await form.drawn();
      expect(field().value).toBe('');
    });

    itKnownWrong(
      'is that of the last brew with a grinder that is chosen',
      'the field stays empty',
      async () => {
        form.get(BrewEntryEditor).chooseMill('niche');
        await form.drawn();

        expect(field().value).toBe('14,5');
      },
    );
  });

  describe('on a grinder with several burrs', () => {
    const burr = (uuid: string, name: string) => ({
      name,
      archived: false,
      config: { uuid, unix_timestamp: 1 },
    });
    const TWO = mill('niche', {
      grind_scale: NICHE,
      burrs: [burr('niche', 'Stock'), burr('ssp', 'SSP Red')],
    });
    const type = async (text: string) => {
      tapField(field(), 0);
      typeKeys(text);
      field().blur();
      await form.drawn();
    };

    it('says for which it was set once only these are others', async () => {
      await open({ mills: [TWO] });
      await type('13');
      expect(form.all('app-grind-row .hint')).toEqual([]);

      form.get(BrewEntryEditor).chooseMill('niche', 'ssp');
      await form.drawn();
      expect(form.find('app-grind-row .hint').innerText.trim()).toBe(
        'yours · for niche – Stock',
      );
      expect(buttonName(key('Grinder'))).toContain('SSP Red');
    });

    it('is for the burrs that are in it where nobody has chosen any', async () => {
      const added = [
        burr('niche', 'Stock'),
        { ...burr('ssp', 'SSP Red'), installed_at: 2 },
      ];
      await open({ brews: [], mills: [{ ...TWO, burrs: added }] });
      await type('13');
      const dose = form.number('Dose');
      tapField(dose, 0);
      typeKeys('18');
      dose.blur();
      await form.drawn();

      expect(field().value).toBe('13');
      expect(form.all('app-grind-row .hint')).toEqual([]);
      expect(buttonName(key('Grinder'))).toContain('SSP Red');
    });
  });

  it('names no grinder that was deleted since it was set for that', async () => {
    await open();
    tapField(field(), 0);
    typeKeys('13');
    field().blur();
    form.get(BrewEntryEditor).chooseMill('comandante');
    const choice = form.get(BrewFormSources).choice as WritableSignal<
      ReturnType<FormSources['choice']>
    >;
    choice.update((all) => ({ ...all, mills: MILLS.slice(1) }));
    await form.drawn();

    expect(form.find('app-grind-row .hint').innerText.trim()).toBe(
      'yours · for another grinder',
    );
  });

  it('is a sentence on a card of its own, with those before it below', async () => {
    const ofOffice = { mill: 'office' };
    await open({
      brews: [
        groundAt(10, 'a bit below 4', ofOffice),
        groundAt(20, 'between 3 and 4', ofOffice),
      ],
    });
    expect(form.all('app-grind-row')).toEqual([]);
    expect(earlier()).toEqual(['a bit below 4']);
    expect(form.all('app-grind-card app-earlier-grinds').length).toBe(1);
    expect(
      form.find<HTMLTextAreaElement>('app-grind-card textarea').value,
    ).toBe('between 3 and 4');

    await tap('Use grind setting a bit below 4');
    expect(stored()).toBe('a bit below 4');
    expect(earlier()).toEqual(['between 3 and 4']);
  });

  it('waits on the plate with a sentence until nobody types any more, and in its card with a number', async () => {
    await open();
    const dose = form.number('Dose');
    const type = async (
      into: HTMLInputElement | HTMLTextAreaElement,
      text: string,
    ) => {
      into.focus();
      into.select();
      typeKeys(text);
      await form.drawn();
    };
    const places = () => [
      form.all('app-brew-plate app-grind-row').length,
      form.all('app-grind-card').length,
    ];
    await type(field(), 'between 14 and 15');
    dose.focus();
    await form.drawn();
    expect(stored()).toBe('between 14 and 15');
    expect(places()).toEqual([1, 0]);

    dose.blur();
    await form.drawn();
    expect(places()).toEqual([0, 1]);

    await type(
      form.find('app-grind-card textarea, app-grind-card input'),
      '15',
    );
    dose.focus();
    await form.drawn();
    expect(places()).toEqual([0, 1]);
    dose.blur();
    await form.drawn();
    expect(places()).toEqual([1, 0]);
    expect(field().value).toBe('15');
  });

  it('can be set in the shot as well, but not its grinder', async () => {
    await open();
    form.session.start();
    await form.drawn();
    expect(key('Grinder').ariaDisabled).toBe('true');
    await tap('Finer');
    expect(field().value).toBe('14');
  });
});
