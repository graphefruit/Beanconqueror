import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { PREPARATION_TYPES } from '../../../../enums/preparations/preparationTypes';
import { environment } from '../../../../environments/environment';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { offeredPreparationTypes } from '../../../../stores/preparations/preparation-rules';
import { PreparationAddTypeComponent } from '../../preparation-add-type/preparation-add-type.component';
import { PreparationAddComponent } from '../preparation-add.component';

describe('PreparationAddComponent', () => {
  let create: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let added: boolean;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    added = true;
    create = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onDidDismiss: () => Promise.resolve({ data: { added } }),
      }),
    );
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [PreparationAddComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { create, dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function render(hideToast?: boolean) {
    const fixture = TestBed.createComponent(PreparationAddComponent);
    if (hideToast !== undefined) {
      fixture.componentRef.setInput('hide_toast_message', hideToast);
    }
    await fixture.whenStable();
    return fixture;
  }

  it('offers a card with icon and name for each type that is switched on', async () => {
    const element = (await render()).nativeElement as HTMLElement;
    const cards = [...element.querySelectorAll('ion-card')];
    const offered = offeredPreparationTypes(environment.FEATURES_ACTIVE);

    expect(cards.length).toBe(offered.length);
    expect(cards[0].textContent?.trim()).toBe(en.PREPARATION_TYPE_ADD_CUSTOM);
    expect(cards[0].querySelector('ion-icon')?.getAttribute('name')).toBe(
      'beanconqueror-preparation-custom',
    );
    const v60 = offered.findIndex(
      (choice) => choice.type === PREPARATION_TYPES.V60,
    );
    expect(cards[v60].textContent?.trim()).toBe(en.PREPARATION_TYPE_V60);
    expect(cards[v60].querySelector('ion-icon')?.getAttribute('name')).toBe(
      offered[v60].icon,
    );
  });

  it('opens the form of the chosen type and closes after it added a method', async () => {
    const fixture = await render(true);

    await fixture.componentInstance.choosePreparation(PREPARATION_TYPES.V60);

    expect(create.calls.mostRecent().args[0]).toEqual(
      jasmine.objectContaining({
        component: PreparationAddTypeComponent,
        componentProps: {
          type: PREPARATION_TYPES.V60,
          hide_toast_message: true,
        },
      }),
    );
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      PreparationAddComponent.COMPONENT_ID,
    );
    fixture.componentInstance.ionViewWillEnter();
    expect(trackEvent).toHaveBeenCalledTimes(2);
  });

  it('stays open when the form was left without adding', async () => {
    added = false;
    const fixture = await render();

    await fixture.componentInstance.choosePreparation(PREPARATION_TYPES.V60);

    expect(
      (create.calls.mostRecent().args[0] as { componentProps: object })
        .componentProps,
    ).toEqual({ type: PREPARATION_TYPES.V60, hide_toast_message: false });
    expect(dismiss).not.toHaveBeenCalled();
  });
});
