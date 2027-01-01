import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import en from '../../../../assets/i18n/en.json';
import { CardExtrasComponent } from '../card-extras.component';

describe('CardExtrasComponent', () => {
  it('has a switch for each part under the heading that names them, and says what the form lacks', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideTranslateService()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
    const fixture = TestBed.createComponent(
      CardExtrasComponent<'photo' | 'note'>,
    );
    fixture.componentRef.setInput('heading', 'Always on the card');
    fixture.componentRef.setInput('rows', [
      { key: 'photo', name: 'Photo', on: true, offForm: false },
      { key: 'note', name: 'Notes', on: false, offForm: true },
    ]);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const switched: object[] = [];
    fixture.componentInstance.switched.subscribe((one) => switched.push(one));

    expect(
      element.querySelector('[role=group]')?.getAttribute('aria-labelledby'),
    ).toBe(element.querySelector('h2')?.id);
    expect(
      [...element.querySelectorAll('.hint')].map((hint) =>
        hint.textContent?.trim(),
      ),
    ).toEqual([en.CARD_LEVEL_OFF_FORM]);
    element
      .querySelector('[data-extra=note] ion-toggle')
      .dispatchEvent(
        new CustomEvent('ionChange', { detail: { checked: true } }),
      );
    expect(switched).toEqual([{ key: 'note', on: true }]);
  });
});
