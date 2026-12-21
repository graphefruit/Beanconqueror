import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../assets/i18n/en.json';
import { UIHelper } from '../../../services/uiHelper';
import { WhatsNewNews } from '../whats-new-news';
import {
  WHATS_NEW_MODAL_ID,
  WhatsNewPopoverComponent,
} from '../whats-new-popover.component';

/** Text as a reader gets it: whitespace collapsed. */
function readable(element: Element | null | undefined): string {
  return (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

describe('WhatsNewPopoverComponent', () => {
  let fixture: ComponentFixture<WhatsNewPopoverComponent>;
  let dismiss: jasmine.Spy;
  let navigateByUrl: jasmine.Spy;
  let unsubscribe: jasmine.Spy;
  let hardwareBack: () => void;

  async function open(inputs: Record<string, unknown>): Promise<void> {
    fixture = TestBed.createComponent(WhatsNewPopoverComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
  }

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function understood(): HTMLElement {
    return element().querySelector<HTMLElement>('ion-footer ion-button');
  }

  /** The cross in the header; Ionic hands its name on to its inner button. */
  function cross(): HTMLElement {
    return element().querySelector<HTMLElement>('ion-header ion-button');
  }

  beforeEach(() => {
    dismiss = jasmine.createSpy('dismiss').and.resolveTo(true);
    navigateByUrl = jasmine.createSpy('navigateByUrl').and.resolveTo(true);
    unsubscribe = jasmine.createSpy('unsubscribe');
    TestBed.configureTestingModule({
      imports: [WhatsNewPopoverComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        { provide: Router, useValue: { navigateByUrl } },
        { provide: UIHelper, useValue: {} },
        {
          provide: WhatsNewNews,
          useValue: {
            news: (version: string) => ({
              version,
              label: version.slice(0, 3),
              topics: [],
            }),
          },
        },
        {
          provide: Platform,
          useValue: {
            backButton: {
              subscribeWithPriority: (
                _priority: number,
                run: (next: () => void) => void,
              ) => {
                hardwareBack = () => run(() => undefined);
                return { unsubscribe };
              },
            },
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  it('names the missed versions after the one seen last', async () => {
    await open({ versions: ['9.0.0', '8.8.0'], after: '8.7.0' });

    expect(readable(element().querySelector('h1'))).toBe("What's new");
    expect(readable(element().querySelector('.sub'))).toBe('After version 8.7');
    expect(element().querySelectorAll('app-whats-new-list h2').length).toBe(2);
    // Nothing backed up at this start: no way to the backup.
    expect(element().querySelector('.backup')).toBeNull();
  });

  it('names the one version shown', async () => {
    await open({ versions: ['9.0.0'], after: '8.8.0' });

    expect(readable(element().querySelector('.sub'))).toBe('Version 9.0');
  });

  it('names no version seen when none ever was', async () => {
    await open({ versions: ['8.8.0', '8.7.0'] });

    expect(element().querySelector('.sub')).toBeNull();
  });

  it('starts the reader at the title', async () => {
    await open({ versions: ['9.0.0'] });

    expect(document.activeElement).toBe(element().querySelector('h1'));
  });

  it('closes with "Understood" and the cross', async () => {
    await open({ versions: ['9.0.0'] });

    expect(readable(understood())).toBe('Understood');
    understood().click();
    cross().click();
    expect(dismiss.calls.allArgs()).toEqual([
      [undefined, undefined, WHATS_NEW_MODAL_ID],
      [undefined, undefined, WHATS_NEW_MODAL_ID],
    ]);
    // Closed once, back no longer reaches it.
    expect(unsubscribe).toHaveBeenCalled();
  });

  it('closes on hardware back', async () => {
    await open({ versions: ['9.0.0'] });

    hardwareBack();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      WHATS_NEW_MODAL_ID,
    );
  });

  it('leads to the backup made before the update', async () => {
    await open({ versions: ['9.0.0'], backedUp: true });
    const row = element().querySelector<HTMLElement>('.backup ion-item');

    expect(readable(row)).toBe('Backed up before the update');
    row.click();
    await fixture.whenStable();

    expect(dismiss).toHaveBeenCalledOnceWith(
      undefined,
      undefined,
      WHATS_NEW_MODAL_ID,
    );
    expect(navigateByUrl).toHaveBeenCalledOnceWith(
      '/home/profile/settings/daten',
    );
  });
});
