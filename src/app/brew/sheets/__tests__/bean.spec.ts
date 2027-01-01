import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import german from '../../../../assets/i18n/de.json';
import type { IBrew } from '../../../../interfaces/brew/iBrew';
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
import {
  HeldBrew,
  provideQuietChoices,
} from '../../brew-form/__tests__/held-brew';
import { FormFocus } from '../../brew-form/form-focus';
import { open as openAnotherBean } from '../another-bean';
import { open as openBean } from '../bean';
import type { SheetAsked } from '../sheet-opener';

describe('the beans of a brew in their sheet', () => {
  const BEANS = [bean('brazil'), bean('kenya'), bean('sidamo', true)];
  let asked: { inputs: ChooserInputs['bean']; above?: HTMLElement }[];
  /** What somebody answers, one sheet after the other. */
  let answers: (EntityChoice | undefined)[];
  let brew: HeldBrew;
  const page = document.createElement('div');
  const leadTo = jasmine.createSpy('leadTo');

  function hold(way: BrewWay = { by: 'bean', bean: 'brazil' }): void {
    asked = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideQuietChoices(),
        { provide: ElementRef, useValue: new ElementRef(page) },
        { provide: FormFocus, useValue: { leadTo } },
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
              return Promise.resolve(answers.shift());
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

  it('asks for the bean of the brew, and for one more beside it', async () => {
    hold();
    answers = [{ uuids: ['kenya'] }];

    await chooseBean();

    expect(asked[0].inputs).toEqual({
      selectedValues: ['brazil'],
      excluded: [],
      showFinished: false,
      title: 'Bohne wählen',
      keys: [
        {
          press: 'another',
          text: 'Weitere Bohne',
          said: 'Weitere Bohne in dieser Brühung verwenden',
          icon: 'add-outline',
        },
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

  it('adds one more by the key at its foot, from the others', async () => {
    hold();
    answers = [{ uuids: ['brazil'], pressed: 'another' }, { uuids: ['kenya'] }];

    await chooseBean();

    expect(asked[1].inputs).toEqual({
      selectedValues: [],
      excluded: ['brazil'],
      showFinished: false,
      title: 'Weitere Bohne',
    });
    expect(inBrew()).toEqual(['brazil', 'kenya']);
  });

  it('asks for one of several by its number, and can take it out', async () => {
    hold();
    brew.editor.addBean('kenya');
    answers = [{ uuids: ['kenya'], pressed: 'remove' }];

    await chooseBean({ bean: 1 });

    const [{ inputs }] = asked;
    expect(inputs.title).toBe('Bohne 2 wählen');
    expect(inputs.selectedValues).toEqual(['kenya']);
    expect(inputs.excluded).toEqual(['brazil']);
    expect(inputs.keys).toEqual([
      {
        press: 'remove',
        text: 'Entfernen',
        said: 'Diese Bohne entfernen (kenya)',
      },
    ]);
    expect(inBrew()).toEqual(['brazil']);
  });

  it('puts another bean in the place of one of several', async () => {
    hold();
    brew.editor.addBean('kenya');
    answers = [{ uuids: ['sidamo'] }];

    await chooseBean({ bean: 1 });

    expect(inBrew()).toEqual(['brazil', 'sidamo']);
  });

  it('offers no other bean where every one is in the brew', async () => {
    hold();
    brew.editor.addBean('kenya');

    await chooseBean({ bean: 0 });

    expect(presses(asked[0])).toEqual(['remove']);
  });

  it('has the archive for a brew that is stored, and more to add from it', async () => {
    hold({
      by: 'edit',
      brew: brewAt(5, {
        bean: 'brazil',
        method_of_preparation: 'espresso',
      }) as unknown as IBrew,
    });
    brew.editor.addBean('kenya');

    await chooseBean();
    await chooseAnother();

    expect(asked.map(({ inputs }) => inputs.showFinished)).toEqual([
      true,
      true,
    ]);
    expect(presses(asked[0])).toEqual(['remove', 'another']);
  });

  it('adds one more from the form as well', async () => {
    hold();
    answers = [{ uuids: ['kenya'] }, undefined];
    const above = document.createElement('footer');

    await chooseAnother({ above });
    await chooseAnother();

    expect(asked[0].above).toBe(above);
    expect(asked[1].inputs.excluded).toEqual(['brazil', 'kenya']);
    expect(inBrew()).toEqual(['brazil', 'kenya']);
  });
});
