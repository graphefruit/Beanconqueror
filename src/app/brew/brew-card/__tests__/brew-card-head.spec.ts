import { TestBed } from '@angular/core/testing';

import { refreshTextScale } from '../../../../classes/angular/text-scale';
import { BrewLineComponent } from '../brew-card-head';

describe('BrewLineComponent', () => {
  afterEach(() => {
    document.documentElement.style.fontSize = '';
    refreshTextScale(document);
  });

  function whiteSpaceAt(fontSize: string): string {
    document.documentElement.style.fontSize = fontSize;
    refreshTextScale(document);
    const fixture = TestBed.createComponent(BrewLineComponent);
    fixture.componentRef.setInput('line', {
      pieces: [
        { parts: [{ shown: '18 g' }, { shown: '36 g' }], word: 'Getränk' },
      ],
      spoken: 'Dosis 18 Gramm, Getränk 36 Gramm',
    });
    fixture.detectChanges();
    return getComputedStyle(fixture.nativeElement as HTMLElement).whiteSpace;
  }

  it('keeps its pieces in one line at the text size of the system', () => {
    expect(whiteSpaceAt('')).toBe('nowrap');
  });

  it('stacks its pieces from 130 % text instead of cutting them off', () => {
    expect(whiteSpaceAt('130%')).toBe('normal');
    expect(whiteSpaceAt('125%')).toBe('nowrap');
  });
});
