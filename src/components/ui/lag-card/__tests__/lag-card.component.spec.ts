import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LagCardComponent, lagDots } from '../lag-card.component';

@Component({
  imports: [LagCardComponent],
  template: `<app-lag-card
    cardId="p1"
    title="Nachlauf 0,90 s · eingespielt"
    [program]="program()"
    origin="gelernt aus 12 Shots"
    [misses]="misses()"
    alt="Letzte 2 Shots: 1 innerhalb ±0,5 g, Mittel +0,1 g"
    [hint]="hint()"
    resetLabel="Zurücksetzen auf 0,90 s"
    [changeLabel]="changeLabel()"
    (resetTapped)="resets = resets + 1"
    (changed)="changes = changes + 1"
  />`,
})
class HostComponent {
  public readonly program = signal('');
  public readonly misses = signal<readonly number[]>([0.8, -0.2]);
  public readonly hint = signal('');
  public readonly changeLabel = signal('');
  public resets = 0;
  public changes = 0;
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
    expect(dots[8]).toEqual({ x: 85, y: 24 - 0.3 * 8, hit: true });
    expect(dots[9]).toEqual({ x: 95, y: 44, hit: false });
  });

  it('puts a single shot at the start', () => {
    expect(lagDots([-0.6])).toEqual([{ x: 5, y: 28.8, hit: false }]);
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

  it('heads the card with the program and puts the value below', () => {
    const { fixture, element } = setup();
    fixture.componentInstance.program.set('Programm 1');
    fixture.detectChanges();

    expect(element.querySelector('h3')?.textContent?.trim()).toBe('Programm 1');
    expect(element.querySelector('.value')?.textContent?.trim()).toBe(
      'Nachlauf 0,90 s · eingespielt',
    );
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

  it('reports Reset and Change', () => {
    const { fixture, element } = setup();
    expect(element.querySelector('.outline')).toBeNull();
    fixture.componentInstance.changeLabel.set('Ändern');
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('.text')?.click();
    element.querySelector<HTMLButtonElement>('.outline')?.click();

    expect(fixture.componentInstance.resets).toBe(1);
    expect(fixture.componentInstance.changes).toBe(1);
  });
});
