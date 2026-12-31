import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { PiecesComponent } from '../pieces.component';

@Component({
  imports: [PiecesComponent],
  template: `<div [style.width.px]="width()">
    <app-pieces [pieces]="pieces()" />
  </div>`,
})
class HostComponent {
  public readonly width = signal(400);
  public readonly pieces = signal<readonly string[]>([
    'Brasilien',
    'Cerrado Mineiro',
    'Bourbon',
    'natural',
  ]);
}

describe('PiecesComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const element = () => fixture.nativeElement as HTMLElement;
  const box = () =>
    element().querySelector('app-pieces').getBoundingClientRect();
  const dots = () => [...element().querySelectorAll<HTMLElement>('.dot')];
  const pieces = () => [...element().querySelectorAll<HTMLElement>('.piece')];

  beforeEach(() => {
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(element());
    fixture.detectChanges();
  });

  afterEach(() => element().remove());

  it('shows the pieces with a dot between them and a comma for screen readers', () => {
    expect(pieces().map((piece) => piece.textContent)).toEqual([
      'Brasilien',
      'Cerrado Mineiro',
      'Bourbon',
      'natural',
    ]);
    expect(
      dots().every((dot) => dot.getAttribute('aria-hidden') === 'true'),
    ).toBeTrue();
    expect(element().querySelectorAll('.visually-hidden').length).toBe(3);
  });

  it('shows no dot at the start or the end of a wrapped line', () => {
    fixture.componentInstance.width.set(150);
    fixture.detectChanges();
    const left = box().left;
    const lines = new Set(
      pieces().map((piece) => piece.getBoundingClientRect().top),
    );
    expect(lines.size).toBeGreaterThan(1);
    dots().forEach((dot, at) => {
      const rect = dot.getBoundingClientRect();
      const piece = pieces()[at].getBoundingClientRect();
      // A dot is either left of the box (clipped) or after text on its line.
      expect(rect.right <= left + 0.5 || rect.left > left + 1).toBeTrue();
      // It stays on the line of the piece it leads.
      expect(Math.abs(rect.top - piece.top)).toBeLessThan(2);
    });
    // The first dot of every line lies outside the box.
    for (const top of lines) {
      const first = pieces().findIndex(
        (piece) => piece.getBoundingClientRect().top === top,
      );
      expect(dots()[first].getBoundingClientRect().right).toBeLessThanOrEqual(
        left + 0.5,
      );
    }
  });

  it('sets the pieces from quietFrom on quieter, the dot before them too', () => {
    const quiet = TestBed.createComponent(PiecesComponent);
    quiet.componentRef.setInput('pieces', ['250 g', '15.2 %', 'Nano 7']);
    quiet.componentRef.setInput('quietFrom', 2);
    quiet.detectChanges();

    const items = [
      ...(quiet.nativeElement as HTMLElement).querySelectorAll('.item'),
    ];
    expect(items.map((item) => item.classList.contains('quiet'))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('lets one piece stand out, and not the dot before it', () => {
    const accented = TestBed.createComponent(PiecesComponent);
    accented.componentRef.setInput('pieces', ['14 g left', 'almost empty']);
    accented.componentRef.setInput('accentAt', 1);
    document.body.append(accented.nativeElement as HTMLElement);
    accented.detectChanges();
    const weights = (selector: string) =>
      [
        ...(accented.nativeElement as HTMLElement).querySelectorAll(selector),
      ].map((part) => getComputedStyle(part).fontWeight);

    expect(weights('.piece')).toEqual(['400', '600']);
    expect(weights('.dot')).toEqual(['400', '400']);
    (accented.nativeElement as HTMLElement).remove();
  });
});
