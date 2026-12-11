import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { Mill } from '../../../../classes/mill/mill';
import { PhotoAddComponent } from '../../../../components/photo-add/photo-add.component';
import { CHOSEN_ROLE } from '../../../../components/ui/choice-sheet/choice-sheet.component';
import { IMill } from '../../../../interfaces/mill/iMill';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { RequiredFields } from '../../../../services/a11y/required-fields.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewHelper } from '../../../../services/uiBrewHelper';
import { UIImage } from '../../../../services/uiImage';
import { UIToast } from '../../../../services/uiToast';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { MillCommands } from '../../../../stores/mills/mill-commands';
import { MillDraft } from '../../../../stores/mills/mill-form-rules';
import { MillBurrsComponent } from '../mill-burrs.component';
import { MillFormComponent } from '../mill-form.component';
import {
  MillModelSheetComponent,
  OTHER_MODEL,
} from '../mill-model-sheet.component';
import { MillScaleComponent } from '../mill-scale.component';

const MILL = {
  name: 'C40',
  note: '',
  finished: false,
  attachments: [],
  has_adjustable_speed: false,
  has_timer: false,
  config: { uuid: 'c40', unix_timestamp: 1 },
  burrs: [
    {
      config: { uuid: 'c40', unix_timestamp: 1 },
      name: 'Original',
      archived: false,
    },
  ],
} as IMill;

describe('MillFormComponent', () => {
  let fixture: ComponentFixture<MillFormComponent>;
  let create: jasmine.Spy;
  let announce: jasmine.Spy;
  let tablet: boolean;
  let trackEvent: jasmine.Spy;
  let showAssociatedBrews: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  let deleteAddedPhotos: jasmine.Spy;

  function form(): {
    draft: () => MillDraft;
    chooseModel(): Promise<void>;
    setScale(scale: object): void;
    setSpeed(key: 'min' | 'max', value: number | null): void;
    setBurrs(burrs: object[]): void;
  } {
    return fixture.componentInstance as never;
  }

  function show(mill?: IMill): void {
    fixture = TestBed.createComponent(MillFormComponent);
    fixture.componentRef.setInput('mill', mill);
    fixture.detectChanges();
  }

  function chosen(data: string | undefined, role = CHOSEN_ROLE): void {
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({ data, role }),
    });
  }

  beforeEach(() => {
    deleteAddedPhotos = jasmine.createSpy('deleteAddedPhotos').and.resolveTo();
    create = jasmine.createSpy('create');
    announce = jasmine.createSpy('announce').and.returnValue(true);
    trackEvent = jasmine.createSpy('trackEvent');
    showAssociatedBrews = jasmine
      .createSpy('showAssociatedBrews')
      .and.resolveTo();
    tablet = false;
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ModalController, useValue: { create } },
        { provide: Announcer, useValue: { announce } },
        { provide: TabletLayoutService, useValue: { tablet: () => tablet } },
        { provide: BrewUsageStore, useValue: { storedBrewsOf: () => [] } },
        { provide: MillCommands, useValue: {} },
        { provide: UIImage, useValue: { deleteAddedPhotos } },
        { provide: UIToast, useValue: {} },
        { provide: UIAlert, useValue: {} },
        { provide: RequiredFields, useValue: {} },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: UIBrewHelper, useValue: { showAssociatedBrews } },
      ],
    });
    TestBed.overrideComponent(MillFormComponent, {
      remove: {
        imports: [PhotoAddComponent, MillScaleComponent, MillBurrsComponent],
      },
      add: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_FORM_NEW: 'New grinder',
      EDIT_MILL: 'Edit grinder',
      MILL_MODEL_OTHER_GRINDER: 'Other grinder',
      MILL_MODEL_TAKEN: 'Taken from the model.',
      MILL_SCALE_UNFIT_FILTER: 'Not on the scale',
    });
    translate.use('en');
  });

  it('is "New grinder" with "Other grinder" and without burrs', () => {
    show();
    expect(element().querySelector('[role="heading"]')?.textContent).toBe(
      'New grinder',
    );
    // Model and name are fields: the name above a framed box (V4 12.8).
    const model = element().querySelector('#mill-form-model');
    expect(model?.textContent).toContain('Other grinder');
    expect(model?.getAttribute('aria-haspopup')).toBe('dialog');
    const name = element().querySelector('ion-input.bq-field');
    // Ionic moves the name to its native input once it is drawn.
    const labelledBy =
      name?.getAttribute('aria-labelledby') ??
      name?.querySelector('input')?.getAttribute('aria-labelledby');
    const label = element().querySelector(`#${labelledBy}`);
    expect(label?.textContent?.trim()).toBe('NAME');
    expect(element().querySelector('app-mill-burrs')).toBeNull();
    expect(trackEvent).toHaveBeenCalledWith('MILL', 'ADD');
  });

  it('gives the scale the model and the stored kind, and shows the brews that do not fit over the form', async () => {
    show({
      ...MILL,
      model: 'bookoo-motto-80',
      grind_scale: { kind: 'micron', step: 1, min: 0, max: 1000 },
    });
    const scale = fixture.debugElement.query(
      (node) => node.name === 'app-mill-scale',
    );
    expect(scale.properties['storedKind']).toBe('micron');
    expect(scale.properties['model']?.scale.kind).toBe('micron');

    scale.triggerEventHandler('showUnfit');
    // The brew helper is loaded on demand.
    for (let tick = 0; tick < 100 && !showAssociatedBrews.calls.any(); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(showAssociatedBrews).toHaveBeenCalledOnceWith('c40', 'mill', {
      narrowing: {
        unfitting: { kind: 'micron', step: 1, min: 0, max: 1000 },
      },
      label: 'C40 · Not on the scale',
    });
  });

  it('shows the burrs of a grinder as a section of their own', () => {
    show(MILL);
    expect(element().querySelector('[role="heading"]')?.textContent).toBe(
      'Edit grinder',
    );
    expect(element().querySelector('app-mill-burrs')).not.toBeNull();
    expect(element().querySelector('#mill-burrs-title')?.textContent).toBe(
      'MILL_BURRS',
    );
    expect(element().querySelector('#mill-form-more')).toBeNull();
    expect(trackEvent).toHaveBeenCalledWith('MILL', 'EDIT');
  });

  it('keeps the burrs of a grinder without any behind "More fields", a row like the others', () => {
    show({ ...MILL, burrs: undefined });
    expect(element().querySelector('app-mill-burrs')).toBeNull();
    const more = element().querySelector<HTMLElement>('#mill-form-more');
    expect(more?.closest('ion-list.bq-rows')).not.toBeNull();
    expect(more?.textContent).toContain('MILL_MORE_FIELDS');
    expect(more?.textContent).toContain('MILL_BURRS');

    more?.dispatchEvent(new Event('click'));
    fixture.detectChanges();
    expect(element().querySelector('app-mill-burrs')).not.toBeNull();
    expect(element().querySelector('#mill-form-more')).toBeNull();
  });

  it('puts "Notes" under a title of its own, after the burrs', () => {
    show(MILL);
    const titles = [...element().querySelectorAll('h2.bq-section-title')].map(
      (title) => title.textContent?.trim(),
    );
    expect(titles.slice(-3)).toEqual([
      'MILL_WHILE_BREWING',
      'MILL_BURRS',
      'MILL_NOTE',
    ]);
  });

  it('fills in the chosen model, says so and puts the focus back on the row', async () => {
    show();
    document.body.append(element());
    chosen('niche-zero');
    await form().chooseModel();
    fixture.detectChanges();
    expect(create).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({
        component: MillModelSheetComponent,
        breakpoints: [0, 1],
        componentProps: { value: '' },
      }),
    );
    expect(form().draft().name).toBe('Niche Zero');
    expect(form().draft().grind_scale.kind).toBe('number');
    expect(announce).toHaveBeenCalledWith('Taken from the model.');
    expect(element().querySelector('#mill-form-model')?.textContent).toContain(
      'Niche Zero',
    );
    expect(document.activeElement?.id).toBe('mill-form-model');
    element().remove();
  });

  it('"Other grinder" forgets the model, closing the sheet changes nothing, and on a tablet it is a dialog', async () => {
    show();
    tablet = true;
    chosen('niche-zero');
    await form().chooseModel();
    chosen(OTHER_MODEL);
    await form().chooseModel();
    expect(form().draft().model).toBe('');
    expect(form().draft().name).toBe('Niche Zero');
    expect(create.calls.mostRecent().args[0].breakpoints).toBeUndefined();
    chosen(undefined, 'cancel');
    await form().chooseModel();
    expect(form().draft().model).toBe('');
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('takes scale, speed and burrs into the draft', () => {
    show(MILL);
    form().setScale({ kind: 'clicks', step: 1, min: 0, max: 40 });
    form().setSpeed('max', 1600);
    form().setSpeed('min', null);
    form().setBurrs([]);
    expect(form().draft().grind_scale).toEqual({
      kind: 'clicks',
      step: 1,
      min: 0,
      max: 40,
    });
    expect(form().draft().speed_range).toEqual({
      min: 300,
      max: 1600,
      step: 50,
    });
    expect(form().draft().burrs).toEqual([]);
  });

  it('shows the speed range only while speed is on', () => {
    show({
      ...MILL,
      has_adjustable_speed: true,
      speed_range: { min: 600, max: 1400, step: 50 },
    });
    expect(element().querySelectorAll('app-stepper').length).toBe(2);
    show(MILL);
    expect(element().querySelectorAll('app-stepper').length).toBe(0);
  });

  it('beside the list is a section with its title in focus, and may be left without changes', async () => {
    show(MILL);
    await fixture.whenStable();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const title = element().querySelector('#mill-form-title');

    expect(title?.getAttribute('aria-level')).toBe('2');
    expect(document.activeElement).toBe(title);
    expect(await fixture.componentInstance.confirmLeave()).toBeTrue();
  });

  it('tells the photo field which photos are stored, so that cancelling keeps their files', () => {
    const photoField = () =>
      element().querySelector<HTMLElement & { data?: Mill }>('photo-add');
    show({ ...MILL, attachments: ['a.jpg'] });
    expect(photoField()?.data?.config.uuid).toBe('c40');
    expect(photoField()?.data?.attachments).toEqual(['a.jpg']);

    show();
    expect(photoField()?.data?.config.uuid).toBe('');
  });

  it('deletes the files of photos added in it only once it goes away', async () => {
    show(MILL);
    const photos = element().querySelector<HTMLElement & { data?: Mill }>(
      'photo-add',
    )?.data;

    // Leaving is allowed, but a tab change keeps the form, which may still
    // be saved with its photos.
    expect(await fixture.componentInstance.confirmLeave()).toBeTrue();
    expect(deleteAddedPhotos).not.toHaveBeenCalled();

    fixture.destroy();
    expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(photos);
  });

  it('deletes the files of photos added in it when it takes another grinder', () => {
    show(MILL);
    const photos = element().querySelector<HTMLElement & { data?: Mill }>(
      'photo-add',
    )?.data;

    fixture.componentRef.setInput('mill', undefined);
    fixture.detectChanges();

    expect(deleteAddedPhotos).toHaveBeenCalledOnceWith(photos);
  });

  it('opens the row of the burrs it is asked to focus', () => {
    fixture = TestBed.createComponent(MillFormComponent);
    fixture.componentRef.setInput('mill', MILL);
    fixture.componentRef.setInput('focus', 'burr:c40');
    fixture.detectChanges();
    const burrs = element().querySelector<HTMLElement & { opened?: string }>(
      'app-mill-burrs',
    );
    expect(burrs?.opened).toBe('c40');
  });

  it('opens itself as a full screen modal with what it is given', async () => {
    const dismissed = jasmine.createSpy('onWillDismiss').and.resolveTo({});
    create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: dismissed,
    });
    const modals = TestBed.inject(ModalController);

    await MillFormComponent.open(modals, { mill: MILL, focus: 'timer' });

    expect(create).toHaveBeenCalledOnceWith({
      component: MillFormComponent,
      id: MillFormComponent.COMPONENT_ID,
      componentProps: { mill: MILL, focus: 'timer' },
    });
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
});
