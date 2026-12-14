import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import de from '../../../assets/i18n/de.json';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { CardLevel } from '../../../stores/core/card-level-rules';
import {
  ChoiceSheetComponent,
  CHOSEN_ROLE,
  LINK_ROLE,
} from '../../ui/choice-sheet/choice-sheet.component';
import { CardLevelSheet, injectCardLevelSheet } from '../card-level-sheet';

const KEY = 'CARD_LEVEL_BREWS';

const NAMES: Readonly<Record<CardLevel, readonly string[]>> = {
  compact: ['Bewertung'],
  standard: ['Bewertung', 'Dosis', 'Menge', 'Zeit'],
  detailed: ['Bewertung', 'Dosis', 'Menge', 'Zeit', 'TDS'],
};

describe('injectCardLevelSheet', () => {
  let answer: { data?: unknown; role?: string };
  let create: jasmine.Spy;
  let announce: jasmine.Spy;
  let navigate: jasmine.Spy;
  let button: HTMLButtonElement;

  function sheet(hintFrame?: string): CardLevelSheet {
    return TestBed.runInInjectionContext(() =>
      injectCardLevelSheet('BREWS', {
        link: { label: 'CARD_LEVEL_EDIT', hint: 'CARD_LEVEL_EDIT_BREWS' },
        url: '/home/profile/fields/template',
        hintFrame,
      }),
    );
  }

  /** Opens the sheet from the icon inside the button, as a tap does. */
  function open(view: CardLevelSheet): Promise<void> {
    const icon = document.createElement('span');
    button.append(icon);
    const event = new Event('click');
    Object.defineProperty(event, 'target', { value: icon });
    return view.open((level) => NAMES[level], event);
  }

  function hints(): string[] {
    const { componentProps } = create.calls.mostRecent().args[0] as {
      componentProps: { options: { hint: string }[] };
    };
    return componentProps.options.map((option) => option.hint);
  }

  beforeEach(() => {
    localStorage.removeItem(KEY);
    answer = {};
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(answer),
      }),
    );
    announce = jasmine.createSpy('announce');
    navigate = jasmine.createSpy('navigateByUrl').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { create } },
        { provide: Announcer, useValue: { announce } },
        { provide: Router, useValue: { navigateByUrl: navigate } },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    button = document.createElement('button');
    document.body.append(button);
  });

  afterEach(() => {
    button.remove();
    localStorage.removeItem(KEY);
  });

  it('names its button after the view, standard on a device that chose none', () => {
    const view = sheet();
    expect(view.level()).toBe('standard');
    expect(view.label()).toBe('Ansicht: Standard');
  });

  it('offers the three views, each with what a card shows, and the row to edit them', async () => {
    await open(sheet());

    const { component, componentProps } = create.calls.mostRecent().args[0] as {
      component: unknown;
      componentProps: Record<string, unknown>;
    };
    expect(component).toBe(ChoiceSheetComponent);
    expect(componentProps['title']).toBe('Ansicht');
    expect(componentProps['value']).toBe('standard');
    expect(componentProps['options']).toEqual([
      {
        value: 'compact',
        label: 'CARD_LEVEL_COMPACT',
        hint: 'Kopf und Bewertung',
      },
      {
        value: 'standard',
        label: 'CARD_LEVEL_STANDARD',
        hint: '4 Werte: Bewertung, Dosis, Menge …',
      },
      {
        value: 'detailed',
        label: 'CARD_LEVEL_DETAILED',
        hint: 'Alle 5 gewählten Werte',
      },
    ]);
    expect(componentProps['link']).toEqual({
      label: 'CARD_LEVEL_EDIT',
      hint: 'CARD_LEVEL_EDIT_BREWS',
    });
  });

  it('frames the lines when they name the values of the template', async () => {
    await open(sheet('CARD_LEVEL_TEMPLATE_HINT'));
    expect(hints()[1]).toBe('Vorlage · 4 Werte: Bewertung, Dosis, Menge …');
  });

  it('shows the chosen view, keeps it on this device and focuses the button, which names it', async () => {
    answer = { data: 'compact', role: CHOSEN_ROLE };
    const view = sheet();
    await open(view);

    expect(view.level()).toBe('compact');
    expect(sheet().level()).toBe('compact');
    expect(document.activeElement).toBe(button);
    expect(view.label()).toBe('Ansicht: Kompakt');
    // The name of the focused button says it; no second announcement.
    expect(announce).not.toHaveBeenCalled();
  });

  it('keeps the view when the sheet closes without a choice, with the focus back on the button', async () => {
    answer = { role: 'backdrop' };
    const view = sheet();
    await open(view);

    expect(view.level()).toBe('standard');
    expect(document.activeElement).toBe(button);
    expect(announce).not.toHaveBeenCalled();
  });

  it('leads to the page of the views from its row', async () => {
    answer = { role: LINK_ROLE };
    const view = sheet();
    await open(view);

    expect(navigate).toHaveBeenCalledOnceWith('/home/profile/fields/template');
    expect(view.level()).toBe('standard');
  });
});
