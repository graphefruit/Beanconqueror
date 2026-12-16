import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { CHOSEN_ROLE } from '../../../ui/choice-sheet/choice-sheet.component';
import { SanremoPlaceSheetComponent } from '../sanremo-place-sheet.component';

describe('SanremoPlaceSheetComponent', () => {
  let fixture: ComponentFixture<SanremoPlaceSheetComponent>;
  let modal: HTMLElement & { dismiss: jasmine.Spy };

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [provideTranslateService()],
      imports: [SanremoPlaceSheetComponent],
    });
    TestBed.overrideComponent(SanremoPlaceSheetComponent, {
      set: { schemas: [CUSTOM_ELEMENTS_SCHEMA] },
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      CLOSE: 'Schließen',
      SANREMO_BREW: {
        PLACE_TITLE: 'Platz wählen',
        PLACE: 'Platz {{place}}',
        PLACE_NAMED: 'Platz {{place}} · {{name}}',
        PLACE_NAMED_SPOKEN: 'Platz {{place}}, {{name}}',
        PLACE_GROUP_BUILTIN: 'Eingebaute Plätze',
        PLACE_GROUP_OWN: 'Weitere Plätze',
        PLACE_BUILTIN: 'eingebaut',
        PLACE_OWN: 'eigener Platz',
      },
    });
    translate.use('de');
    fixture = TestBed.createComponent(SanremoPlaceSheetComponent);
    fixture.componentRef.setInput('value', 12);
    fixture.componentRef.setInput('builtinNames', ['Blooming', 'Damian LRv3']);
    modal = Object.assign(document.createElement('ion-modal'), {
      dismiss: jasmine.createSpy('dismiss').and.resolveTo(true),
    });
    modal.append(fixture.nativeElement as HTMLElement);
    document.body.append(modal);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    modal.remove();
  });

  it('groups the built-in places apart from the further ones, each group named', () => {
    const groups = [...element().querySelectorAll('[role="group"]')];
    expect(
      groups.map((group) =>
        element()
          .querySelector(`[id="${group.getAttribute('aria-labelledby')}"]`)
          ?.textContent.trim(),
      ),
    ).toEqual(['Eingebaute Plätze', 'Weitere Plätze']);
    expect(groups[0].querySelectorAll('ion-radio').length).toBe(11);
    expect(groups[1].querySelectorAll('ion-radio').length).toBe(5);
  });

  it('names a place with a comma where it shows a dot', () => {
    const radios = [...element().querySelectorAll('ion-radio')];
    expect(radios[1].textContent).toContain('Platz 2 · Damian LRv3');
    expect(radios[1].getAttribute('aria-label')).toBe(
      'Platz 2, Damian LRv3, eingebaut',
    );
    expect(radios[2].getAttribute('aria-label')).toBe('Platz 3, eingebaut');
    expect(radios[11].getAttribute('aria-label')).toBe(
      'Platz 12, eigener Platz',
    );
  });

  it('marks the chosen place and closes with a new one', () => {
    const group = element().querySelector('ion-radio-group') as HTMLElement & {
      value: number;
    };
    expect(group.value).toBe(12);

    group.dispatchEvent(
      new CustomEvent('ionChange', { detail: { value: 13 } }),
    );
    expect(modal.dismiss).toHaveBeenCalledOnceWith(13, CHOSEN_ROLE);
  });

  it('stays open while the arrow keys move, and chooses with Enter', () => {
    const group = element().querySelector('ion-radio-group');
    group.dispatchEvent(
      new CustomEvent('ionChange', {
        detail: {
          value: 13,
          event: new KeyboardEvent('keydown', { key: 'ArrowDown' }),
        },
      }),
    );
    expect(modal.dismiss).not.toHaveBeenCalled();

    const radio = element().querySelectorAll('ion-radio')[12] as HTMLElement & {
      value: number;
    };
    radio.value = 13;
    radio.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    expect(modal.dismiss).toHaveBeenCalledOnceWith(13, CHOSEN_ROLE);
  });

  it('closes without a place from its close button', () => {
    element().querySelector<HTMLElement>('ion-buttons ion-button').click();
    expect(modal.dismiss).toHaveBeenCalledOnceWith(undefined, 'cancel');
  });
});
