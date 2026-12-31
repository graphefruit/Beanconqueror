import { Component, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { CardValue, CardValuesComponent } from '../card-values.component';

@Component({
  imports: [CardValuesComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<app-card-values [values]="values" />`,
})
class HostComponent {
  protected readonly values: readonly CardValue[] = [
    {
      key: 'dose',
      label: 'Dose',
      shown: '18 g',
      figure: { number: '18', unit: 'g' },
    },
    { key: 'mill', label: 'Grinder', shown: 'Comandante C40' },
  ];
}

describe('CardValuesComponent with the fonts of the app', () => {
  it('sets a number in the digits font, its unit and a name in the text font', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const font = (selector: string) =>
      getComputedStyle(
        (fixture.nativeElement as HTMLElement).querySelector(selector),
      ).fontFamily;

    expect(font('[data-key=dose] .piece')).toMatch(/^"BQ Digits", Inter/);
    expect(font('[data-key=dose] .unit')).toMatch(/^Inter/);
    expect(font('[data-key=mill] dd')).not.toContain('BQ Digits');
  });
});
