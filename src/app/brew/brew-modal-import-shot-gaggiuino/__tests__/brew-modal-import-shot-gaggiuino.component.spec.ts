import {
  Component,
  input,
  provideZonelessChangeDetection,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, provideIonicAngular } from '@ionic/angular';

import { provideTranslateService } from '@ngx-translate/core';

import { GaggiuinoDevice } from '../../../../classes/preparationDevice/gaggiuino/gaggiuinoDevice';
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { UIAlert } from '../../../../services/uiAlert';
import { UIHelper } from '../../../../services/uiHelper';
import { BrewModalImportShotGaggiuinoComponent } from '../brew-modal-import-shot-gaggiuino.component';

@Component({
  selector: 'graph-display-card',
  template: '<div style="height: 100px"></div>',
  host: { style: 'display: block' },
})
class GraphStubComponent {
  public readonly gaggiuinoHistoryData = input<unknown>();
}

/** Answers like the device, after a round trip. */
function answer<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value)));
}

describe('BrewModalImportShotGaggiuinoComponent', () => {
  let fixture: ComponentFixture<BrewModalImportShotGaggiuinoComponent>;

  async function settle(): Promise<void> {
    for (let i = 0; i < 8; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await fixture.whenStable();
    }
  }

  beforeEach(() => {
    TestBed.overrideComponent(BrewModalImportShotGaggiuinoComponent, {
      remove: { imports: [GraphDisplayCardComponent] },
      add: { imports: [GraphStubComponent] },
    });
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideIonicAngular(),
        provideTranslateService(),
        { provide: ModalController, useValue: { dismiss: () => undefined } },
        {
          provide: UIAlert,
          useValue: {
            showLoadingSpinner: () => Promise.resolve(),
            hideLoadingSpinner: () => Promise.resolve(),
          },
        },
        { provide: UIHelper, useValue: { formateDate: () => '' } },
      ],
    });
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    fixture.destroy();
  });

  it('shows the last shots once the machine answers', async () => {
    fixture = TestBed.createComponent(BrewModalImportShotGaggiuinoComponent);
    fixture.componentRef.setInput('gaggiuinoDevice', {
      getLastShotId: () => answer(2),
      getShotData: (id: number) =>
        answer({
          timestamp: 1_700_000_000 + id,
          profile: { name: `Profile ${id}` },
          datapoints: { timeInShot: [] },
        }),
    });
    const element = fixture.nativeElement as HTMLElement;
    element.style.cssText =
      'display: flex; flex-direction: column; height: 800px; width: 400px';
    document.body.appendChild(element);
    fixture.autoDetectChanges();
    await settle();

    const titles = [...element.querySelectorAll('ion-item h2')].map((h) =>
      h.textContent.replace(/\s+/g, ' ').trim(),
    );
    expect(titles).toEqual(['Profile 2 (2)', 'Profile 1 (1)']);
  });
});
