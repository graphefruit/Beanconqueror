import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { CHOSEN_ROLE } from '../../../../components/ui/choice-sheet/choice-sheet.component';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { MILL_MODELS } from '../../../../stores/mills/mill-models';
import {
  MillModelSheetComponent,
  OTHER_MODEL,
} from '../mill-model-sheet.component';

describe('MillModelSheetComponent', () => {
  let fixture: ComponentFixture<MillModelSheetComponent>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };
  let announce: jasmine.Spy;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function search(value: string): void {
    element()
      .querySelector('ion-searchbar')
      ?.dispatchEvent(new CustomEvent('ionInput', { detail: { value } }));
    fixture.detectChanges();
  }

  function radios(): HTMLElement[] {
    return [...element().querySelectorAll<HTMLElement>('ion-radio')];
  }

  beforeEach(() => {
    announce = jasmine.createSpy('announce').and.returnValue(true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: Announcer, useValue: { announce } },
      ],
    });
    TestBed.overrideComponent(MillModelSheetComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      MILL_MODEL_FOUND_ONE: '1 model found',
      MILL_MODEL_FOUND_OTHER: '{{count}} models found',
      MILL_MODEL_NONE: 'No model for “{{query}}”.',
      MILL_SCALE_SUMMARY_CLICKS: 'Clicks {{min}} to {{max}}',
    });
    translate.use('en');
    fixture = TestBed.createComponent(MillModelSheetComponent);
    fixture.componentRef.setInput('value', 'comandante-c40');
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    modal.append(element());
    document.body.append(modal);
    fixture.detectChanges();
  });

  afterEach(() => modal.remove());

  it('puts "Other grinder" first, then every model by maker with its scale', () => {
    expect(radios().length).toBe(MILL_MODELS.length + 1);
    expect(radios()[0].textContent).toContain('MILL_MODEL_OTHER_GRINDER');
    expect(
      [...element().querySelectorAll('h2')].map((head) =>
        head.textContent?.trim(),
      ),
    ).toContain('Comandante');
    const c40 = radios().find((radio) =>
      radio.textContent?.includes('C40 MK4'),
    );
    expect(c40?.textContent).toContain('Clicks 0 to 40');
  });

  it('finds "mahlkoenig", says the count, and keeps "Other grinder" without matches', () => {
    search('mahlkoenig ek');
    expect(
      radios().map((radio) => radio.querySelector('.label')?.textContent),
    ).toEqual(['MILL_MODEL_OTHER_GRINDER', 'Mahlkönig EK43']);
    expect(announce).toHaveBeenCalledWith(
      '1 model found',
      'polite',
      'mill-model-count',
    );

    search('xyz');
    expect(radios().length).toBe(1);
    expect(element().querySelector('.empty')?.textContent?.trim()).toBe(
      'No model for “xyz”.',
    );
    expect(announce).toHaveBeenCalledWith(
      '0 models found',
      'polite',
      'mill-model-count',
    );
  });

  it('closes with the tapped model, also the one chosen already, but not on an arrow key', () => {
    const niche = radios().find((radio) =>
      radio.textContent?.includes('Niche Zero'),
    );
    niche?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }),
    );
    expect(modal.dismiss).not.toHaveBeenCalled();
    niche?.click();
    radios()
      .find((radio) => radio.textContent?.includes('C40 MK4'))
      ?.click();
    expect(modal.dismiss.calls.allArgs()).toEqual([
      ['niche-zero', CHOSEN_ROLE],
      ['comandante-c40', CHOSEN_ROLE],
    ]);
  });

  it('chooses with Enter or Space, and closes without a model by the close button', () => {
    radios()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(modal.dismiss).toHaveBeenCalledWith(OTHER_MODEL, CHOSEN_ROLE);
    radios()[0].dispatchEvent(
      new KeyboardEvent('keydown', { key: 'a', bubbles: true }),
    );
    element().querySelector<HTMLElement>('app-sheet-head .close').click();
    expect(modal.dismiss.calls.allArgs()).toEqual([
      [OTHER_MODEL, CHOSEN_ROLE],
      [undefined, 'cancel'],
    ]);
  });

  it('gives the search the focus once shown', () => {
    const searchbar = element().querySelector(
      'ion-searchbar',
    ) as HTMLElement & {
      setFocus?: () => Promise<void>;
    };
    const setFocus = jasmine.createSpy('setFocus').and.resolveTo();
    searchbar.setFocus = setFocus;
    fixture.componentInstance.ionViewDidEnter();
    expect(setFocus).toHaveBeenCalled();
  });
});
