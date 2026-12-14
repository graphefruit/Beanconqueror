import { TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { SaveLineComponent } from '../save-line.component';

describe('SaveLineComponent', () => {
  it('saves on a tap and stays off while busy', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { SAVE: 'Speichern' });
    translate.use('de');
    const fixture = TestBed.createComponent(SaveLineComponent);
    const save = jasmine.createSpy('save');
    fixture.componentInstance.save.subscribe(save);
    fixture.detectChanges();
    const button = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLIonButtonElement>('ion-button');

    expect(button.textContent?.trim()).toBe('Speichern');
    expect(button.disabled).toBeFalse();
    button.click();
    expect(save).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(button.disabled).toBeTrue();
  });
});
