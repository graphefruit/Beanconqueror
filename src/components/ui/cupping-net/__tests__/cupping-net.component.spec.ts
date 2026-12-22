import { TestBed } from '@angular/core/testing';

import { CuppingNetComponent } from '../cupping-net.component';

describe('CuppingNetComponent', () => {
  function draw(values: (number | null)[], labels: string[] = []): HTMLElement {
    const fixture = TestBed.createComponent(CuppingNetComponent);
    fixture.componentRef.setInput('values', values);
    fixture.componentRef.setInput('labels', labels);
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
  });

  it('marks each set feature from the first one on, also on the small net', () => {
    expect(draw(Array(10).fill(null)).querySelectorAll('.dot').length).toBe(0);
    const one = [5, null, null, null, null, null, null, null, null, null];
    const dot = draw(one).querySelector('.dot');
    // Half way up the axis that points to the top.
    expect([dot.getAttribute('cx'), dot.getAttribute('cy')]).toEqual([
      '50',
      '30',
    ]);
    const two = [5, 7, null, null, null, null, null, null, null, null];
    expect(draw(two).querySelectorAll('.dot').length).toBe(2);
  });

  it('keeps the dots on the area once all are set', () => {
    const net = draw(Array(10).fill(5));
    expect(net.querySelectorAll('.dot').length).toBe(10);
    // Drawn after the area, so the area never covers them.
    expect(net.querySelector('.area ~ .dot')).not.toBeNull();
  });

  it('draws larger dots on the small net, which stands at about 80 px', () => {
    const labels = Array.from({ length: 10 }, (_, index) => `A${index}`);
    const radius = (net: HTMLElement) =>
      Number(net.querySelector('.dot').getAttribute('r'));
    expect(radius(draw(Array(10).fill(5)))).toBeGreaterThan(
      radius(draw(Array(10).fill(5), labels)),
    );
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
