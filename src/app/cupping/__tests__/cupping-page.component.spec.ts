import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import {
  AlertController,
  IonModalToken,
  ModalController,
  Platform,
} from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { FlavorListComponent } from '../../../components/ui/flavor-list/flavor-list.component';
import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { ICupping } from '../../../interfaces/cupping/iCupping';
import { Announcer } from '../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIToast } from '../../../services/uiToast';
import { BeanCommands } from '../../../stores/beans/bean-commands';
import { BeanStore } from '../../../stores/beans/bean.store';
import { BrewCommands } from '../../../stores/brews/brew-commands';
import { BrewListStore } from '../../../stores/brews/brew-list.store';
import { CuppingFlavorSheetComponent } from '../cupping-flavor-sheet/cupping-flavor-sheet.component';
import {
  CuppingPageComponent,
  CuppingTarget,
} from '../cupping-page/cupping-page.component';
import { CuppingViewSheetComponent } from '../cupping-view-sheet/cupping-view-sheet.component';

const STORED: ICupping = {
  dry_fragrance: 0,
  wet_aroma: 0,
  brightness: 7.3,
  flavor: 0,
  body: 'x' as unknown as number,
  finish: 0,
  sweetness: 0,
  clean_cup: 0,
  complexity: 0,
  uniformity: 0,
  cuppers_correction: 0,
  notes: '',
};

describe('CuppingPageComponent', () => {
  let fixture: ComponentFixture<CuppingPageComponent>;
  let setBrewCupping: jasmine.Spy;
  let setBeanCupping: jasmine.Spy;
  let modal: jasmine.SpyObj<ModalController>;
  let showConfirm: jasmine.Spy;
  let showMessage: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let announced: string[];
  let brewRows: WritableSignal<unknown[]>;
  let sheetData: {
    component: unknown;
    componentProps: Record<string, unknown>;
  }[];

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function steppers(): HTMLElement[] {
    return [...element().querySelectorAll<HTMLElement>('app-stepper')];
  }

  function buttonsOf(index: number): HTMLButtonElement[] {
    return [...steppers()[index].querySelectorAll('button')];
  }

  function fieldOf(index: number): HTMLInputElement {
    return steppers()[index].querySelector('input');
  }

  /** The aromas the page hands its list, which cuts them to its height. */
  function aromaNames(): string[] {
    const list: FlavorListComponent = fixture.debugElement.query(
      By.directive(FlavorListComponent),
    ).componentInstance;
    return list.items().map((item) => item.label);
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function open(target: CuppingTarget): Promise<void> {
    fixture = TestBed.createComponent(CuppingPageComponent);
    fixture.componentRef.setInput('target', target);
    await settle();
  }

  beforeEach(() => {
    setBrewCupping = jasmine.createSpy('brew').and.resolveTo(true);
    setBeanCupping = jasmine.createSpy('bean').and.resolveTo(true);
    showConfirm = jasmine.createSpy('showConfirm').and.resolveTo('YES');
    showMessage = jasmine.createSpy('showMessage').and.resolveTo();
    showInfoToast = jasmine.createSpy('showInfoToast').and.resolveTo();
    announced = [];
    sheetData = [];
    modal = jasmine.createSpyObj<ModalController>('ModalController', [
      'create',
      'dismiss',
    ]);
    modal.dismiss.and.resolveTo(true);
    modal.create.and.callFake((options) => {
      sheetData.push({
        component: options.component,
        componentProps: options.componentProps,
      });
      return Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({}),
        querySelector: () => null,
      } as never);
    });
    TestBed.configureTestingModule({
      imports: [CuppingPageComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: modal },
        {
          provide: UIAlert,
          useValue: { showConfirm, showMessage },
        },
        { provide: UIToast, useValue: { showInfoToast } },
        { provide: AlertController, useValue: {} },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
            },
          },
        },
        { provide: IonModalToken, useValue: null },
        { provide: TabletLayoutService, useValue: { tablet: signal(false) } },
        {
          provide: Announcer,
          useValue: { announce: (message: string) => announced.push(message) },
        },
        { provide: BrewCommands, useValue: { setCupping: setBrewCupping } },
        { provide: BeanCommands, useValue: { setCupping: setBeanCupping } },
        {
          provide: BrewListStore,
          useValue: {
            rows: (brewRows = signal<unknown[]>([
              {
                uuid: 'brew',
                raw: {
                  cupping: STORED,
                  cupped_flavor: {
                    predefined_flavors: { '4': true },
                    custom_flavors: ['Malz'],
                  },
                },
              },
            ])),
          },
        },
        {
          provide: BeanStore,
          useValue: { byUuid: signal(new Map([['bean', {}]])) },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CUPPING_4: 'Limette',
      A11Y: { STEPPER_UNSET: 'nicht gesetzt' },
    });
    translate.use('de');
  });

  it('shows a stored 0 as not set and a stored value as it is', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: 'Kiambu · V60' });
    expect(steppers().length).toBe(11);
    expect(fieldOf(0).value).toBe('');
    expect(fieldOf(2).value).toBe('7,3');
    // A text is no value: not set.
    expect(fieldOf(4).value).toBe('');
    // The correction is never "not set".
    expect(fieldOf(10).value).toBe('0,0');
    expect(element().textContent).toContain('Kiambu · V60');
    expect(aromaNames()).toContain('Limette');
  });

  it('takes 5 for a feature not set and steps the score', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(0)[0].click();
    await settle();
    expect(fieldOf(0).value).toBe('5,0');
    expect(element().querySelector('.score .number').textContent).toContain(
      '12,3',
    );
    expect(announced.length).toBe(1);
  });

  it('saves only what was touched and keeps a stored text', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(1)[1].click();
    await settle();
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(setBrewCupping).toHaveBeenCalledTimes(1);
    const [uuid, cupping, flavor] = setBrewCupping.calls.mostRecent().args as [
      string,
      ICupping,
      unknown,
    ];
    expect(uuid).toBe('brew');
    expect(cupping.wet_aroma).toBe(5);
    expect(cupping.body as unknown).toBe('x');
    expect(cupping.brightness).toBe(7.3);
    expect(flavor).toEqual({
      predefined_flavors: { '4': true },
      custom_flavors: ['Malz'],
    });
    expect(showInfoToast).toHaveBeenCalledWith('CUPPING.SAVED');
    expect(modal.dismiss.calls.mostRecent().args).toEqual([
      undefined,
      'saved',
      CuppingPageComponent.COMPONENT_ID,
    ]);
  });

  it('saves a bean through the bean commands', async () => {
    await open({ kind: 'bean', uuid: 'bean', context: '' });
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(setBeanCupping).toHaveBeenCalledTimes(1);
    expect(setBrewCupping).not.toHaveBeenCalled();
  });

  it('stays open when the cupping could not be saved', async () => {
    setBrewCupping.and.resolveTo(false);
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(modal.dismiss.calls.count()).toBe(0);
  });

  it('closes without asking when nothing changed', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    await fixture.componentInstance.guard.confirmDismiss();
    expect(showConfirm).not.toHaveBeenCalled();
    expect(modal.dismiss.calls.count()).toBe(1);
  });

  it('takes a value still being typed before it asks to close', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    const field = fieldOf(3);
    field.focus();
    const blur = spyOn(field, 'blur').and.callThrough();
    await fixture.componentInstance.guard.confirmDismiss();
    expect(blur).toHaveBeenCalled();
  });

  it('asks before closing after a typed value', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    const field = fieldOf(3);
    field.value = '8';
    field.dispatchEvent(new Event('change'));
    await settle();
    await fixture.componentInstance.guard.confirmDismiss();
    expect(sheetData.at(-1)?.component).toBe(QuestionSheetComponent);
    // Closed without an answer, it keeps the cupping.
    expect(modal.dismiss.calls.count()).toBe(0);
  });

  it('goes on to the next value with Enter', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    fieldOf(0).focus();
    fieldOf(0).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(document.activeElement).toBe(fieldOf(1));
    fieldOf(10).focus();
    fieldOf(10).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    // "Done" on the last value keeps the focus there.
    expect(document.activeElement).toBe(fieldOf(10));
  });

  it('opens the aroma sheet, whose choice counts at once', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    element().querySelector<HTMLElement>('.aromas .link').click();
    await fixture.whenStable();
    const opened = sheetData.at(-1);
    expect(opened.component).toBe(CuppingFlavorSheetComponent);
    // As high as it may be from the start, so searching moves nothing.
    expect(modal.create.calls.mostRecent().args[0].cssClass).toEqual([
      'bq-sheet',
      'bq-sheet--tall',
    ]);
    const change = opened.componentProps.flavorChange as (
      flavor: unknown,
    ) => void;
    change({ predefined_flavors: {}, custom_flavors: ['Honig'] });
    await settle();
    expect(aromaNames()).toContain('Honig');
  });

  it('opens the diagram of the current values', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    element().querySelector<HTMLElement>('.link.chart').click();
    await fixture.whenStable();
    const opened = sheetData.at(-1);
    expect(opened.component).toBe(CuppingViewSheetComponent);
    expect(opened.componentProps.chartOnly).toBeTrue();
  });

  it('keeps the note it is given', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    const note = element().querySelector('textarea');
    note.value = 'Saftig';
    note.dispatchEvent(new Event('input'));
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    const cupping = setBrewCupping.calls.mostRecent().args[1] as ICupping;
    expect(cupping.notes).toBe('Saftig');
  });

  it('keeps what is typed when the stored brew changes meanwhile', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(0)[1].click();
    await settle();
    brewRows.set([{ uuid: 'brew', raw: { cupping: { ...STORED, body: 9 } } }]);
    await settle();
    expect(fieldOf(0).value).toBe('5,0');
    expect(fieldOf(4).value).toBe('');
  });

  it('steps half a point from a stored value off the grid', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(2)[1].click();
    await settle();
    expect(fieldOf(2).value).toBe('7,8');
  });

  it('keeps a typed value below half a point and stops − at half a point', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    fieldOf(1).value = '0,3';
    fieldOf(1).dispatchEvent(new Event('change'));
    await settle();
    expect(fieldOf(1).value).toBe('0,3');
    expect(buttonsOf(1)[0].getAttribute('aria-disabled')).toBe('true');
  });

  it('shows "next" on the keyboard and "done" in the last field', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    expect(fieldOf(0).getAttribute('enterkeyhint')).toBe('next');
    expect(fieldOf(10).getAttribute('enterkeyhint')).toBe('done');
  });

  it('keeps what a sync changed meanwhile in values not touched here', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(1)[1].click();
    await settle();
    brewRows.set([
      {
        uuid: 'brew',
        raw: {
          cupping: { ...STORED, finish: 6 },
          cupped_flavor: {
            predefined_flavors: { '4': true },
            custom_flavors: ['Malz'],
          },
        },
      },
    ]);
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    const cupping = setBrewCupping.calls.mostRecent().args[1] as ICupping;
    expect(cupping.finish).toBe(6);
    expect(cupping.wet_aroma).toBe(5);
    expect(showConfirm).not.toHaveBeenCalled();
  });

  it('asks before saving over a value changed in both places, and stays on no', async () => {
    showConfirm.and.resolveTo('NO');
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(2)[1].click();
    await settle();
    brewRows.set([
      { uuid: 'brew', raw: { cupping: { ...STORED, brightness: 9 } } },
    ]);
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(showConfirm.calls.mostRecent().args[0]).toBe(
      'CUPPING.CHANGED_MEANWHILE',
    );
    expect(setBrewCupping).not.toHaveBeenCalled();
    expect(modal.dismiss.calls.count()).toBe(0);
  });

  it('saves onto what a sync wrote while it asked', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(2)[1].click();
    await settle();
    brewRows.set([
      { uuid: 'brew', raw: { cupping: { ...STORED, brightness: 9 } } },
    ]);
    showConfirm.and.callFake(() => {
      if (showConfirm.calls.count() === 1) {
        brewRows.set([
          {
            uuid: 'brew',
            raw: { cupping: { ...STORED, brightness: 9, finish: 6 } },
          },
        ]);
      }
      return Promise.resolve('YES');
    });
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    const cupping = setBrewCupping.calls.mostRecent().args[1] as ICupping;
    expect(cupping.finish).toBe(6);
    expect(cupping.brightness).toBe(7.8);
  });

  it('asks again when a sync changed a value of its own while it asked', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(2)[1].click();
    await settle();
    brewRows.set([
      { uuid: 'brew', raw: { cupping: { ...STORED, brightness: 9 } } },
    ]);
    showConfirm.and.callFake(() => {
      if (showConfirm.calls.count() === 1) {
        brewRows.set([
          { uuid: 'brew', raw: { cupping: { ...STORED, brightness: 3 } } },
        ]);
      }
      return Promise.resolve('YES');
    });
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(showConfirm).toHaveBeenCalledTimes(2);
    expect(setBrewCupping).toHaveBeenCalledTimes(1);
  });

  it('does not ask for a value stepped up and back down', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(2)[1].click();
    await settle();
    buttonsOf(2)[0].click();
    await settle();
    brewRows.set([
      { uuid: 'brew', raw: { cupping: { ...STORED, brightness: 9 } } },
    ]);
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(showConfirm).not.toHaveBeenCalled();
    const cupping = setBrewCupping.calls.mostRecent().args[1] as ICupping;
    expect(cupping.brightness).toBe(9);
  });

  it('writes nothing and stays open when the brew was deleted meanwhile', async () => {
    await open({ kind: 'brew', uuid: 'brew', context: '' });
    buttonsOf(1)[1].click();
    await settle();
    brewRows.set([]);
    element().querySelector<HTMLElement>('app-head-save button').click();
    await fixture.whenStable();
    expect(showMessage.calls.mostRecent().args[0]).toBe('CUPPING.GONE');
    expect(setBrewCupping).not.toHaveBeenCalled();
    expect(modal.dismiss.calls.count()).toBe(0);
  });
});
