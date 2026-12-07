import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { BEAN_CODE_ACTION } from '../../../../enums/beans/beanCodeAction';
import { NfcService } from '../../../../services/nfcService/nfc-service.service';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { BeanInternalShareCodeGeneratorComponent } from '../bean-internal-share-code-generator.component';

describe('BeanInternalShareCodeGeneratorComponent', () => {
  let shareCode: jasmine.Spy;
  let writeNFCData: jasmine.Spy;
  let copyToClipboard: jasmine.Spy;
  let shareImage: jasmine.Spy;
  let showMessageWithDetails: jasmine.Spy;
  let fixture: ComponentFixture<BeanInternalShareCodeGeneratorComponent>;

  beforeEach(() => {
    shareCode = jasmine.createSpy('shareCode').and.resolveTo('3E95E1');
    writeNFCData = jasmine.createSpy('writeNFCData');
    copyToClipboard = jasmine.createSpy('copyToClipboard');
    shareImage = jasmine.createSpy('shareImage');
    showMessageWithDetails = jasmine
      .createSpy('showMessageWithDetails')
      .and.resolveTo();
    TestBed.configureTestingModule({
      imports: [
        BeanInternalShareCodeGeneratorComponent,
        TranslateModule.forRoot(),
      ],
      providers: [
        provideZonelessChangeDetection(),
        { provide: BeanCommands, useValue: { shareCode } },
        {
          provide: UIAlert,
          useValue: {
            withLoadingSpinner: <T>(action: () => Promise<T>) => action(),
            showMessageWithDetails,
          },
        },
        { provide: NfcService, useValue: { writeNFCData } },
        { provide: ShareService, useValue: { shareImage } },
        { provide: UIHelper, useValue: { copyToClipboard } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UILog,
          useValue: { log: () => undefined, error: () => undefined },
        },
        { provide: ModalController, useValue: { dismiss: () => undefined } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  async function open(): Promise<BeanInternalShareCodeGeneratorComponent> {
    const bean = Object.assign(new Bean(), { name: 'Alpha Filter' });
    bean.config.uuid = 'alpha';
    fixture = TestBed.createComponent(BeanInternalShareCodeGeneratorComponent);
    fixture.componentRef.setInput('bean', bean);
    fixture.autoDetectChanges();
    await fixture.componentInstance.ionViewDidEnter();
    await fixture.whenStable();
    return fixture.componentInstance;
  }

  /** The QR code is drawn after the code is known. */
  async function qrImage(): Promise<HTMLImageElement> {
    const element = fixture.nativeElement as HTMLElement;
    for (let i = 0; i < 50 && !element.querySelector('img'); i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      await fixture.whenStable();
    }
    return element.querySelector('img');
  }

  it('takes the code of the bean from the bean commands', async () => {
    const component = await open();

    expect(shareCode).toHaveBeenCalledOnceWith('alpha');
    expect(component.qrData()).toBe(
      'beanconqueror://int/bean/3E95E1/START_BREW',
    );
  });

  it('shows the QR code with a name for screen readers', async () => {
    const component = await open();

    let image = await qrImage();
    expect(image.src).toMatch(/^data:image\/png;base64,/);
    expect(image.alt).toBe('QR code of Alpha Filter: Start brew');

    component.action.set(BEAN_CODE_ACTION.REPEAT_LAST_BREW);
    await fixture.whenStable();
    image = await qrImage();
    expect(image.alt).toBe('QR code of Alpha Filter: Repeat last brew');
  });

  it('tells the user when the QR code cannot be drawn', async () => {
    // More data than a QR code holds makes the encoder fail.
    shareCode.and.resolveTo('X'.repeat(5000));

    await open();
    for (let i = 0; i < 50 && showMessageWithDetails.calls.count() === 0; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }

    expect(showMessageWithDetails).toHaveBeenCalledOnceWith(
      'ERROR_OCCURED',
      jasmine.objectContaining({ message: jasmine.stringMatching(/too big/) }),
    );
    expect((fixture.nativeElement as HTMLElement).querySelector('img'))
      .withContext('no image without a QR code')
      .toBeNull();
  });

  it('shows nothing when the code could not be saved', async () => {
    shareCode.and.resolveTo(undefined);

    const component = await open();

    expect(component.qrData()).toBe('');
    expect((fixture.nativeElement as HTMLElement).querySelector('ion-card'))
      .withContext('no card without a code')
      .toBeNull();
  });

  it('writes the bean code and the chosen action as a tag link', async () => {
    const component = await open();
    component.action.set(BEAN_CODE_ACTION.REPEAT_LAST_BREW);

    component.writeNFC();

    expect(writeNFCData).toHaveBeenCalledOnceWith(
      'https://beanconqueror.com/app/nfc/#3E95E1/REPEAT_LAST_BREW',
    );
  });

  it('copies the link and shares the image', async () => {
    const component = await open();
    await qrImage();

    component.copyNotesToClipboard();
    component.download();

    expect(copyToClipboard).toHaveBeenCalledOnceWith(
      'beanconqueror://int/bean/3E95E1/START_BREW',
    );
    expect(shareImage).toHaveBeenCalledOnceWith(component.imageSrc());
  });
});
