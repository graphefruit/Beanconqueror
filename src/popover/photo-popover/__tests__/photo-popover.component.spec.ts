import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { PhotoPopoverComponent } from '../photo-popover.component';

describe('PhotoPopoverComponent', () => {
  let fixture: ComponentFixture<PhotoPopoverComponent>;
  let dismiss: jasmine.Spy;

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: UIFileHelper,
          useValue: { getInternalFileSrc: () => Promise.resolve('') },
        },
      ],
    });
    fixture = TestBed.createComponent(PhotoPopoverComponent);
  });

  const slides = (): number =>
    (fixture.nativeElement as HTMLElement).querySelectorAll('swiper-slide')
      .length;

  it('shows one slide per photo of the entry', async () => {
    const bean = new Bean();
    bean.attachments = [
      'https://example.com/a.png',
      'https://example.com/b.png',
    ];
    fixture.componentRef.setInput('data', bean);
    await fixture.whenStable();
    expect(slides()).toBe(2);
  });

  it('shows no slider without photos', async () => {
    fixture.componentRef.setInput('data', new Bean());
    await fixture.whenStable();
    expect(
      (fixture.nativeElement as HTMLElement).querySelector('swiper-container'),
    ).toBeNull();
  });

  it('closes itself with Back', async () => {
    await fixture.whenStable();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLElement>('app-header-dismiss-button ion-button')
      .click();
    expect(dismiss).toHaveBeenCalledOnceWith(
      { dismissed: true },
      undefined,
      PhotoPopoverComponent.COMPONENT_ID,
    );
  });
});
