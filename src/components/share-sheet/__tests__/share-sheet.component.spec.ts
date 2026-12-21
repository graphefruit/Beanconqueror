import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import {
  provideTranslateService,
  TranslatePipe,
  TranslateService,
} from '@ngx-translate/core';

import { ShareService } from '../../../services/shareService/share-service.service';
import { SHARE_PALETTES } from '../../brew-share/share-palettes';
import {
  SHARE_IMAGE_WIDTH,
  ShareSheetComponent,
} from '../share-sheet.component';

describe('ShareSheetComponent', () => {
  let fixture: ComponentFixture<ShareSheetComponent>;
  let shareElementAsImage: jasmine.Spy;
  let modal: HTMLElement & { dismiss: jasmine.Spy };

  beforeEach(() => {
    shareElementAsImage = jasmine
      .createSpy('shareElementAsImage')
      .and.resolveTo('shared');
    TestBed.overrideComponent(ShareSheetComponent, {
      set: { imports: [TranslatePipe], schemas: [NO_ERRORS_SCHEMA] },
    });
    TestBed.configureTestingModule({
      imports: [ShareSheetComponent],
      providers: [
        provideTranslateService(),
        { provide: ShareService, useValue: { shareElementAsImage } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      SHARE: 'Share',
      SHARE_CARD: {
        COLOURS: 'Colour',
        COLOUR_CARAMEL: 'Caramel',
        COLOUR_APP_LIGHT: 'App light',
        COLOUR_APP_DARK: 'App dark',
        COLOUR_SAGE: 'Sage',
        FAILED: 'The image could not be shared. Please try again.',
      },
    });
    translate.use('en');

    // The sheet closes the modal it sits in; Ionic may hide what is inside
    // one that is not presented, so only the tests that close move in.
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    document.body.appendChild(modal);
    fixture = TestBed.createComponent(ShareSheetComponent);
    fixture.componentRef.setInput('title', 'Share brew');
    fixture.componentRef.setInput('description', 'Image of the brew: V60');
    fixture.componentRef.setInput('palette', SHARE_PALETTES[1]);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    modal.remove();
  });

  const host = () => fixture.nativeElement as HTMLElement;
  const radios = () =>
    host().querySelectorAll<HTMLButtonElement>('[role="radio"]');
  const button = () => host().querySelector<HTMLElement>('.share-go');
  const picture = () => host().querySelector<HTMLElement>('[role="img"]');

  const inModal = () => modal.appendChild(host());

  /** Ionic draws its content once its elements have started. */
  async function rendered(): Promise<void> {
    await new Promise((resolve) =>
      requestAnimationFrame(() => setTimeout(resolve)),
    );
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function share(): Promise<void> {
    button().click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('offers the colours as a group of radios named by its heading, the chosen one ringed', () => {
    const group = host().querySelector('[role="radiogroup"]');
    expect(
      document.getElementById(group.getAttribute('aria-labelledby'))
        .textContent,
    ).toBe('Colour');
    expect(
      [...radios()].map((radio) => radio.getAttribute('aria-label')),
    ).toEqual(['Caramel', 'App light', 'App dark', 'Sage']);
    expect([...radios()].map((radio) => radio.tabIndex)).toEqual([
      -1, 0, -1, -1,
    ]);
    expect(group.textContent).toContain('App light');

    radios()[0].click();
    fixture.detectChanges();

    expect(fixture.componentInstance.palette().id).toBe('caramel');
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    expect(picture().style.getPropertyValue('--share-frame')).toBe('#825634');
  });

  it('moves the choice with the arrow keys, round at the ends', async () => {
    await rendered();
    radios()[1].focus();
    radios()[1].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.palette().id).toBe('caramel');

    radios()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.palette().id).toBe('sage');
    expect(document.activeElement).toBe(radios()[3]);
  });

  it('names the picture, draws the brand with its logo, 4:5 or 9:16', async () => {
    await rendered();
    expect(picture().getAttribute('aria-label')).toBe('Image of the brew: V60');
    const brand = picture().querySelector('.share-brand');
    expect(brand.textContent.trim()).toBe('BeanConqueror');
    expect(brand.querySelector('svg').getAttribute('aria-hidden')).toBe('true');
    const ratio = () => {
      const box = picture().getBoundingClientRect();
      return box.height / box.width;
    };
    expect(ratio()).toBeCloseTo(1.25, 1);

    fixture.componentRef.setInput('tall', true);
    fixture.detectChanges();
    expect(ratio()).toBeCloseTo(16 / 9, 1);
  });

  it('shares the picture 1080 pixels wide and closes once shared', async () => {
    inModal();
    await share();

    expect(shareElementAsImage).toHaveBeenCalledOnceWith(
      picture(),
      SHARE_IMAGE_WIDTH,
    );
    expect(SHARE_IMAGE_WIDTH).toBe(1080);
    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'shared');
  });

  it('stays open without a word when the share dialog is cancelled', async () => {
    inModal();
    shareElementAsImage.and.resolveTo('cancelled');

    await share();

    expect(modal.dismiss).not.toHaveBeenCalled();
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('says above "Share" when sharing failed, and "Share" stays ready', async () => {
    inModal();
    shareElementAsImage.and.resolveTo('failed');

    await share();

    expect(modal.dismiss).not.toHaveBeenCalled();
    const alert = host().querySelector('[role="alert"]');
    expect(alert.textContent).toContain('The image could not be shared.');
    expect(
      alert.compareDocumentPosition(button()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(button().classList).not.toContain('share-busy');

    shareElementAsImage.and.resolveTo('shared');
    await share();
    expect(host().querySelector('[role="alert"]')).toBeNull();
  });

  it('shares nothing while a part of the picture is still drawn, or a share runs', async () => {
    fixture.componentRef.setInput('ready', false);
    fixture.detectChanges();
    expect(button().getAttribute('aria-busy')).toBe('true');
    await share();
    expect(shareElementAsImage).not.toHaveBeenCalled();

    fixture.componentRef.setInput('ready', true);
    fixture.detectChanges();
    let finish: (outcome: string) => void = () => undefined;
    shareElementAsImage.and.returnValue(
      new Promise((resolve) => (finish = resolve)),
    );
    button().click();
    button().click();
    expect(shareElementAsImage).toHaveBeenCalledTimes(1);
    finish('cancelled');
    await fixture.whenStable();
  });

  it('closes from the button of its head', () => {
    inModal();
    // The head passes the button it was closed with.
    (
      fixture.componentInstance as unknown as {
        close(from: EventTarget | null): void;
      }
    ).close(button());
    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});
