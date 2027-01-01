import {
  Component,
  provideZonelessChangeDetection,
  signal,
  WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BrewMenu } from '../../../../app/brew/brew-menu';
import de from '../../../../assets/i18n/de.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { BrewCardLevelsComponent } from '../../brew-card-levels/brew-card-levels.component';
import { BrewFieldListComponent } from '../../brew-field-list/brew-field-list.component';
import { BrewPrefillTableComponent } from '../../brew-prefill-table/brew-prefill-table.component';
import { CustomParameters } from '../../custom-parameter-editor';
import {
  BrewFieldsEditorComponent,
  FieldsTab,
} from '../brew-fields-editor.component';

@Component({
  imports: [BrewFieldsEditorComponent],
  template: `<app-brew-fields-editor
    [data]="data()"
    [(tab)]="tab"
    [follows]="follows()"
    (toTemplate)="asked = asked + 1"
  >
    <p class="added">added</p>
  </app-brew-fields-editor>`,
})
class HostComponent {
  public readonly data = signal<CustomParameters>(method());
  public readonly tab = signal<FieldsTab>('form');
  public readonly follows = signal(false);
  public asked = 0;
}

function method(name = 'V60', own = true): Preparation {
  const preparation = new Preparation();
  preparation.name = name;
  preparation.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
  preparation.use_custom_parameters = own;
  return preparation;
}

describe('BrewFieldsEditorComponent', () => {
  let entries: WritableSignal<Preparation[]>;
  let settings: WritableSignal<Settings>;
  let announce: jasmine.Spy;
  let fixture: ComponentFixture<HostComponent>;
  let element: HTMLElement;

  beforeEach(async () => {
    entries = signal([]);
    settings = signal(new Settings());
    announce = jasmine.createSpy('announce');
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: {} },
        {
          provide: PreparationCommands,
          useValue: { saveCustomParameters: () => Promise.resolve(true) },
        },
        { provide: UIAlert, useValue: {} },
        { provide: UIToast, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        { provide: PreparationStore, useValue: { entries } },
        { provide: BrewMenu, useValue: {} },
        { provide: SettingsStore, useValue: { settings } },
        { provide: Announcer, useValue: { announce } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(false), tablet: signal(false) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', de);
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  });

  const shown = (type: unknown) =>
    fixture.debugElement.query(By.directive(type as never)) !== null;
  const seen = (selector: string) =>
    element.querySelector(`${selector} span:not(.unseen)`)?.textContent?.trim();
  const line = () =>
    [...element.querySelectorAll('p.lines .part')].map((part) =>
      part.textContent?.replace(/[\s\u00a0]*·,?$/, '').trim(),
    );

  it('has names of its own in every tab while the template is open over a method', async () => {
    const over = TestBed.createComponent(HostComponent);
    over.componentInstance.data.set(settings());
    document.body.append(element, over.nativeElement as HTMLElement);
    for (const tab of ['form', 'prefill', 'card'] as const) {
      for (const page of [fixture, over]) {
        page.componentInstance.tab.set(tab);
        await page.whenStable();
      }
      const ids = [
        ...document.querySelectorAll<HTMLElement>(
          'app-brew-fields-editor [id]',
        ),
      ].map(({ id }) => id);

      expect(ids.filter((id, index) => ids.indexOf(id) !== index))
        .withContext(tab)
        .toEqual([]);
    }
    over.destroy();
    element.remove();
  });

  it('has the form, what fills itself in and the card in three tabs, each with what the host adds', async () => {
    const tabs = () => [
      ...element.querySelectorAll<HTMLElement>('app-detail-head [role=radio]'),
    ];
    expect(tabs().map((tab) => tab.textContent?.trim())).toEqual([
      'Formular',
      'Vorbelegung',
      'Karte',
    ]);
    for (const [index, part, heading] of [
      [0, BrewFieldListComponent, 'Was hältst du fest?'],
      [1, BrewPrefillTableComponent, 'Was füllt sich von selbst?'],
      [2, BrewCardLevelsComponent, 'Was zeigt die Karte?'],
    ] as const) {
      tabs()[index].click();
      await fixture.whenStable();

      expect(shown(part)).withContext(heading).toBeTrue();
      expect(element.querySelector('.tab h2')?.textContent?.trim()).toMatch(
        new RegExp(`^${heading.replace('?', '\\?')}`),
      );
      expect(element.querySelector('.tab > .added')).not.toBeNull();
    }
    expect(fixture.componentInstance.tab()).toBe('card');
  });

  it('says whose fields these are', async () => {
    expect(element.querySelector('h2')?.textContent?.trim()).toBe('V60');
    expect(line()).toEqual(['Handfilter', 'Eigene Felder']);

    fixture.componentInstance.follows.set(true);
    await fixture.whenStable();
    expect(line()).toEqual(['Handfilter', 'Wie Vorlage']);
  });

  it('says of the template whom it applies to, by name up to two', async () => {
    fixture.componentInstance.data.set(new Settings());
    const names = ['V60', 'AeroPress', 'Chemex'];
    for (const [count, said] of [
      [0, 'gilt für keine Zubereitung'],
      [2, 'gilt für AeroPress und V60'],
      [3, 'gilt für 3 Zubereitungen'],
    ] as const) {
      entries.set([
        method('Kalita'),
        ...names.slice(0, count).map((name) => method(name, false)),
      ]);
      await fixture.whenStable();
      expect(line()).toEqual([said]);
    }
  });

  it('calls a method without a name by its type where the template says whom it applies to', async () => {
    const unnamed = method('', false);
    unnamed.type = PREPARATION_TYPES.V60;
    fixture.componentInstance.data.set(new Settings());
    entries.set([unnamed, method('Kalita', false)]);
    await fixture.whenStable();

    expect(line()).toEqual(['gilt für V60 und Kalita']);
  });

  it('says how many values a new brew takes over, and announces only a change of that', async () => {
    expect(seen('.takes')).toBe('Eine neue Brühung beginnt leer.');
    expect(announce).not.toHaveBeenCalled();

    const starting = new Settings();
    starting.manage_parameters.set_last_coffee_brew = true;
    settings.set(starting);
    await fixture.whenStable();

    const sentence = seen('.takes');
    expect(sentence).toMatch(
      /^Eine neue Brühung übernimmt \d+ Werte der letzten\.$/,
    );
    expect(announce).toHaveBeenCalledOnceWith(
      sentence,
      'polite',
      'fields-takes',
    );

    fixture.componentInstance.tab.set('prefill');
    await fixture.whenStable();
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('notes that a change takes own fields, in the same place once it has', async () => {
    expect(element.querySelector('app-note-card')).toBeNull();
    fixture.componentInstance.follows.set(true);
    await fixture.whenStable();
    const note = element.querySelector<HTMLElement>('.follows');
    const height = note.offsetHeight;
    expect(seen('.follows')).toBe(
      'Eine Änderung legt eigene Felder für V60 an.',
    );
    element.querySelector<HTMLElement>('.to-template').click();
    expect(fixture.componentInstance.asked).toBe(1);

    fixture.componentInstance.follows.set(false);
    await fixture.whenStable();
    expect(seen('.follows')).toBe('V60 hat jetzt eigene Felder.');
    expect(note.offsetHeight).toBe(height);
  });
});
