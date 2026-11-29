import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateModule } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { PreparationCommands } from '../../../stores/preparations/preparation-commands';
import { BrewOrderEntry } from '../brew-order';
import { CustomParameterEditor } from '../custom-parameter-editor';
import { DefaultCustomParameterComponent } from '../default-custom-parameter/default-custom-parameter.component';
import { ListViewCustomParameterComponent } from '../list-view-custom-parameter/list-view-custom-parameter.component';
import { ManageCustomParameterComponent } from '../manage-custom-parameter/manage-custom-parameter.component';
import { RepeatCustomParameterComponent } from '../repeat-custom-parameter/repeat-custom-parameter.component';
import { SortCustomParameterComponent } from '../sort-custom-parameter/sort-custom-parameter.component';

interface CheckboxTab {
  toggle(section: string, key: string, value: boolean): void;
  brewQuantityDisabled?: () => boolean;
}

interface SortTab {
  orders(): Record<'before' | 'while' | 'after', BrewOrderEntry[]>;
  move(move: { from: number; to: number }, phase: string): void;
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

  beforeEach(() => {
    saveCustomParameters = jasmine
      .createSpy('saveCustomParameters')
      .and.resolveTo(true);
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: PreparationCommands, useValue: { saveCustomParameters } },
        { provide: UIAlert, useValue: { showMessage } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
  });

  function create<T>(tab: Type<T>, data: Preparation): T {
    const fixture = TestBed.createComponent(tab);
    fixture.componentRef.setInput('data', data);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  for (const [name, tab, section] of TABS) {
    describe(`, the ${name} tab,`, () => {
      it('switch a parameter in the copy and store the copy', () => {
        const preparation = new Preparation();

        (create(tab, preparation) as CheckboxTab).toggle(
          section,
          'grind_size',
          false,
        );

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

        (create(tab, new Preparation()) as CheckboxTab).toggle(
          section,
          'grind_size',
          false,
        );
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
    const espresso = new Preparation();
    espresso.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
    const filter = new Preparation();
    filter.style_type = PREPARATION_STYLE_TYPE.POUR_OVER;

    const tab = (data: Preparation) =>
      (
        create(ManageCustomParameterComponent, data) as unknown as CheckboxTab
      ).brewQuantityDisabled();

    expect(tab(espresso)).toBeTrue();
    expect(tab(filter)).toBeFalse();
  });

  it('offer a method to repeat its parameters', () => {
    const fixture = TestBed.createComponent(RepeatCustomParameterComponent);
    fixture.componentRef.setInput('data', new Preparation());
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'CUSTOM_REPEAT_PARAMETERS_DESCRIPTION',
    );
  });

  it('move a field in the copy, show it moved and store the copy', () => {
    const preparation = new Preparation();
    const tab = create(
      SortCustomParameterComponent,
      preparation,
    ) as unknown as SortTab;

    tab.move({ from: 0, to: 1 }, 'while');

    expect(preparation.brew_order.while).toEqual({
      brew_temperature_time: 1,
      brew_time: 0,
      coffee_blooming_time: 2,
      coffee_first_drip_time: 3,
    });
    expect(tab.orders().while[0].key).toBe('brew_time');
    expect(saveCustomParameters).toHaveBeenCalledOnceWith(preparation);
  });

  it('need the editor of the settings page for the settings', () => {
    const editor = TestBed.runInInjectionContext(
      () => new CustomParameterEditor(),
    );

    expect(() =>
      editor.toggle(new Settings(), 'manage_parameters', 'grind_size', true),
    ).toThrowError(/provides their editor/);
  });
});
