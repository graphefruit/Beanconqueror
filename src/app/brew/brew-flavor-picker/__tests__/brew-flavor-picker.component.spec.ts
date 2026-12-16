import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { CuppingFlavorsComponent } from '../../../../components/cupping-flavors/cupping-flavors.component';
import { IFlavor } from '../../../../interfaces/flavor/iFlavor';
import { BrewFlavorPickerComponent } from '../brew-flavor-picker.component';

describe('BrewFlavorPickerComponent', () => {
  let fixture: ComponentFixture<BrewFlavorPickerComponent>;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
      ],
    });
  });

  function open(flavor: IFlavor): void {
    fixture = TestBed.createComponent(BrewFlavorPickerComponent);
    fixture.componentRef.setInput('flavor', flavor);
    fixture.detectChanges();
  }

  const flavors = () =>
    fixture.debugElement.query(By.directive(CuppingFlavorsComponent));
  const button = (label: string) =>
    fixture.debugElement
      .queryAll(By.css('ion-footer ion-button'))
      .find(
        (each) =>
          (each.nativeElement as HTMLElement).textContent.trim() === label,
      );

  it('hands the aromas to the wheel at once', () => {
    const flavor: IFlavor = {
      predefined_flavors: { 3: true },
      custom_flavors: ['Cherry'],
    };
    open(flavor);
    expect(
      (flavors().componentInstance as CuppingFlavorsComponent).flavor(),
    ).toBe(flavor);
    expect(
      (flavors().nativeElement as HTMLElement).querySelector('ion-chip')
        .textContent,
    ).toContain('Cherry');
  });

  it('saves the aromas as the wheel last handed them on', () => {
    open({ predefined_flavors: { 3: true }, custom_flavors: [] });
    flavors().triggerEventHandler('flavorChange', {
      predefined_flavors: { 4: true },
      custom_flavors: ['Plum'],
    });
    button('SAVE').triggerEventHandler('click');

    expect(dismiss).toHaveBeenCalledOnceWith(
      { customFlavors: ['Plum'], selectedFlavors: { 4: true } },
      undefined,
      BrewFlavorPickerComponent.COMPONENT_ID,
    );
  });

  it('saves the aromas unchanged, without unticked ones', () => {
    const flavor: IFlavor = {
      predefined_flavors: { 3: true, 4: false },
      custom_flavors: ['Cherry'],
    };
    open(flavor);
    button('SAVE').triggerEventHandler('click');

    expect(dismiss).toHaveBeenCalledOnceWith(
      { customFlavors: ['Cherry'], selectedFlavors: { 3: true } },
      undefined,
      BrewFlavorPickerComponent.COMPONENT_ID,
    );
    expect(flavor.predefined_flavors).toEqual({ 3: true, 4: false });
  });

  it('closes without aromas on cancel', () => {
    open({ predefined_flavors: {}, custom_flavors: [] });
    button('CANCEL').triggerEventHandler('click');
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      BrewFlavorPickerComponent.COMPONENT_ID,
    );
  });
});
