import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LagCardComponent, lagDots } from '../lag-card.component';

@Component({
  imports: [LagCardComponent],
  template: `<app-lag-card
    cardId="p1"
    title="Nachlauf 0,90 s · eingespielt"
    origin="gelernt aus 12 Shots"
    [misses]="misses()"
    alt="Letzte 2 Shots: 1 innerhalb ±0,5 g, Mittel +0,1 g"
    [hint]="hint()"
    resetLabel="Zurücksetzen auf 0,90 s"
    [plain]="plain()"
    [heading]="heading()"
    (resetTapped)="resets = resets + 1"
  />`,
})
class HostComponent {
  public readonly misses = signal<readonly number[]>([0.8, -0.2]);
  public readonly hint = signal('');
  public readonly plain = signal(false);
  public readonly heading = signal('');
  public resets = 0;
}

function setup() {
  TestBed.configureTestingModule({ imports: [HostComponent] });
  const fixture = TestBed.createComponent(HostComponent);
  fixture.detectChanges();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

describe('lagDots', () => {
  it('spreads the last ten shots across and keeps them in the chart', () => {
    const misses = [9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.3, -9];
    const dots = lagDots(misses);

    expect(dots.length).toBe(10);
    expect(dots[0].x).toBe(5);
    expect(dots[9].x).toBe(95);
    expect(dots[8]).toEqual({ x: 85, y: 28 - 0.3 * 14, hit: true });
    expect(dots[9]).toEqual({ x: 95, y: 51, hit: false });
  });

  it('puts a single shot at the start', () => {
    expect(lagDots([-0.6])).toEqual([{ x: 5, y: 36.4, hit: false }]);
  });
});

describe('LagCardComponent', () => {
  it('is a region named by its title, with the chart as a sentence', () => {
    const { element } = setup();
    const card: HTMLElement =
      element.querySelector<HTMLElement>('app-lag-card');
    const title = card.querySelector('h3') as HTMLElement;

    expect(card.getAttribute('role')).toBe('region');
    expect(card.getAttribute('aria-labelledby')).toBe(title.id);
    expect(title.textContent?.trim()).toBe('Nachlauf 0,90 s · eingespielt');
    expect(card.querySelector('.chart')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(card.querySelectorAll('.dot').length).toBe(2);
    expect(card.querySelectorAll('.dot.hit').length).toBe(1);
    expect(card.textContent).toContain('Letzte 2 Shots');
  });

  it('can have a heading over its value, and is named by both', async () => {
    const { fixture, element } = setup();
    fixture.componentInstance.heading.set('Nachlauf, gelernt');
    await fixture.whenStable();
    const card = element.querySelector<HTMLElement>('app-lag-card');

    expect(card.querySelector('h3')?.textContent?.trim()).toBe(
      'Nachlauf, gelernt',
    );
    expect(
      card
        .getAttribute('aria-labelledby')
        .split(' ')
        .map((id) => card.querySelector(`#${id}`)?.textContent?.trim()),
    ).toEqual(['Nachlauf, gelernt', 'Nachlauf 0,90 s · eingespielt']);
  });

  it('leaves out the chart without shots and shows a hint', () => {
    const { fixture, element } = setup();
    fixture.componentInstance.misses.set([]);
    fixture.componentInstance.hint.set('Die Shots streuen.');
    fixture.detectChanges();

    expect(element.querySelector('.chart')).toBeNull();
    expect(element.textContent).not.toContain('Letzte 2 Shots');
    expect(element.textContent).toContain('Die Shots streuen.');
  });

  it('reports Reset', () => {
    const { fixture, element } = setup();

    element.querySelector<HTMLButtonElement>('.text')?.click();

    expect(fixture.componentInstance.resets).toBe(1);
  });

  it('is no card within a sheet, and its reset is a button as wide as it', async () => {
    const { fixture, element } = setup();
    fixture.componentInstance.plain.set(true);
    await fixture.whenStable();
    const card = element.querySelector<HTMLElement>('app-lag-card');
    const reset = card.querySelector('button');

    expect(getComputedStyle(card).borderTopWidth).toBe('0px');
    expect(reset.classList).toContain('bq-outline-pill');
    reset.click();
    expect(fixture.componentInstance.resets).toBe(1);
  });
});
