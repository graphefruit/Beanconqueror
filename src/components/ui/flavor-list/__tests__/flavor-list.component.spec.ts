import { TestBed } from '@angular/core/testing';

import { FlavorListComponent } from '../flavor-list.component';

describe('FlavorListComponent', () => {
  it('sets a dot in the colour before an aroma of the wheel and "·" before an own one', () => {
    const fixture = TestBed.createComponent(FlavorListComponent);
    fixture.componentRef.setInput('items', [
      { key: 'p4', label: 'Limette', color: '#A0D165' },
      { key: 'p5', label: 'Grapefruit', color: '#F9F6A3' },
      { key: 'c0', label: 'Malz' },
    ]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const dotted = [...element.querySelectorAll<HTMLElement>('.dotted')];
    expect(dotted.map((item) => item.textContent)).toEqual([
      'Limette',
      'Grapefruit',
    ]);
    expect(dotted[0].style.getPropertyValue('--fc')).toBe('#A0D165');
    expect(element.textContent.replace(/\s+/g, ' ').trim()).toBe(
      'Limette · Grapefruit · Malz',
    );
  });
});
