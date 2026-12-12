import { NgTemplateOutlet } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, RadioGroupCustomEvent } from '@ionic/angular';

import {
  TranslateModule,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import { IVessel } from '../../../../interfaces/vessel/iVessel';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { VesselStore } from '../../../../stores/vessels/vessel.store';
import { VesselFormComponent } from '../../vessel-form/vessel-form.component';
import { VesselChooserComponent } from '../vessel-chooser.component';

const vessel = (uuid: string, name: string, weight: number, finished = false) =>
  ({
    name,
    weight,
    finished,
    sort_index: 0,
    config: { uuid, unix_timestamp: 0 },
  }) as IVessel;

/** What the tests reach of the chooser beyond its template. */
interface ChooserView {
  choose(event: RadioGroupCustomEvent<string>): void;
  add(): Promise<void>;
  edit(vessel: IVessel): Promise<void>;
  editName(): string;
}

describe('VesselChooserComponent', () => {
  let fixture: ComponentFixture<VesselChooserComponent>;
  let dismiss: jasmine.Spy;
  let formResult: { data?: string; role: string };
  let create: jasmine.Spy;
  const vessels = signal<IVessel[]>([]);
  const methodBrews: unknown[] = [];

  const chooser = () => fixture.componentInstance as unknown as ChooserView;
  const element = () => fixture.nativeElement as HTMLElement;
  const texts = (selector: string) =>
    Array.from(element().querySelectorAll(selector)).map((node) =>
      node.textContent?.replace(/\s+/g, ' ').trim(),
    );

  function show(chosen: string): void {
    fixture = TestBed.createComponent(VesselChooserComponent);
    fixture.componentRef.setInput('chosen', chosen);
    fixture.componentRef.setInput('preparationId', 'v60');
    // The chooser closes the modal it sits in.
    const modal = document.createElement('ion-modal');
    Object.assign(modal, { dismiss });
    modal.appendChild(fixture.nativeElement);
    document.body.appendChild(modal);
    fixture.detectChanges();
  }

  beforeEach(() => {
    vessels.set([
      vessel('carafe', 'Carafe', 238),
      vessel('mug', 'Mug', 0),
      vessel('cup', 'Cup', 182.5),
      vessel('jug', 'Old jug', 400, true),
    ]);
    methodBrews.length = 0;
    methodBrews.push(
      { vessel: 'mug', config: { unix_timestamp: 20 } },
      { vessel: 'jug', config: { unix_timestamp: 30 } },
    );
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    formResult = { role: 'closed' };
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(formResult),
      }),
    );
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: VesselStore, useValue: { entries: vessels } },
        {
          provide: BrewUsageStore,
          useValue: {
            byVessel: signal(new Map()),
            storedBrewsOf: (key: string, uuid: string) =>
              key === 'method_of_preparation' && uuid === 'v60'
                ? methodBrews
                : [],
          },
        },
        {
          provide: SettingsStore,
          useValue: {
            settings: signal({
              vessel_list_order: { sort: 'name', reversed: false },
            }),
          },
        },
        { provide: ModalController, useValue: { create } },
      ],
    });
    TestBed.overrideComponent(VesselChooserComponent, {
      set: {
        imports: [NgTemplateOutlet, TranslatePipe],
        schemas: [CUSTOM_ELEMENTS_SCHEMA],
      },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      EDIT: 'Edit',
      VESSEL: {
        NEW_ROW: 'New vessel …',
        RECENT: 'Last used with this method',
        ALL: 'All',
        NONE: 'No vessel',
        EDIT_A11Y: 'Edit {{name}}',
        SEARCH: 'Search vessels',
        SEARCH_NONE: 'No vessel matches “{{query}}”.',
      },
      SETTINGS_STEPPER: { UNIT_GRAMS: 'grams' },
    });
    translate.use('en');
  });

  afterEach(() => {
    element().closest('ion-modal')?.remove();
  });

  it('offers the vessels of the method first, then all others and no vessel', () => {
    show('mug');

    expect(texts('h2')).toEqual(['Last used with this method', 'All']);
    const groups = element().querySelectorAll('ion-radio-group');
    expect(groups[0].getAttribute('aria-labelledby')).toBe(
      'vessel-chooser-recent',
    );
    expect(groups[1].getAttribute('aria-labelledby')).toBe(
      'vessel-chooser-all',
    );
    expect(texts('ion-radio')).toEqual([
      'Mug',
      'Carafe238 g',
      'Cup182.5 g',
      'No vessel',
    ]);
    expect(
      Array.from(element().querySelectorAll('ion-radio')).map((radio) =>
        radio.getAttribute('aria-label'),
      ),
    ).toEqual(['Mug', 'Carafe, 238 grams', 'Cup, 182.5 grams', null]);
    // The chosen row is marked, so the sheet opens at it.
    expect(texts('[data-chosen] ion-radio')).toEqual(['Mug']);
  });

  it('draws no hairline below the last row of a section', () => {
    show('mug');

    const lines = (group: Element) =>
      Array.from(group.querySelectorAll('ion-item')).map(
        (item) => (item as HTMLElement & { lines?: string }).lines,
      );
    const [recent, all] = Array.from(
      element().querySelectorAll('ion-radio-group'),
    );
    expect(lines(recent)).toEqual(['none']);
    expect(lines(all)).toEqual([undefined, undefined, 'none']);
  });

  it('shows a vessel with a weight only by its weight, once', () => {
    vessels.set([vessel('old', '182 g', 182)]);
    show('old');

    expect(texts('ion-radio')).toEqual(['182 g', 'No vessel']);
    expect(
      element().querySelector('ion-radio')?.getAttribute('aria-label'),
    ).toBe('182 grams');
  });

  it('offers a search from nine vessels, which lists the vessels found', () => {
    vessels.set(
      Array.from({ length: 8 }, (_, index) =>
        vessel(`v${index}`, `Glass ${index}`, 0),
      ),
    );
    show('');
    expect(element().querySelector('ion-searchbar')).toBeNull();
    fixture.destroy();
    element().closest('ion-modal')?.remove();

    vessels.update((list) => [...list, vessel('mug', 'Mug', 0)]);
    show('');
    const search = element().querySelector('ion-searchbar') as HTMLElement & {
      placeholder?: string;
    };
    expect(search.placeholder).toBe('Search vessels');

    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: 'mu' } }),
    );
    fixture.detectChanges();

    expect(texts('h2')).toEqual(['All']);
    expect(texts('ion-radio')).toEqual(['Mug', 'No vessel']);
    expect(texts('.none')).toEqual(['']);

    search.dispatchEvent(
      new CustomEvent('ionInput', { detail: { value: ' cup ' } }),
    );
    fixture.detectChanges();

    expect(texts('.none')).toEqual(['No vessel matches “cup”.']);
    expect(texts('ion-radio')).toEqual(['No vessel']);
  });

  it('chooses the vessel already in the list that the form picks', async () => {
    show('mug');
    formResult = { data: 'carafe', role: 'picked' };

    await chooser().add();

    expect(dismiss).toHaveBeenCalledOnceWith('carafe', 'choose');
  });

  it('offers editing the chosen vessel, and nothing to edit without one', () => {
    show('carafe');
    expect(chooser().editName()).toBe('Edit Carafe');
    expect(texts('ion-item[button] .sub')).toEqual(['Carafe']);
    fixture.destroy();
    element().closest('ion-modal')?.remove();

    show('');
    expect(texts('ion-item[button] .sub')).toEqual([]);
    expect(texts('[data-chosen] ion-radio')).toEqual(['No vessel']);
  });

  it('keeps an archived vessel of the brew at the end', () => {
    show('jug');

    expect(texts('h2')).toEqual(['Last used with this method', 'All']);
    expect(texts('ion-radio').slice(-2)).toEqual(['Old jug400 g', 'No vessel']);
  });

  it('chooses on a tap but not on an arrow key', () => {
    show('mug');

    chooser().choose({
      detail: { value: 'cup', event: new KeyboardEvent('keydown') },
    } as unknown as RadioGroupCustomEvent<string>);
    expect(dismiss).not.toHaveBeenCalled();

    chooser().choose({
      detail: { value: 'cup', event: new MouseEvent('click') },
    } as unknown as RadioGroupCustomEvent<string>);
    expect(dismiss).toHaveBeenCalledOnceWith('cup', 'choose');
  });

  it('chooses with Enter or Space on a row', () => {
    show('mug');
    const none = Array.from(element().querySelectorAll('ion-radio')).at(
      -1,
    ) as HTMLElement & { value: string };

    none.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }),
    );
    expect(dismiss).not.toHaveBeenCalled();
    none.dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true }),
    );

    expect(dismiss).toHaveBeenCalledOnceWith('', 'choose');
  });

  it('chooses a new vessel once it is saved, and stays open without one', async () => {
    show('mug');

    await chooser().add();
    expect(dismiss).not.toHaveBeenCalled();
    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        component: VesselFormComponent,
        componentProps: {},
      }),
    );

    formResult = { data: 'new', role: 'saved' };
    await chooser().add();
    expect(dismiss).toHaveBeenCalledOnceWith('new', 'choose');
  });

  it('edits the chosen vessel in the form of the profile and keeps it', async () => {
    show('carafe');
    formResult = { data: 'carafe', role: 'saved' };

    await chooser().edit(vessels()[0]);

    expect(
      create.calls.mostRecent().args[0].componentProps.vessel.config.uuid,
    ).toBe('carafe');
    expect(dismiss).toHaveBeenCalledOnceWith('carafe', 'choose');
  });

  it('closes without a choice from its head', async () => {
    show('mug');

    await (
      fixture.componentInstance as unknown as {
        close(uuid: undefined, role: string): Promise<void>;
      }
    ).close(undefined, 'cancel');

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});
