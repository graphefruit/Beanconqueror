import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { UIAnalytics } from '../../../../../services/uiAnalytics';
import { RoastingMachineDetailComponent } from '../roasting-machine-detail.component';

describe('RoastingMachineDetailComponent', () => {
  let dismiss: jasmine.Spy;
  let trackEvent: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    trackEvent = jasmine.createSpy('trackEvent');
    TestBed.configureTestingModule({
      imports: [RoastingMachineDetailComponent],
      providers: [
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: UIAnalytics, useValue: { trackEvent } },
      ],
    });
  });

  it('shows the name and the notes of the machine it was opened with', () => {
    const fixture = TestBed.createComponent(RoastingMachineDetailComponent);
    fixture.componentRef.setInput('roastingMachine', {
      name: 'Gene Café',
      note: 'Drum',
      finished: false,
      attachments: [],
      config: { uuid: 'gene' },
    });
    fixture.detectChanges();

    const values = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll(
        '.field-value, pre',
      ),
    ].map((value) => value.textContent);
    expect(values).toEqual(['Gene Café', 'Drum']);
  });

  it('tracks the view and closes as its own dialog', () => {
    const fixture = TestBed.createComponent(RoastingMachineDetailComponent);
    const detail = fixture.componentInstance;

    detail.ionViewWillEnter();
    detail.dismiss();

    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      RoastingMachineDetailComponent.COMPONENT_ID,
    );
  });
});
