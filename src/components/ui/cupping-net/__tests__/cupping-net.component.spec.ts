import { TestBed } from '@angular/core/testing';

import { CuppingNetComponent } from '../cupping-net.component';

describe('CuppingNetComponent', () => {
  function draw(
    values: (number | null)[],
    labels: string[] = [],
    dots = false,
  ): HTMLElement {
    const fixture = TestBed.createComponent(CuppingNetComponent);
    fixture.componentRef.setInput('values', values);
    fixture.componentRef.setInput('labels', labels);
    fixture.componentRef.setInput('dots', dots);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('is a picture only', () => {
    expect(
      draw(Array(10).fill(5)).querySelector('svg').getAttribute('aria-hidden'),
    ).toBe('true');
  });

  it('draws the area only when every feature is set', () => {
    expect(draw(Array(10).fill(5)).querySelector('.area')).not.toBeNull();
    const part = [5, null, null, null, null, null, null, null, null, null];
    expect(draw(part).querySelector('.area')).toBeNull();
    expect(draw(part).querySelectorAll('.dot').length).toBe(0);
  });

  it('marks the set features of a partial sheet where asked', () => {
    const part = [5, 7, null, null, null, null, null, null, null, null];
    expect(draw(part, [], true).querySelectorAll('.dot').length).toBe(2);
  });

  it('names the axes of the large net on their sides', () => {
    const labels = Array.from({ length: 10 }, (_, index) => `A${index}`);
    const texts = [...draw(Array(10).fill(5), labels).querySelectorAll('text')];
    expect(texts.length).toBe(10);
    expect(texts[0].getAttribute('text-anchor')).toBe('middle');
    expect(texts[1].getAttribute('text-anchor')).toBe('start');
    expect(texts[9].getAttribute('text-anchor')).toBe('end');
  });
});
