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
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../../services/uiBrewStorage';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';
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
  let pickerResult: (result: FlavorPickerResult | { dismissed: true }) => void;
  let updateBrew: jasmine.Spy;
  let updateBean: jasmine.Spy;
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
    updateBrew = jasmine.createSpy('updateBrew').and.resolveTo();
    updateBean = jasmine.createSpy('updateBean').and.resolveTo();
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
          useValue: { create, dismiss: () => Promise.resolve(true) },
        },
        {
          provide: UIBrewStorage,
          useValue: { getByUUID: () => stored, update: updateBrew },
        },
        {
          provide: UIBeanStorage,
          useValue: { getByUUID: () => storedBean, update: updateBean },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: (value: unknown) => structuredClone(value) },
        },
        { provide: UIToast, useValue: { showInfoToast: () => undefined } },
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
    expect(updateBrew).toHaveBeenCalledTimes(1);
    expect(
      (updateBrew.calls.mostRecent().args[0] as Brew).cupped_flavor,
    ).toEqual({ custom_flavors: ['Lime'], predefined_flavors: { 11: true } });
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
    expect(updateBean).toHaveBeenCalledTimes(1);
    expect(
      (updateBean.calls.mostRecent().args[0] as Bean).cupped_flavor,
    ).toEqual({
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
    expect((updateBrew.calls.mostRecent().args[0] as Brew).cupping).toEqual(
      changed,
    );
  });
});
