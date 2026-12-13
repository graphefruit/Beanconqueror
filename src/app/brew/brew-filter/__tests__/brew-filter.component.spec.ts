import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Settings } from '../../../../classes/settings/settings';
import { IBrewPageFilter } from '../../../../interfaces/brew/iBrewPageFilter';
import { LIVE_REGION } from '../../../../services/a11y/live-region';
import { ScreenReaderState } from '../../../../services/a11y/screen-reader-state.service';
import { EventQueueService } from '../../../../services/queueService/queue-service.service';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIMillStorage } from '../../../../services/uiMillStorage';
import { UIPreparationStorage } from '../../../../services/uiPreparationStorage';
import { UISettingsStorage } from '../../../../services/uiSettingsStorage';
import { UIWaterStorage } from '../../../../services/uiWaterStorage';
import {
  brewReferences,
  bySegment,
  toListRows,
} from '../../../../stores/brews/brew-list-rules';
import { BrewListStore } from '../../../../stores/brews/brew-list.store';
import { PreparationStore } from '../../../../stores/preparations/preparation.store';
import { BrewFilterComponent } from '../brew-filter.component';

describe('BrewFilterComponent', () => {
  let settings: Settings;
  let dismiss: jasmine.Spy;
  let create: jasmine.Spy;
  let chosen: string[];
  let fixture: ComponentFixture<BrewFilterComponent>;
  let given: IBrewPageFilter;

  beforeEach(() => {
    settings = new Settings();
    settings.brew_rating = 5;
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    chosen = [];
    const rows = toListRows([
      {
        config: { uuid: 'a' },
        bean: 'bean',
        rating: 8,
        pressure_profile: 'Slayer',
      },
      { config: { uuid: 'b' }, bean: 'old', rating: 9, pressure_profile: '' },
    ]);
    const references = brewReferences(
      [
        { config: { uuid: 'bean' }, finished: false },
        { config: { uuid: 'old' }, finished: true },
      ],
      [],
      [],
    );
    // The selection dialog of the preparation methods hands back `chosen`.
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () =>
          Promise.resolve({
            data: { selected_values: chosen, selected_text: '' },
          }),
      }),
    );

    TestBed.configureTestingModule({
      imports: [BrewFilterComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss, create } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => settings },
        },
        {
          provide: BrewListStore,
          useValue: {
            rows: signal(rows),
            segments: signal(bySegment(rows, references)),
          },
        },
        {
          provide: PreparationStore,
          useValue: {
            entries: signal([
              { config: { uuid: 'v60' }, tools: [] },
              { config: { uuid: 'aero' }, tools: [{}] },
            ]),
          },
        },
        {
          provide: UIPreparationStorage,
          useValue: { getByUUID: () => ({ name: 'Method' }) },
        },
        { provide: UIBeanStorage, useValue: {} },
        { provide: UIMillStorage, useValue: {} },
        { provide: UIWaterStorage, useValue: {} },
        { provide: EventQueueService, useValue: { dispatch: () => undefined } },
        { provide: ScreenReaderState, useValue: { on: signal(false) } },
        { provide: LIVE_REGION, useValue: { announce: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function open(
    filter: Partial<IBrewPageFilter> = {},
    hideOptions?: { chart_data?: boolean },
  ): Promise<void> {
    given = { ...settings.GET_BREW_FILTER(), ...filter };
    fixture = TestBed.createComponent(BrewFilterComponent);
    fixture.componentRef.setInput('brew_filter', given);
    fixture.componentRef.setInput('segment', 'open');
    if (hideOptions) {
      fixture.componentRef.setInput('hide_options', hideOptions);
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function selectLabels(): string[] {
    return Array.from(
      element().querySelectorAll<HTMLElement & { label: string }>('ion-select'),
    ).map((select) => select.label);
  }

  function button(name: string): HTMLElement {
    return Array.from(
      element().querySelectorAll<HTMLElement>('ion-button'),
    ).find((each) => each.textContent.trim() === name);
  }

  async function choosePreparations(uuids: string[]): Promise<void> {
    chosen = uuids;
    element().querySelector<HTMLElement>('ion-select').click();
    // The selection dialog is awaited in two steps.
    for (let step = 0; step < 5; step++) {
      await Promise.resolve();
    }
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('shows the tools once a chosen method has some and drops chosen tools on a new choice', async () => {
    await open({ method_of_preparation_tools: ['tool'] });
    const tools = en.BREW_DATA_PREPARATION_METHOD_TOOL;
    expect(selectLabels()).not.toContain(tools);

    await choosePreparations(['aero']);

    // The current segment offers only methods that are not archived.
    expect(create).toHaveBeenCalledWith(
      jasmine.objectContaining({
        componentProps: jasmine.objectContaining({ showFinished: false }),
      }),
    );

    expect(selectLabels()).toContain(tools);
    expect(fixture.componentInstance.filter()).toEqual(
      jasmine.objectContaining({
        method_of_preparation: ['aero'],
        method_of_preparation_tools: [],
      }),
    );

    await choosePreparations(['v60']);
    expect(selectLabels()).not.toContain(tools);
  });

  it('asks for the accessories in their select, not for the method', async () => {
    await open({ method_of_preparation: ['aero'] });

    const select = Array.from(
      element().querySelectorAll<
        HTMLElement & { label: string; placeholder: string }
      >('ion-select'),
    ).find((each) => each.label === en.BREW_DATA_PREPARATION_METHOD_TOOL);
    expect(select?.placeholder).toBe(
      en.BREW.PLACE_HOLDER.BREW_DATA_PREPARATION_METHOD_TOOL,
    );
  });

  it('offers the pressure profiles and the rating up to the best current brew', async () => {
    await open();

    const profiles = Array.from(
      element().querySelectorAll('ion-select-option'),
    ).map((option) => option.textContent.trim());
    expect(profiles).toEqual(['Slayer']);
    expect(
      (element().querySelector('ion-range') as HTMLElement & { max: number })
        .max,
    ).toBe(8);
  });

  it('hides the chart data switch when asked to', async () => {
    const chartData = en.BREW_FILTER_JUST_CHART_DATA;
    await open();
    expect(element().textContent).toContain(chartData);

    await open({}, { chart_data: true });
    expect(element().textContent).not.toContain(chartData);
  });

  it('applies a copy of the changed filter and leaves the given one as it was', async () => {
    await open();
    fixture.componentInstance.change('favourite', true);

    button(en.USE_FILTER).click();

    expect(dismiss).toHaveBeenCalledOnceWith({
      brew_filter: { ...settings.GET_BREW_FILTER(), favourite: true },
    });
    expect(given.favourite).toBeFalse();
  });

  it('resets to the filter of a new installation', async () => {
    await open({ favourite: true, profiles: ['Slayer'] });

    button(en.RESET_FILTER).click();

    expect(dismiss).toHaveBeenCalledOnceWith(
      { brew_filter: settings.GET_BREW_FILTER() },
      undefined,
      BrewFilterComponent.COMPONENT_ID,
    );
  });

  it('closes without a filter', async () => {
    await open();

    fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledOnceWith({ brew_filter: undefined });
  });

  it('shows pin values with at most two decimals', async () => {
    await open();
    const component = fixture.componentInstance;

    expect(component.pinFormatter('1.239')).toBe('1.24');
    expect(component.pinFormatter('none')).toBe('0');
  });
});
