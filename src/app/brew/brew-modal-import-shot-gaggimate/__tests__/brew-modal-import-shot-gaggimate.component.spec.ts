import {
  Component,
  input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { GaggimateDevice } from '../../../../classes/preparationDevice/gaggimate/gaggimateDevice';
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewModalImportShotGaggimateComponent } from '../brew-modal-import-shot-gaggimate.component';

@Component({
  selector: 'graph-display-card',
  template: '<div style="height: 100px"></div>',
  host: { style: 'display: block' },
})
class GraphStubComponent {
  public readonly gaggimateHistoryData = input<unknown>();
}

/** Answers like the device, after a round trip. */
function answer<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value)));
}

const SHOTS = [
  { id: 12, timestamp: 1_700_000_200, profile: 'Classic' },
  { id: 11, timestamp: 1_700_000_100, profile: 'Turbo' },
];

describe('BrewModalImportShotGaggimateComponent', () => {
  let fixture: ComponentFixture<BrewModalImportShotGaggimateComponent>;
  let dismiss: jasmine.Spy;

  async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
    }
  }

  async function open(importedShotId = 0): Promise<HTMLElement> {
    fixture = TestBed.createComponent(BrewModalImportShotGaggimateComponent);
    fixture.componentRef.setInput('gaggimateDevice', {
      getRecentShots: () => answer(JSON.stringify(SHOTS)),
      getLatestShotsToImport: () => 10,
      getShotSlog: () => answer({ samples: [], version: 1 }),
      getShotNotesFile: () => answer(null),
      getAllShots: () => answer(SHOTS),
      maxShotVersionSupported: 1,
    });
    fixture.componentRef.setInput('importedShotId', importedShotId);
    const element = fixture.nativeElement as HTMLElement;
    element.style.cssText =
      'display: flex; flex-direction: column; height: 800px; width: 400px';
    document.body.appendChild(element);
    fixture.autoDetectChanges();
    await settle();
    return element;
  }

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.overrideComponent(BrewModalImportShotGaggimateComponent, {
      remove: { imports: [GraphDisplayCardComponent] },
      add: { imports: [GraphStubComponent] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideIonicAngular(),
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIAlert,
          useValue: { showMessage: jasmine.createSpy().and.resolveTo() },
        },
        { provide: UIHelper, useValue: { formateDate: () => '' } },
      ],
    });
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    fixture.destroy();
  });

  it('shows the shots and hides the spinner once they are loaded', async () => {
    const element = await open();

    expect(element.querySelector('ion-spinner')).toBeNull();
    expect(element.querySelectorAll('ion-item').length).toBe(2);
  });

  it('preselects the shot imported before, so it can be chosen again', async () => {
    const element = await open(11);

    const choose = element.querySelectorAll<HTMLIonButtonElement>(
      'ion-footer ion-button',
    )[1];
    expect(choose.disabled).toBeFalse();
    fixture.componentInstance.choose();
    expect(dismiss).toHaveBeenCalledOnceWith(
      {
        choosenData: jasmine.objectContaining({ id: 11 }),
        dismissed: true,
      },
      undefined,
      BrewModalImportShotGaggimateComponent.COMPONENT_ID,
    );
  });
});
