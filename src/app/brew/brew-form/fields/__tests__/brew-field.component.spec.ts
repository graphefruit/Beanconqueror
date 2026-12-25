import { TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import {
  BREW_FIELDS,
  type BrewFieldKey,
} from '../../../../../stores/brews/brew-fields';
import type { FieldView } from '../../../../../stores/brews/field-view';
import type { Told } from '../../told';
import { BrewFieldComponent } from '../brew-field.component';
import { SPEED } from './example-fields';

describe('BrewFieldComponent', () => {
  function drawn(view: FieldView) {
    const fixture = TestBed.createComponent(BrewFieldComponent);
    const told: Told[] = [];
    fixture.componentInstance.told.subscribe((what) => told.push(what));
    fixture.componentRef.setInput('view', view);
    fixture.detectChanges();
    return { element: fixture.nativeElement as HTMLElement, told };
  }

  beforeEach(() =>
    TestBed.configureTestingModule({ providers: [provideTranslateService()] }),
  );

  it('hands a field on to the part for its kind', () => {
    const PARTS: Readonly<Record<string, readonly string[]>> = {
      'app-field-choice': ['choice', 'choices', 'moment'],
      'app-field-clock': ['clock'],
      // By their names, what has keys of its own for its number.
      'app-field-amount': ['amount', 'tds', 'calculated_extraction_yield'],
    };
    for (const key of Object.keys(BREW_FIELDS) as BrewFieldKey[]) {
      const { kind } = BREW_FIELDS[key];
      const [part] = Object.entries(PARTS).find(([, of]) =>
        [kind, key].some((one) => of.includes(one)),
      ) ?? ['app-field-cell'];

      const { element } = drawn({ ...SPEED, key });

      expect(element.firstElementChild.localName).withContext(key).toBe(part);
    }
  });

  it('hands on what that tells, and makes no box of its own', () => {
    const { element, told } = drawn({
      ...SPEED,
      key: 'bean_weight_in',
      tools: ['scale'],
    });

    element.querySelector('button').click();

    expect(told).toEqual([
      { do: 'take', field: 'bean_weight_in', from: 'scale' },
    ]);
    expect(getComputedStyle(element).display).toBe('contents');
  });
});
