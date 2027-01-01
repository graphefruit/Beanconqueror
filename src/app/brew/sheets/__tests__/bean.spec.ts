import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../../../../assets/i18n/de.json';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
import { sentenceText } from '../../../../interfaces/i18n/sentence';
import { Announcer } from '../../../../services/a11y/announcer.service';
import {
  EntityChooser,
  type ChooserInputs,
  type EntityChoice,
} from '../../../../services/entity-chooser';
import {
  bean,
  brewAt,
  kitchen,
} from '../../../../stores/brews/__tests__/kitchen-to-brew-in';
import type { BrewWay } from '../../../../stores/brews/brew-entry-open-rules';
import { fileTranslator } from '../../../../test-utils/translator';
import { swapKey, type Blend } from '../../../beans/bean-chooser/blend';
import {
  HeldBrew,
  provideQuietChoices,
} from '../../brew-form/__tests__/held-brew';
import { BrewFormFacts } from '../../brew-form/brew-form-facts';
import { FormFocus } from '../../brew-form/form-focus';
import { open as openAnotherBean } from '../another-bean';
import { open as openBean } from '../bean';
import type { SheetAsked } from '../sheet-opener';

describe('the beans of a brew in their sheet', () => {
  const BEANS = [bean('brazil'), bean('kenya'), bean('sidamo', true)];
  let asked: { inputs: ChooserInputs['bean']; above?: HTMLElement }[];
  /** What somebody answers, one sheet after the other. */
  let answers: (
    EntityChoice | undefined | ((blend: Blend) => EntityChoice | undefined)
  )[];
  let said: string[];
  const lineOf = (name: string) => ({
    name,
    apart: '',
    bean: name,
    roast: 3,
    isLow: false,
    rest: { text: '620 g übrig', short: '620 g' },
    ageShort: '12 Tage',
  });
  let brew: HeldBrew;
  const page = document.createElement('div');
  const leadTo = jasmine.createSpy('leadTo');

  function hold(way: BrewWay = { by: 'bean', bean: 'brazil' }): void {
    asked = [];
    said = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideQuietChoices(),
        { provide: ElementRef, useValue: new ElementRef(page) },
        { provide: FormFocus, useValue: { leadTo } },
        {
          provide: Announcer,
          useValue: { announce: (text: string) => said.push(text) },
        },
        {
          provide: BrewFormFacts,
          useFactory: () => ({
            beans: () => inBrew().map((name) => lineOf(name)),
            words: () => ({ t: fileTranslator(german), language: 'de' }),
          }),
        },
        {
          provide: EntityChooser,
          useValue: {
            choose: (
              kind: string,
              inputs: ChooserInputs['bean'],
              above?: HTMLElement,
            ) => {
              expect(kind).toBe('bean');
              asked.push({ inputs, above });
              const answer = answers.shift();
              return Promise.resolve(
                typeof answer === 'function' ? answer(inputs.blend) : answer,
              );
            },
          },
        },
      ],
    });
    brew = new HeldBrew(way, kitchen({ beans: BEANS }));
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.use('de');
  }

  const inBrew = () => {
    const { bean: first, bean_parts: parts } = brew.state.entry().draft.values;
    return parts?.map((part) => part.bean) ?? [first];
  };
  const doses = () =>
    brew.state
      .entry()
      .draft.values.bean_parts?.map(({ grind_weight }) => grind_weight);
  const chooseBean = (asks: Partial<SheetAsked> = {}) =>
    TestBed.runInInjectionContext(() =>
      openBean({ leadTo: () => undefined, ...asks }),
    );
  const chooseAnother = (asks: Partial<SheetAsked> = {}) =>
    TestBed.runInInjectionContext(() =>
      openAnotherBean({ leadTo: () => undefined, ...asks }),
    );
  const presses = (sheet: { inputs: ChooserInputs['bean'] }) =>
    (sheet.inputs.keys ?? []).map(({ press }) => press);

  beforeEach(() => {
    answers = [];
    leadTo.calls.reset();
  });

  it('asks for the bean of the brew, with a way to one more', async () => {
    hold();
    answers = [{ uuids: ['kenya'] }];

    await chooseBean();

    expect(asked[0].inputs).toEqual({
      selectedValues: ['brazil'],
      showFinished: false,
      keys: [
        {
          press: 'another',
          text: 'Weitere Bohne dazu',
          icon: 'add-outline',
          isAlone: true,
        },
        { press: 'add', text: 'Neue Bohne', icon: 'add-outline' },
      ],
    });
    expect(inBrew()).toEqual(['kenya']);
  });

  it('leaves the brew as it is where the sheet was closed, or the same bean was tapped', async () => {
    hold();
    brew.editor.type('grind_weight', '18,5');
    answers = [undefined, { uuids: ['brazil'] }];

    await chooseBean();
    await chooseBean();

    expect(inBrew()).toEqual(['brazil']);
    expect(brew.text('grind_weight')).toBe('18,5');
    expect(brew.state.entry().changed).toBeUndefined();
  });

  it('ends above the bar of a brew that runs', async () => {
    hold();
    const above = document.createElement('footer');

    await chooseBean({ above });

    expect(asked[0].above).toBe(above);
  });

  it('adds those that are tapped in the sheet of all, and leads on to the first of them', async () => {
    hold();
    brew.editor.type('grind_weight', '12');
    answers = [
      { uuids: ['brazil'], pressed: 'another' },
      (blend) => {
        expect(blend.beans()).toEqual([
          {
            name: 'brazil',
            roast: 3,
            facts: ['Dosis 12\u00a0g', '620 g · 12 Tage'],
          },
        ]);
        blend.add('kenya');
        expect(blend.inBrew()).toEqual(['brazil', 'kenya']);
        expect(blend.beans()[1].facts).toEqual(['620 g · 12 Tage']);
        return undefined;
      },
    ];

    expect(await chooseBean()).toBeTrue();
    expect(said).toEqual(['kenya ist dabei']);
    expect(inBrew()).toEqual(['brazil', 'kenya']);
    expect(leadTo).toHaveBeenCalledTimes(1);
  });

  it('takes one out of several, which is said', async () => {
    hold();
    brew.editor.addBean('kenya');
    answers = [
      (blend) => {
        blend.remove(1);
        return undefined;
      },
    ];

    expect(await chooseBean({ bean: 1 })).toBeFalse();
    expect(presses(asked[0])).toEqual(['add', 'done']);
    expect(said).toEqual(['kenya entfernt']);
    expect(inBrew()).toEqual(['brazil']);
    expect(leadTo).not.toHaveBeenCalled();
  });

  it('asks what takes the place of one, and can be undone wherever that is', async () => {
    hold();
    brew.editor.addBean('kenya');
    brew.editor.type('grind_weight', '16', 0);
    brew.editor.type('grind_weight', '6', 1);
    const swaps = { uuids: [], pressed: swapKey(1) };
    answers = [
      swaps,
      // Back to all of them.
      { uuids: [], pressed: 'back' },
      swaps,
      undefined,
      swaps,
      { uuids: ['sidamo'] },
    ];

    await chooseBean();

    expect(asked.length).toBe(6);
    const { title, lead, excluded } = asked[1].inputs;
    expect(title).toBe('Bohne tauschen');
    expect(sentenceText(lead)).toBe('Statt kenya. Die Mengen bleiben stehen.');
    expect(excluded).toEqual(['brazil', 'kenya']);
    expect(inBrew()).toEqual(['brazil', 'sidamo']);
    expect(doses()).toEqual([16, 6]);

    brew.editor.undoChoice();
    expect(inBrew()).toEqual(['brazil', 'kenya']);
    expect(doses()).toEqual([16, 6]);
  });

  it('offers no other bean where every one is in the brew', async () => {
    hold();
    brew.editor.addBean('kenya');
    brew.editor.removeBean(1);
    await chooseBean();
    expect(presses(asked[0])).toEqual(['another', 'add']);
  });

  it('has the archive for a brew that is stored', async () => {
    hold({
      by: 'edit',
      brew: brewAt(5, {
        bean: 'brazil',
        method_of_preparation: 'espresso',
      }) as unknown as IBrew,
    });

    await chooseBean();
    await chooseAnother();

    expect(asked.map(({ inputs }) => inputs.showFinished)).toEqual([
      true,
      true,
    ]);
  });

  it('opens with all of them from the form as well', async () => {
    hold();
    const above = document.createElement('footer');
    await chooseAnother({ above });

    expect(asked[0].above).toBe(above);
    expect(asked[0].inputs.blend.inBrew()).toEqual(['brazil']);
  });
});
