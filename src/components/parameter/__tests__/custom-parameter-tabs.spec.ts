import { Injector, runInInjectionContext, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { BrewOrderEntry } from '../../../stores/brews/brew-field-rows-rules';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { BackupCommands } from '../../../stores/settings/backup-commands';
import { BrewParameterSwitchesComponent } from '../brew-parameter-switches/brew-parameter-switches.component';
import {
  CustomParameterEditor,
  METHOD_FIELDS_DIALOG,
} from '../custom-parameter-editor';
import { DefaultCustomParameterComponent } from '../default-custom-parameter/default-custom-parameter.component';
import { ListViewCustomParameterComponent } from '../list-view-custom-parameter/list-view-custom-parameter.component';
import { ManageCustomParameterComponent } from '../manage-custom-parameter/manage-custom-parameter.component';
import { RepeatCustomParameterComponent } from '../repeat-custom-parameter/repeat-custom-parameter.component';
import { SortCustomParameterComponent } from '../sort-custom-parameter/sort-custom-parameter.component';

interface SortTab {
  entries(): BrewOrderEntry[];
  move(move: { from: number; to: number }): Promise<void>;
}

const TABS: [string, Type<unknown>, string][] = [
  ['manage', ManageCustomParameterComponent, 'manage_parameters'],
  [
    'default',
    DefaultCustomParameterComponent,
    'default_last_coffee_parameters',
  ],
  [
    'list view',
    ListViewCustomParameterComponent,
    'visible_list_view_parameters',
  ],
  ['repeat', RepeatCustomParameterComponent, 'repeat_coffee_parameters'],
];

describe('the custom parameter tabs of a method', () => {
  let saveCustomParameters: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let backupBeforeFirstFlatBrewOrder: jasmine.Spy;

  beforeEach(() => {
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    backupBeforeFirstFlatBrewOrder = jasmine
      .createSpy('backupBeforeFirstFlatBrewOrder')
      .and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: BackupCommands,
          useValue: { backupBeforeFirstFlatBrewOrder },
        },
      ],
    });
  });

  function render<T>(tab: Type<T>, data: Preparation): ComponentFixture<T> {
    const fixture = TestBed.createComponent(tab);
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    return fixture;
  }

  function create<T>(tab: Type<T>, data: Preparation): T {
    return render(tab, data).componentInstance;
  }

  /** The switches of the fields a tab shows. */
  function switchesOf(
    tab: Type<unknown>,
    data: Preparation,
  ): BrewParameterSwitchesComponent {
    return render(tab, data).debugElement.query(
      By.directive(BrewParameterSwitchesComponent),
    ).componentInstance as BrewParameterSwitchesComponent;
  }

  /** A method that presets and repeats, so these tabs show their fields. */
  function method(): Preparation {
    const preparation = new Preparation();
    preparation.manage_parameters.set_last_coffee_brew = true;
    preparation.repeat_coffee_parameters.repeat_coffee_active = true;
    return preparation;
  }

  for (const [name, tab, section] of TABS) {
    describe(`, the ${name} tab,`, () => {
      it('switch a parameter in the copy and store the copy', () => {
        const preparation = method();

        switchesOf(tab, preparation).toggle('grind_size', false);

        expect(
          (
            preparation[section as 'manage_parameters'] as {
              grind_size: boolean;
            }
          ).grind_size,
        ).toBeFalse();
        expect(saveCustomParameters).toHaveBeenCalledOnceWith(preparation);
      });

      it('report once when the copy could not be stored', async () => {
        saveCustomParameters.and.resolveTo(false);

        switchesOf(tab, method()).toggle('grind_size', false);
        await saveCustomParameters.calls.mostRecent().returnValue;
        await Promise.resolve();

        expect(showMessage).toHaveBeenCalledOnceWith(
          'STORAGE_SAVE_FAILED',
          undefined,
          undefined,
          true,
        );
      });
    });
  }

  it('fix the brew quantity of an espresso', () => {
    const espresso = method();
    espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    const filter = method();
    filter.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;

    const fixed = (data: Preparation) =>
      (
        switchesOf(ManageCustomParameterComponent, data) as unknown as {
          shown(): { key: string; disabled: boolean }[];
        }
      )
        .shown()
        .find((row) => row.key === 'brew_quantity').disabled;

    expect(fixed(espresso)).toBeTrue();
    expect(fixed(filter)).toBeFalse();
  });

  it('list the fields of every tab in the order of the form, without sections', () => {
    const preparation = method();
    preparation.brew_order.fields = ['note', 'grind_size'];
    Object.assign(preparation.brew_order.after, { note: 0 });
    Object.assign(preparation.brew_order.before, { grind_size: 0 });

    for (const [name, tab] of TABS) {
      const element = render(tab, preparation).nativeElement as HTMLElement;
      const labels = [...element.querySelectorAll('ion-checkbox .ion-label')]
        .map((label) => label.textContent.trim())
        .filter((label) => label.startsWith('BREW_DATA_'));

      expect(labels.slice(0, 2))
        .withContext(name)
        .toEqual(['BREW_DATA_NOTES', 'BREW_DATA_GRIND_SIZE']);
      // No headings of the former sections; the list view keeps the one of
      // its bean settings.
      expect(
        [...element.querySelectorAll('[role=heading]')].map((heading) =>
          heading.textContent.trim(),
        ),
      )
        .withContext(name)
        .toEqual(
          name === 'list view' ? ['BEAN_BREW_LIST_VIEW_PARAMETERS'] : [],
        );
    }
  });

  it('offer a method to repeat its parameters', () => {
    const fixture = TestBed.createComponent(RepeatCustomParameterComponent);
    fixture.componentRef.setInput('data', new Preparation());
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'CUSTOM_REPEAT_PARAMETERS_DESCRIPTION',
    );
  });

  it('back up once, then move a field across the former sections in the copy and store it', async () => {
    const preparation = new Preparation();
    const tab = create(
      SortCustomParameterComponent,
      preparation,
    ) as unknown as SortTab;
    expect(tab.entries().length).toBe(26);

    // The brew time to the top, before all fields of the bean.
    await tab.move({ from: 14, to: 0 });

    expect(backupBeforeFirstFlatBrewOrder).toHaveBeenCalledTimes(1);
    expect(preparation.brew_order.fields.slice(0, 2)).toEqual([
      'brew_time',
      'bean_type',
    ]);
    expect(preparation.brew_order.while).toEqual({
      brew_time: 1,
      brew_temperature_time: 2,
      coffee_blooming_time: 3,
      coffee_first_drip_time: 4,
    });
    expect(tab.entries()[0].key).toBe('brew_time');
    expect(saveCustomParameters).toHaveBeenCalledOnceWith(preparation);

    await tab.move({ from: 0, to: 1 });
    expect(backupBeforeFirstFlatBrewOrder).toHaveBeenCalledTimes(1);
    expect(preparation.brew_order.fields.slice(0, 2)).toEqual([
      'bean_type',
      'brew_time',
    ]);
  });

  it('write nothing and say so when the backup before the first move fails', async () => {
    backupBeforeFirstFlatBrewOrder.and.resolveTo(false);
    const preparation = new Preparation();
    const parts = structuredClone({ ...preparation.brew_order });
    const tab = create(
      SortCustomParameterComponent,
      preparation,
    ) as unknown as SortTab;

    await tab.move({ from: 14, to: 0 });

    expect(saveCustomParameters).not.toHaveBeenCalled();
    expect({ ...preparation.brew_order }).toEqual(parts);
    expect(preparation.brew_order.fields).toBeUndefined();
    expect(tab.entries()[0].key).toBe('bean_type');
    expect(showMessage).toHaveBeenCalledOnceWith(
      'BREW_ORDER_BACKUP_FAILED',
      'CARE',
      undefined,
      true,
    );
  });

  it('drop the moves queued with a failed backup, and try again with the next', async () => {
    backupBeforeFirstFlatBrewOrder.and.resolveTo(false);
    const tab = create(
      SortCustomParameterComponent,
      new Preparation(),
    ) as unknown as SortTab;

    // Three taps on "Down" while the first backup still runs.
    await Promise.all([
      tab.move({ from: 0, to: 1 }),
      tab.move({ from: 0, to: 1 }),
      tab.move({ from: 0, to: 1 }),
    ]);

    expect(backupBeforeFirstFlatBrewOrder).toHaveBeenCalledTimes(1);
    expect(showMessage).toHaveBeenCalledTimes(1);
    expect(saveCustomParameters).not.toHaveBeenCalled();

    backupBeforeFirstFlatBrewOrder.and.resolveTo(true);
    await tab.move({ from: 0, to: 1 });

    expect(backupBeforeFirstFlatBrewOrder).toHaveBeenCalledTimes(2);
    expect(saveCustomParameters).toHaveBeenCalledTimes(1);
  });

  it('leave it to the backup whether one is due, once per tab', async () => {
    const tab = () =>
      create(
        SortCustomParameterComponent,
        new Preparation(),
      ) as unknown as SortTab;

    await tab().move({ from: 0, to: 1 });
    // Another method, in a tab of its own.
    await tab().move({ from: 0, to: 1 });

    expect(backupBeforeFirstFlatBrewOrder).toHaveBeenCalledTimes(2);
    expect(saveCustomParameters).toHaveBeenCalledTimes(2);
  });

  it('need the editor of the settings page for the settings', () => {
    const editor = TestBed.runInInjectionContext(
      () => new CustomParameterEditor(),
    );

    expect(() =>
      editor.toggle(new Settings(), 'manage_parameters', 'grind_size', true),
    ).toThrowError(/provides their editor/);
  });

  it('keep the changes to a method being added in its copy, which its form stores', async () => {
    const adding = method();
    const injector = Injector.create({
      providers: [
        {
          provide: METHOD_FIELDS_DIALOG,
          useValue: { adding: signal(adding), adopt: () => undefined },
        },
      ],
      parent: TestBed.inject(Injector),
    });
    const editor = runInInjectionContext(
      injector,
      () => new CustomParameterEditor(),
    );

    expect(
      await editor.toggle(adding, 'manage_parameters', 'grind_size', false),
    ).toBeTrue();
    expect(adding.manage_parameters.grind_size).toBeFalse();
    expect(saveCustomParameters).not.toHaveBeenCalled();
  });
});
