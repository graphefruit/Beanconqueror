import { signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController, ModalOptions } from '@ionic/angular';

import { BeanChooserComponent } from '../../app/beans/bean-chooser/bean-chooser.component';
import { BeanModalSelectComponent } from '../../app/beans/bean-modal-select/bean-modal-select.component';
import { MillModalSelectComponent } from '../../app/mill/mill-modal-select/mill-modal-select.component';
import { PreparationModalSelectComponent } from '../../app/preparation/preparation-modal-select/preparation-modal-select.component';
import { PreparationToolModalSelectComponent } from '../../app/preparation/preparation-tool-modal-select/preparation-tool-modal-select.component';
import { VesselChooserComponent } from '../../app/vessel/vessel-chooser/vessel-chooser.component';
import { WaterModalSelectComponent } from '../../app/water-section/water/water-modal-select/water-modal-select.component';
import { BrewSetup } from '../brew-setup.service';
import { ChooserKind, EntityChooser } from '../entity-chooser';
import { ScreenLoader } from '../screenLoader/screen-loader.service';
import { TabletLayoutService } from '../tabletLayout/tablet-layout.service';

describe('EntityChooser', () => {
  let opened: ModalOptions[];
  /** What passes until Ionic has made the sheet. */
  let making: () => Promise<void>;
  let answer: unknown;
  let dismiss: jasmine.Spy;
  let add: jasmine.Spy;
  let loads: jasmine.Spy<ScreenLoader['load']>;
  let chooser: EntityChooser;
  const tablet = signal(false);

  beforeEach(() => {
    opened = [];
    making = () => Promise.resolve();
    answer = { selected_values: ['b'], selected_text: 'Niche' };
    loads = jasmine
      .createSpy<ScreenLoader['load']>('load')
      .and.callFake((load) => load());
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    add = jasmine.createSpy('add').and.resolveTo();
    tablet.set(false);
    TestBed.configureTestingModule({
      providers: [
        {
          provide: ModalController,
          useValue: {
            create: async (options: ModalOptions) => {
              opened.push(options);
              await making();
              const modal = document.createElement('div');
              document.createElement('div').append(modal);
              return Object.assign(modal, {
                present: () => Promise.resolve(),
                dismiss,
                onWillDismiss: () => Promise.resolve({ data: answer }),
              });
            },
          },
        },
        { provide: BrewSetup, useValue: { add } },
        { provide: ScreenLoader, useValue: { load: loads } },
        { provide: TabletLayoutService, useValue: { tablet } },
      ],
    });
    chooser = TestBed.inject(EntityChooser);
  });

  const KINDS: [ChooserKind, Type<unknown>][] = [
    ['bean', BeanChooserComponent],
    ['mill', MillModalSelectComponent],
    ['water', WaterModalSelectComponent],
    ['preparation', PreparationModalSelectComponent],
    ['preparation-tool', PreparationToolModalSelectComponent],
    ['vessel', VesselChooserComponent],
  ];
  for (const [kind, component] of KINDS) {
    it(`opens the chooser of a ${kind}`, async () => {
      await chooser.choose(kind, { selectedValues: ['a'], chosen: 'a' });

      expect(opened.map((options) => options.component)).toEqual([component]);
    });
  }

  it('opens a sheet, which can close itself by its id', async () => {
    const inputs = { selectedValues: ['a'], preparationId: 'v60' };

    await chooser.choose('mill', inputs);

    const [sheet] = opened;
    expect(sheet.componentProps).toEqual(jasmine.objectContaining(inputs));
    expect(sheet.id).toBe(MillModalSelectComponent.COMPONENT_ID);
    expect(sheet.cssClass).toContain('bq-sheet');
    expect(sheet.initialBreakpoint).toBe(1);
  });

  it('has the look of the sheets in that form', async () => {
    await chooser.choose('mill', { selectedValues: [] });

    expect(opened[0].cssClass).toBe('bq-sheet');
  });

  it('ends above the bar of a brew that runs', async () => {
    await chooser.choose(
      'water',
      { selectedValues: [] },
      document.createElement('footer'),
    );

    expect(opened[0].cssClass).toContain('bq-sheet--above');
  });

  it('opens the form of a new grinder or method for its chooser', async () => {
    for (const kind of ['mill', 'preparation'] as const) {
      await chooser.choose(kind, { selectedValues: [] });
      await (opened.at(-1).componentProps.add as () => Promise<void>)();
      expect(add).toHaveBeenCalledWith(kind);
    }
  });

  it('closes once there is nothing to choose any more', async () => {
    const end = new AbortController();
    end.abort();

    await chooser.choose(
      'water',
      { selectedValues: [] },
      undefined,
      end.signal,
    );

    expect(dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });

  it('opens a dialog on a tablet', async () => {
    tablet.set(true);

    await chooser.choose('vessel', { chosen: '' });

    expect(opened[0].cssClass).toContain('bq-sheet');
    expect(opened[0].breakpoints).toBeUndefined();
    // This one closes itself without an id, so Ionic gives it one.
    expect('id' in opened[0]).toBeFalse();
  });

  it('gives back the chosen ones, and the burrs of a grinder', async () => {
    answer = { selected_values: ['a', 'b'], selected_text: '' };
    expect(await chooser.choose('water', { selectedValues: [] })).toEqual({
      uuids: ['a', 'b'],
    });

    answer = { uuids: ['df64'], burr: 'ssp' };
    expect(await chooser.choose('mill', { selectedValues: [] })).toEqual({
      uuids: ['df64'],
      burr: 'ssp',
    });
  });

  it('gives back what a chooser of its own kind answers, and its key that was pressed', async () => {
    answer = { uuids: ['kiambu'], pressed: 'another' };

    expect(await chooser.choose('bean', { selectedValues: [] })).toEqual({
      uuids: ['kiambu'],
      pressed: 'another',
    });
  });

  it('tells "No vessel" from a chooser that was closed', async () => {
    answer = 'jug';
    expect(await chooser.choose('vessel', { chosen: '' })).toEqual({
      uuids: ['jug'],
    });
    answer = '';
    expect(await chooser.choose('vessel', { chosen: 'jug' })).toEqual({
      uuids: [],
    });

    answer = undefined;
    expect(await chooser.choose('vessel', { chosen: 'jug' })).toBeUndefined();
    expect(
      await chooser.choose('bean', { selectedValues: [] }),
    ).toBeUndefined();
  });

  it('opens one chooser for two taps while it is still loading', async () => {
    let arrive: () => void;
    loads.and.callFake(async (load) => {
      await new Promise<void>((resolve) => (arrive = resolve));
      return load();
    });

    const first = chooser.choose('bean', { selectedValues: [] });
    const second = chooser.choose('bean', { selectedValues: [] });
    arrive();

    expect(await second).toBeUndefined();
    expect(await first).toBeDefined();
    expect(opened.length).toBe(1);
  });

  it('opens one chooser for two taps until its sheet covers what was tapped', async () => {
    let finish: () => void;
    const made = new Promise<void>((resolve) => (finish = resolve));
    making = () => made;

    const first = chooser.choose('bean', { selectedValues: [] });
    await loads.calls.mostRecent().returnValue;
    expect(opened.length).withContext('its code is there').toBe(1);
    const second = chooser.choose('bean', { selectedValues: [] });
    await loads.calls.mostRecent().returnValue;
    finish();

    expect(await second).toBeUndefined();
    expect(await first).toBeDefined();
    expect(opened.length).toBe(1);
  });

  it('can be asked again after one that could not be loaded', async () => {
    loads.and.resolveTo(undefined);
    expect(
      await chooser.choose('bean', { selectedValues: [] }),
    ).toBeUndefined();
    expect(opened).toEqual([]);

    loads.and.callFake((load) => load());
    expect(await chooser.choose('bean', { selectedValues: [] })).toBeDefined();
  });

  it('can be asked again after one whose sheet could not be opened', async () => {
    making = () => Promise.reject(new Error('no overlay'));
    await expectAsync(
      chooser.choose('bean', { selectedValues: [] }),
    ).toBeRejectedWithError('no overlay');

    making = () => Promise.resolve();
    expect(await chooser.choose('bean', { selectedValues: [] })).toBeDefined();
  });

  it('opens a page of its own with a chooser that is there already', async () => {
    const inputs = { selectedValues: ['a'], multiple: true, excluded: ['c'] };

    const choice = await chooser.chooseOnPage(BeanModalSelectComponent, inputs);

    expect(opened).toEqual([
      {
        component: BeanModalSelectComponent,
        componentProps: inputs,
        id: BeanModalSelectComponent.COMPONENT_ID,
        showBackdrop: true,
      },
    ]);
    expect(choice.uuids).toEqual(['b']);
    expect(loads).not.toHaveBeenCalled();
  });
});
