import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { Device } from '@capacitor/device';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { Bean } from '../../../../classes/bean/bean';
import { BEAN_CODE_ACTION } from '../../../../enums/beans/beanCodeAction';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { NFC_PORT } from '../../../../services/ports/nfc-port';
import { ShareService } from '../../../../services/shareService/share-service.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIHelper } from '../../../../services/uiHelper';
import { UILog } from '../../../../services/uiLog';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { FakeNfcPort } from '../../../../test-utils/fake-nfc-port';
import { BeanInternalShareCodeGeneratorComponent } from '../bean-internal-share-code-generator.component';

describe('BeanInternalShareCodeGeneratorComponent', () => {
  let shareCode: jasmine.Spy;
  let nfc: FakeNfcPort;
  let android: boolean;
  let copyToClipboard: jasmine.Spy;
  let shareImage: jasmine.Spy;
  let showMessageWithDetails: jasmine.Spy;
  let announce: jasmine.Spy;
  let dismiss: jasmine.Spy;
  let fixture: ComponentFixture<BeanInternalShareCodeGeneratorComponent>;

  beforeEach(() => {
    shareCode = jasmine.createSpy('shareCode').and.resolveTo('3E95E1');
    nfc = new FakeNfcPort();
    android = true;
    copyToClipboard = jasmine.createSpy('copyToClipboard');
    shareImage = jasmine.createSpy('shareImage');
    showMessageWithDetails = jasmine
      .createSpy('showMessageWithDetails')
      .and.resolveTo();
    announce = jasmine.createSpy('announce').and.returnValue(true);
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    TestBed.configureTestingModule({
      imports: [BeanInternalShareCodeGeneratorComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: BeanCommands, useValue: { shareCode } },
        {
          provide: UIAlert,
          useValue: {
            withLoadingSpinner: <T>(action: () => Promise<T>) => action(),
            showMessageWithDetails,
          },
        },
        { provide: NFC_PORT, useValue: nfc },
        {
          provide: Platform,
          useValue: { is: (name: string) => (name === 'android') === android },
        },
        { provide: ShareService, useValue: { shareImage } },
        { provide: UIHelper, useValue: { copyToClipboard } },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
        {
          provide: UILog,
          useValue: { log: () => undefined, error: () => undefined },
        },
        { provide: ModalController, useValue: { dismiss } },
        { provide: Announcer, useValue: { announce } },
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

  /** The text of the outcome below "Write NFC tag". */
  function outcome(): string {
    const element = fixture.nativeElement as HTMLElement;
    return [...element.querySelectorAll('.nfc-result p, p.nfc-result')]
      .map((line) => line.textContent.trim())
      .join(' | ');
  }

  function nfcRow(): HTMLElement | null {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('ion-item'),
    ].find((item) => item.textContent.includes('Write NFC tag'));
  }

  it('writes the bean code and the chosen action as a tag link', async () => {
    const component = await open();
    component.action.set(BEAN_CODE_ACTION.REPEAT_LAST_BREW);

    const writing = component.writeNFC();
    await fixture.whenStable();
    expect(outcome()).toBe('Hold your phone to the tag.');
    nfc.present({});
    await writing;
    await fixture.whenStable();

    expect(nfc.written).toEqual([
      'https://beanconqueror.com/app/nfc/#3E95E1/REPEAT_LAST_BREW',
    ]);
    expect(outcome()).toBe(
      'NFC tag written | From now on the tin opens the app: hold your unlocked phone to the tag. | NTAG213/215 is enough; on metal tins use an on-metal tag.',
    );
    expect(announce).toHaveBeenCalledWith(
      'NFC tag written. From now on the tin opens the app: hold your unlocked phone to the tag.',
      'polite',
    );
  });

  // At 320 pt with large text the outcome below the QR code was off screen.
  it('shows the outcome at the top of the sheet and scrolls it into view', async () => {
    const scroll = spyOn(Element.prototype, 'scrollIntoView');
    const component = await open();
    await qrImage();

    const writing = component.writeNFC();
    nfc.present({});
    await writing;
    await fixture.whenStable();

    const element = fixture.nativeElement as HTMLElement;
    const result = element.querySelector('.nfc-result');
    expect(result.textContent).toContain('NFC tag written');
    expect(element.querySelector('ion-card').firstElementChild).toBe(result);
    // The spy hears every element of the page, also one that another spec left behind.
    const ofResult = scroll.calls
      .all()
      .filter(({ object }) => object === result);
    expect(ofResult.map(({ args }) => args)).toEqual([[{ block: 'nearest' }]]);
  });

  it('stops waiting for a tag when the page closes, so no other tag is overwritten', async () => {
    const component = await open();

    void component.writeNFC();
    await fixture.whenStable();
    expect(nfc.reading).toBeTrue();
    fixture.destroy();

    expect(nfc.present({})).toBeFalse();
    expect(nfc.written).toEqual([]);
    expect(announce).not.toHaveBeenCalledWith(
      jasmine.stringContaining('NFC tag written'),
      jasmine.anything(),
    );
  });

  it('stops waiting for a tag on "Cancel"', async () => {
    const component = await open();

    void component.writeNFC();
    await fixture.whenStable();
    await component.dismiss();

    expect(nfc.reading).toBeFalse();
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it('sends older iPhones to "Scan pack" after writing', async () => {
    android = false;
    spyOn(Device, 'getInfo').and.resolveTo({
      model: 'iPhone10,6',
    } as Awaited<ReturnType<typeof Device.getInfo>>);
    const component = await open();

    const writing = component.writeNFC();
    await fixture.whenStable();
    expect(outcome()).withContext('iOS shows its own sheet').toBe('');
    nfc.present({});
    await writing;
    await fixture.whenStable();

    expect(nfc.prompts).toEqual(['Hold your phone to the tag.']);
    expect(outcome()).toContain(
      'Open “Scan pack” and hold your phone to the tin.',
    );
  });

  it('says in words why a tag was not written', async () => {
    nfc.writeError = 'Tag is read only.';
    const component = await open();

    const writing = component.writeNFC();
    nfc.present({});
    await writing;
    await fixture.whenStable();

    expect(outcome()).toBe('The tag is write-protected. Use another tag.');
  });

  it('writes NFC on its button in ink, as large as a fingertip', async () => {
    await open();
    const host = fixture.nativeElement as HTMLElement;
    host.style.setProperty('--bq-text-primary', 'rgb(1, 2, 3)');
    host.style.setProperty('--bq-touch-target', '44px');

    const button = Array.from(host.querySelectorAll('ion-button')).find(
      (one) => one.textContent.trim() === 'NFC',
    );
    const style = getComputedStyle(button);

    expect(style.getPropertyValue('--color').trim()).toBe('rgb(1, 2, 3)');
    expect([style.minWidth, style.minHeight]).toEqual(['44px', '44px']);
  });

  it('says nothing when the sheet was closed', async () => {
    const component = await open();

    const writing = component.writeNFC();
    nfc.end('cancelled');
    await writing;
    await fixture.whenStable();

    expect(outcome()).toBe('');
    expect(component.writing()).toBeFalse();
  });

  it('offers no NFC tag where the device cannot read one', async () => {
    nfc.current = 'none';
    await open();
    await qrImage();

    expect(nfcRow()).toBeUndefined();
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
