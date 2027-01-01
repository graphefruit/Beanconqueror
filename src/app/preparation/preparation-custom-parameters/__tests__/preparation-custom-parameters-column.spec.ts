import {
  ChangeDetectionStrategy,
  Component,
  inject,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { BrewMenu } from '../../../../app/brew/brew-menu';
import en from '../../../../assets/i18n/en.json';
import { Preparation } from '../../../../classes/preparation/preparation';
import { Settings } from '../../../../classes/settings/settings';
import { BrewFieldListComponent } from '../../../../components/parameter/brew-field-list/brew-field-list.component';
import { FieldsTab } from '../../../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import { PREPARATION_STYLE_TYPE } from '../../../../enums/preparations/preparationStyleTypes';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { PreparationCommands } from '../../../../stores/preparations/preparation-commands';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { PreparationCustomParametersComponent } from '../preparation-custom-parameters.component';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PreparationCustomParametersComponent],
  template: `<app-preparation-custom-parameters
    [preparation]="preparations()[0]"
    pane="beside"
    paneTitle="pane"
    [tab]="tab()"
  />`,
})
class ColumnComponent {
  protected readonly preparations = inject(PreparationStore).entries;
  public readonly tab = signal<FieldsTab>('form');
}

/** The column stays while the same method or the template is changed on another page. */
describe('the fields of a method in a column, and another page that changes them', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<ColumnComponent>;
  let element: HTMLElement;
  let settings: ReturnType<typeof signal<Settings>>;
  let undo: (undone: boolean) => void;

  const stored = () => db.entries<IPreparation>('PREPARATION')[0];
  const commands = () => TestBed.inject(PreparationCommands);
  const head = () => element.querySelector('p.lines')?.textContent;
  const list = () =>
    fixture.debugElement.query(By.directive(BrewFieldListComponent))
      .componentInstance as BrewFieldListComponent;
  const inForm = (key: string) =>
    list()
      .rows()
      .find((row) => row.key === key)?.inForm;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };

  async function render(change?: (method: IPreparation) => void) {
    const method = new Preparation();
    method.name = 'V60';
    method.config.uuid = 'v60';
    method.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;
    method.use_custom_parameters = false;
    method.manage_parameters.tds = false;
    const plain = JSON.parse(JSON.stringify(method)) as IPreparation;
    change?.(plain);
    db.values.set('PREPARATION', [plain]);
    await TestBed.inject(UIPreparationStorage).initializeStorage();
    TestBed.inject(PreparationStore);
    await Promise.resolve();
    fixture = TestBed.createComponent(ColumnComponent);
    element = fixture.nativeElement as HTMLElement;
    await settle();
  }

  beforeEach(() => {
    db = new MemoryDatabase();
    settings = signal(new Settings());
    settings().manage_parameters.tds = true;
    TestBed.configureTestingModule({
      imports: [ColumnComponent],
      providers: [
        ...db.providers(),
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: {} },
        {
          provide: BrewUsageStore,
          useValue: { byPreparation: signal(new Map()) },
        },
        { provide: BrewMenu, useValue: {} },
        { provide: Announcer, useValue: { announce: () => undefined } },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        {
          provide: UIToast,
          useValue: {
            showUndoToast: () =>
              new Promise<boolean>((resolve) => (undo = resolve)),
            announceUndone: () => undefined,
          },
        },
        { provide: UISettingsStorage, useValue: {} },
        { provide: SettingsStore, useValue: { settings } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: TabletLayoutService,
          useValue: { split: signal(true), tablet: signal(true) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  it('shows own fields that were stored elsewhere, and its next switch changes only itself', async () => {
    await render();
    expect(head()).toContain(en.CARD_VIEWS_AS_TEMPLATE);
    expect(inForm('tds')).toBeTrue();

    await commands().saveCustomParameters('v60', {
      use_custom_parameters: true,
      manage_parameters: { tds: false, mill: false },
    });
    await settle();
    expect(head()).toContain(en.CARD_VIEWS_OWN);
    expect(inForm('tds')).toBeFalse();

    await list().switchInForm('rating', false);
    await settle();
    expect(stored().manage_parameters.rating).toBeFalse();
    expect(stored().manage_parameters.tds).toBeFalse();
    expect(stored().manage_parameters.mill).toBeFalse();
  });

  it('keeps own fields that are stored while its first change is on its way', async () => {
    await render();

    const elsewhere = commands().saveCustomParameters('v60', {
      use_custom_parameters: true,
      manage_parameters: { tds: false, mill: false },
    });
    await Promise.all([elsewhere, list().switchInForm('rating', false)]);
    await settle();

    expect(stored().manage_parameters.rating).toBeFalse();
    expect(stored().manage_parameters.tds).toBeFalse();
    expect(stored().manage_parameters.mill).toBeFalse();
    expect(inForm('mill')).toBeFalse();
  });

  it('follows the template again with "Undo" without writing over own fields that came from elsewhere since', async () => {
    await render();
    await list().switchInForm('rating', false);
    await settle();
    await commands().saveCustomParameters('v60', {
      manage_parameters: { mill: false },
    });
    await settle();

    undo(true);
    await settle();

    expect(stored().use_custom_parameters).toBeFalse();
    expect(stored().manage_parameters.mill).toBeFalse();
    expect(head()).toContain(en.CARD_VIEWS_AS_TEMPLATE);
  });

  it('gives the hidden own fields back with "Undo" where nothing else changed', async () => {
    await render();
    await list().switchInForm('rating', false);
    await settle();
    expect(stored().manage_parameters.tds).toBeTrue();
    expect(head()).toContain(en.CARD_VIEWS_OWN);

    undo(true);
    await settle();

    expect(stored().use_custom_parameters).toBeFalse();
    expect(stored().manage_parameters.tds).toBeFalse();
    expect(stored().manage_parameters.rating).toBeTrue();
  });

  it('shows what was changed in the template, and takes that with its first change', async () => {
    await render();
    const changed = new Settings();
    changed.manage_parameters.tds = false;
    settings.set(changed);
    await settle();
    expect(inForm('tds')).toBeFalse();

    await list().switchInForm('rating', false);
    await settle();
    expect(stored().manage_parameters.tds).toBeFalse();
  });

  it('shows the new name of a method that was renamed elsewhere', async () => {
    await render();
    const renamed = { ...stored(), name: 'V60 glass' };
    await commands().edit(renamed);
    await settle();

    expect(
      element.querySelector('ion-content h2, [id=pane]')?.textContent,
    ).toContain('V60 glass');
  });

  it('opens every tab of a method whose stored sets are empty, and switches in them', async () => {
    await render((method) => {
      method.use_custom_parameters = true;
      Object.assign(method, {
        manage_parameters: null,
        default_last_coffee_parameters: null,
        visible_list_view_parameters: null,
        repeat_coffee_parameters: null,
      });
    });
    for (const tab of ['prefill', 'card', 'form'] as const) {
      fixture.componentInstance.tab.set(tab);
      await settle();
      expect(
        element
          .querySelector('[role=radio][aria-checked=true]')
          ?.textContent?.trim(),
      ).toBe(en[`FIELDS_TAB_${tab.toUpperCase()}` as 'FIELDS_TAB_FORM']);
    }
    expect(inForm('rating')).toBeFalse();
    await list().switchInForm('rating', true);
    await settle();
    expect(stored().manage_parameters.rating).toBeTrue();
  });
});
