import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { ValuePair, ValueRowComponent } from '../value-row.component';

@Component({
  imports: [ValueRowComponent],
  template: `<app-value-row [values]="values()" />`,
})
class HostComponent {
  public readonly values = signal<readonly ValuePair[]>([
    { label: 'BREWS', value: '12' },
    { label: 'LAST', value: '–' },
  ]);
}

describe('ValueRowComponent', () => {
  it('shows each value under its translated label, in order', async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', { BREWS: 'Brühungen', LAST: 'Zuletzt' });
    translate.use('de');
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const pairs = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('.pair'),
    ].map((pair) => (pair as HTMLElement).innerText.replace(/\s+/g, ' '));
    expect(pairs).toEqual(['Brühungen 12', 'Zuletzt –']);

    fixture.componentInstance.values.set([{ label: 'BREWS', value: '13' }]);
    fixture.detectChanges();
    expect(
      (fixture.nativeElement as HTMLElement).querySelectorAll('.pair').length,
    ).toBe(1);
  });
});
