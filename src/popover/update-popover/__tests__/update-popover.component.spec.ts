import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { UpdatePopoverComponent } from '../update-popover.component';

describe('UpdatePopoverComponent', () => {
  let fixture: ComponentFixture<UpdatePopoverComponent>;
  let dismiss: jasmine.Spy;

  async function open(platform: string): Promise<void> {
    dismiss = jasmine.createSpy('dismiss');
    TestBed.configureTestingModule({
      imports: [UpdatePopoverComponent],
      providers: [
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: ModalController, useValue: { dismiss } },
        {
          provide: Platform,
          useValue: { is: (name: string) => name === platform },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      NEXT: 'Next',
      UNDERSTOOD: 'Understood',
      UPDATE_TEXT_TITLE_TITLE: {
        '1.0.0': {
          TITLE: 'One',
          DESCRIPTION: ['Everywhere', '[ANDROID]Android', '[IOS]iOS'],
        },
        '2.0.0': { TITLE: 'Two', DESCRIPTION: ['<b>Bold</b>', ''] },
      },
    });
    translate.use('en');
    fixture = TestBed.createComponent(UpdatePopoverComponent);
    fixture.componentRef.setInput('versions', ['1.0.0', '2.0.0']);
    await fixture.whenStable();
  }

  function shown(): HTMLElement {
    return Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'swiper-slide > div',
      ),
    ).find((slide) => slide.style.display === 'block');
  }

  function points(): string[] {
    return Array.from(shown().querySelectorAll('li')).map((li) =>
      li.textContent.trim(),
    );
  }

  it('shows the news for this platform, one version after the other', async () => {
    await open('android');
    expect(shown().querySelector('ion-title').textContent.trim()).toBe('One');
    expect(points()).toEqual(['Everywhere', 'Android']);

    const element = fixture.nativeElement as HTMLElement;
    const content = element.querySelector('ion-content') as HTMLElement & {
      scrollToTop: () => Promise<void>;
    };
    content.scrollToTop = () => Promise.resolve();
    shown().querySelector<HTMLElement>('ion-button').click();
    await fixture.whenStable();

    expect(shown().querySelector('ion-title').textContent.trim()).toBe('Two');
    const items = shown().querySelectorAll('li');
    expect(items[0].innerHTML).toBe('<b>Bold</b>');
    expect(items[0].style.listStyleType).toBe('none');
    expect(items[1].style.listStyleType).toBe('none');

    shown().querySelector<HTMLElement>('ion-button').click();
    expect(dismiss).toHaveBeenCalledWith(
      { dismissed: true },
      undefined,
      'update-popover',
    );
  });

  it('shows the iOS lines on iOS', async () => {
    await open('ios');
    expect(points()).toEqual(['Everywhere', 'iOS']);
  });
});
