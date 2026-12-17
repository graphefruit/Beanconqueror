import { TestBed } from '@angular/core/testing';

import { BeanRestLine } from '../bean-card-texts';
import { BeanRestComponent } from '../bean-rest.component';

describe('BeanRestComponent', () => {
  const rest: BeanRestLine = {
    level: 3,
    low: false,
    frozen: false,
    strong: '2.400 g',
    quiet: 'von 3.000 g',
    dot: false,
    spoken: 'Rest 2.400 von 3.000 Gramm',
  };

  it('moves the bag below the rest where the card is too narrow, the rest kept whole', () => {
    const fixture = TestBed.createComponent(BeanRestComponent);
    fixture.componentRef.setInput('rest', rest);
    const host = fixture.nativeElement as HTMLElement;
    // As narrow as the head of a card at 200 % on a small phone.
    host.style.width = '120px';
    host.style.fontSize = '28px';
    fixture.detectChanges();

    const strong = host.querySelector<HTMLElement>('.strong');
    const quiet = host.querySelector<HTMLElement>('.quiet');
    expect(quiet.getBoundingClientRect().right).toBeLessThanOrEqual(
      host.getBoundingClientRect().right + 0.5,
    );
    expect(strong.getClientRects().length).toBe(1);
  });
});
