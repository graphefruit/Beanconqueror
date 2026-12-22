import { TestBed } from '@angular/core/testing';

import { BeanRestLine } from '../bean-card-texts';
import { BeanRestComponent } from '../bean-rest.component';

describe('BeanRestComponent', () => {
  const rest: BeanRestLine = {
    fills: [1, 1, 1, 0.71],
    low: false,
    portions: false,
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

  it('fills each segment as far as the rest reaches, the last in part', () => {
    const fixture = TestBed.createComponent(BeanRestComponent);
    fixture.componentRef.setInput('rest', rest);
    const host = fixture.nativeElement as HTMLElement;
    // The spacing of the theme, which a test page does not load.
    host.style.setProperty('--bq-space-1', '4px');
    host.style.setProperty('--bq-space-4', '16px');
    document.body.appendChild(host);
    fixture.detectChanges();

    const widths = [...host.querySelectorAll<HTMLElement>('.bars i')].map(
      (segment) =>
        Math.round(
          (segment.querySelector('b').getBoundingClientRect().width /
            segment.getBoundingClientRect().width) *
            100,
        ),
    );
    host.remove();
    expect(widths).toEqual([100, 100, 100, 71]);
  });

  it('shows no segments without them, as for a bag of several frozen portions', () => {
    const fixture = TestBed.createComponent(BeanRestComponent);
    fixture.componentRef.setInput('rest', {
      ...rest,
      fills: undefined,
      portions: true,
    });
    fixture.detectChanges();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('.bars'),
    ).toBeNull();
  });
});
