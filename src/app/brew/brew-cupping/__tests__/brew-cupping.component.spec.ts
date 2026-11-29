import {
  Component,
  input,
  output,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { Bean } from '../../../../classes/bean/bean';
import { Brew } from '../../../../classes/brew/brew';
import { CuppingRadarComponent } from '../../../../components/cupping-radar/cupping-radar.component';
import { ICupping } from '../../../../interfaces/cupping/iCupping';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UILog } from '../../../../services/uiLog';
import { UIToast } from '../../../../services/uiToast';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { BrewCommands } from '../../../../stores/brews/brew-commands';
import { FlavorPickerResult } from '../../brew-flavor-picker/brew-flavor-picker.component';
import { BrewCuppingComponent } from '../brew-cupping.component';

@Component({ selector: 'cupping-radar', template: '' })
class RadarStubComponent {
  readonly cupping = input<ICupping>();
  readonly cuppingChange = output<ICupping>();
}

describe('BrewCuppingComponent', () => {
  let fixture: ComponentFixture<BrewCuppingComponent>;
  let stored: Brew;
  let storedBean: Bean;
  let storedBrews: Map<string, Brew>;
  let storedBeans: Map<string, Bean>;
  let logError: jasmine.Spy;
  let pickerResult: (result: FlavorPickerResult | { dismissed: true }) => void;
  let updateBrew: jasmine.Spy;
  let updateBean: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let toast: jasmine.Spy;
  let alert: jasmine.Spy;
  let create: jasmine.Spy;
  let pickerOpened: Promise<void>;

  beforeEach(() => {
    stored = new Brew();
    stored.config.uuid = 'brew-1';
    stored.cupped_flavor = {
      predefined_flavors: { 4: true },
      custom_flavors: ['Hibiscus', 'Plum'],
    };
    storedBean = new Bean();
    storedBean.config.uuid = 'bean-1';
    storedBrews = new Map([['brew-1', stored]]);
    storedBeans = new Map([['bean-1', storedBean]]);
    logError = jasmine.createSpy('error');
    updateBrew = jasmine.createSpy('setCupping').and.resolveTo(true);
    updateBean = jasmine.createSpy('setCupping').and.resolveTo(true);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    toast = jasmine.createSpy('showInfoToast');
    alert = jasmine.createSpy('showMessage').and.resolveTo();
    let markOpened: () => void;
    pickerOpened = new Promise((resolve) => (markOpened = resolve));
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () =>
          new Promise((resolve) => {
            markOpened();
            pickerResult = (data) => resolve({ data });
          }),
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideTranslateService(),
        {
          provide: ModalController,
          useValue: { create, dismiss },
        },
        {
          provide: UIBrewStorage,
          useValue: { getByUUID: (uuid: string) => storedBrews.get(uuid) },
        },
        { provide: BeanStore, useValue: { byUuid: () => storedBeans } },
        { provide: UILog, useValue: { error: logError } },
        { provide: BrewCommands, useValue: { setCupping: updateBrew } },
        { provide: BeanCommands, useValue: { setCupping: updateBean } },
        { provide: UIAlert, useValue: { showMessage: alert } },
        { provide: UIToast, useValue: { showInfoToast: toast } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
    TestBed.overrideComponent(BrewCuppingComponent, {
      remove: { imports: [CuppingRadarComponent] },
      add: { imports: [RadarStubComponent] },
    });
  });

  async function open(props: { brew?: Brew; bean?: Bean }): Promise<void> {
    fixture = TestBed.createComponent(BrewCuppingComponent);
    for (const [name, value] of Object.entries(props)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.autoDetectChanges();
    await fixture.whenStable();
    // Ionic enters the view after the first check, outside of any check.
    fixture.componentInstance.ionViewWillEnter();
    await fixture.whenStable();
  }

  const labels = () =>
    fixture.debugElement
      .queryAll(By.css('ion-card ion-label'))
      .map((each) => (each.nativeElement as HTMLElement).textContent.trim());
  const lines = () =>
    fixture.debugElement
      .queryAll(By.css('ion-card ion-item'))
      .map((each) => (each.nativeElement as HTMLIonItemElement).lines);

  it('shows the stored aromas once Ionic enters the view', async () => {
    await open({ brew: stored });

    expect(labels()).toEqual(['Hibiscus', 'Plum', 'CUPPING_4']);
    expect(lines()).toEqual(['none', 'inset', 'none', 'none', 'none']);
  });

  it('shows the aromas taken in the picker and saves them with the brew', async () => {
    await open({ brew: stored });
    const tasted = fixture.componentInstance.tasteFlavors();
    await pickerOpened;
    pickerResult({ customFlavors: ['Lime'], selectedFlavors: { 11: true } });
    await tasted;
    await fixture.whenStable();

    expect(labels()).toEqual(['Lime', 'CUPPING_11']);
    await fixture.componentInstance.updateBrew();
    expect(updateBrew).toHaveBeenCalledOnceWith('brew-1', stored.cupping, {
      custom_flavors: ['Lime'],
      predefined_flavors: { 11: true },
    });
    expect(toast).toHaveBeenCalledOnceWith('TOAST_BREW_EDITED_SUCCESSFULLY');
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('keeps the aromas when the picker is cancelled', async () => {
    await open({ brew: stored });
    const tasted = fixture.componentInstance.tasteFlavors();
    await pickerOpened;
    pickerResult({ dismissed: true });
    await tasted;
    await fixture.whenStable();

    expect(labels()).toEqual(['Hibiscus', 'Plum', 'CUPPING_4']);
  });

  it('drops removed aromas and saves the bean without them', async () => {
    storedBean.cupped_flavor = {
      predefined_flavors: { 4: true, 11: true },
      custom_flavors: ['Hibiscus', 'Plum'],
    };
    await open({ bean: storedBean });
    fixture.componentInstance.deleteCustomFlavor(0);
    fixture.componentInstance.deletePredefinedFlavor('4');
    await fixture.whenStable();

    expect(labels()).toEqual(['Plum', 'CUPPING_11']);
    expect(storedBean.cupped_flavor.custom_flavors).toEqual([
      'Hibiscus',
      'Plum',
    ]);
    await fixture.componentInstance.updateBrew();
    expect(updateBrew).not.toHaveBeenCalled();
    expect(updateBean).toHaveBeenCalledOnceWith('bean-1', storedBean.cupping, {
      custom_flavors: ['Plum'],
      predefined_flavors: { 11: true },
    });
  });

  it('hands the cupping to the radar and saves what it changes', async () => {
    await open({ brew: stored });
    fixture.componentInstance.segment.set('cupping');
    await fixture.whenStable();
    const radar = fixture.debugElement.query(By.css('cupping-radar'));
    const changed: ICupping = { ...stored.cupping, body: 7 };
    radar.triggerEventHandler('cuppingChange', changed);

    expect(fixture.componentInstance.cupping()).toBe(changed);
    await fixture.componentInstance.updateBrew();
    expect(updateBrew.calls.mostRecent().args[1]).toEqual(changed);
  });

  it('stays open with the cupping and reports it when it could not be saved', async () => {
    updateBrew.and.resolveTo(false);
    await open({ brew: stored });
    fixture.componentInstance.deleteCustomFlavor(0);

    await fixture.componentInstance.updateBrew();

    expect(alert).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(toast).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(fixture.componentInstance.flavor()?.custom_flavors).toEqual([
      'Plum',
    ]);
  });

  it('stores nothing when it is cancelled', async () => {
    await open({ bean: storedBean });
    fixture.componentInstance.deleteCustomFlavor(0);

    await fixture.componentInstance.dismiss();

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(updateBean).not.toHaveBeenCalled();
    expect(updateBrew).not.toHaveBeenCalled();
  });

  it('stays open with the bean cupping when it could not be saved', async () => {
    updateBean.and.resolveTo(false);
    await open({ bean: storedBean });
    fixture.componentInstance.setCupping({ ...storedBean.cupping, body: 3 });

    await fixture.componentInstance.updateBrew();

    expect(alert).toHaveBeenCalledOnceWith(
      'STORAGE_SAVE_FAILED',
      undefined,
      undefined,
      true,
    );
    expect(toast).not.toHaveBeenCalled();
    expect(dismiss).not.toHaveBeenCalled();
    expect(fixture.componentInstance.cupping()?.body).toBe(3);
  });

  it('saves once when save is tapped again while it saves', async () => {
    await open({ brew: stored });

    await Promise.all([
      fixture.componentInstance.updateBrew(),
      fixture.componentInstance.updateBrew(),
    ]);

    expect(updateBrew).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledTimes(1);
  });

  it('can save again after a save failed', async () => {
    updateBrew.and.resolveTo(false);
    await open({ brew: stored });
    await fixture.componentInstance.updateBrew();
    updateBrew.and.resolveTo(true);

    await fixture.componentInstance.updateBrew();

    expect(updateBrew).toHaveBeenCalledTimes(2);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  for (const kind of ['brew', 'bean'] as const) {
    it(`closes instead of failing when the ${kind} is gone`, async () => {
      storedBrews.clear();
      storedBeans.clear();

      await open(kind === 'brew' ? { brew: stored } : { bean: storedBean });

      expect(logError).toHaveBeenCalledTimes(1);
      expect(dismiss).toHaveBeenCalledTimes(1);
      expect(fixture.componentInstance.flavor()).toBeUndefined();
    });
  }
});
