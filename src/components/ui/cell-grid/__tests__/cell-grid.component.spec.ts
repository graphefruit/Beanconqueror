import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { provideTranslateService } from '@ngx-translate/core';

import { CellComponent } from '../../cell/cell.component';
import { CellGridComponent } from '../cell-grid.component';

@Component({
  imports: [CellGridComponent, CellComponent],
  template: `<div [style.width.px]="width()" [style.font-size.px]="fontSize()">
    <app-cell-grid>
      <app-cell label="Weight" />
      <app-cell label="Cost" />
      <app-cell [label]="third()" />
      @if (text()) {
        <app-cell label="Note" [kind]="kind()" [value]="text()" />
      }
    </app-cell-grid>
  </div>`,
})
class HostComponent {
  public readonly width = signal(358);
  public readonly fontSize = signal(16);
  public readonly third = signal('Roast date');
  public readonly text = signal('');
  public readonly kind = signal<'text' | 'url'>('text');
}

describe('CellGridComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function spans(): string[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        'app-cell',
      ),
    ].map((cell) => cell.style.gridColumn);
  }

  /** Waits for the grid to measure and lay out again. */
  async function settle(): Promise<void> {
    for (let round = 0; round < 4; round++) {
      await new Promise((done) => requestAnimationFrame(done));
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideTranslateService()],
    });
    fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    await settle();
  });

  afterEach(() => (fixture.nativeElement as HTMLElement).remove());

  it('sets two cells side by side on a phone, the third below over the width', () => {
    expect(spans()).toEqual(['span 6', 'span 6', 'span 12']);
  });

  it('takes three columns for three cells on a tablet', async () => {
    fixture.componentInstance.width.set(690);
    await settle();

    expect(spans()).toEqual(['span 4', 'span 4', 'span 4']);
  });

  it('stacks the cells at twice the text size', async () => {
    fixture.componentInstance.fontSize.set(32);
    await settle();

    expect(spans()).toEqual(['span 12', 'span 12', 'span 12']);
  });

  it('gives a text cell whose word does not fit a row of its own', async () => {
    fixture.componentInstance.width.set(690);
    fixture.componentInstance.text.set(
      'Extraktionsausbeuteberechnungsgrundlagen',
    );
    await settle();

    expect(spans()).toEqual(['span 4', 'span 4', 'span 4', 'span 12']);
  });

  it('gives a text cell its place in the row again once the long word is gone', async () => {
    fixture.componentInstance.width.set(690);
    fixture.componentInstance.text.set(
      'Extraktionsausbeuteberechnungsgrundlagen',
    );
    await settle();
    fixture.componentInstance.text.set('Kurz');
    await settle();

    expect(spans()).toEqual(['span 3', 'span 3', 'span 3', 'span 3']);
  });

  it('gives a web address its place in the row again once the long one is gone', async () => {
    fixture.componentInstance.width.set(690);
    fixture.componentInstance.kind.set('url');
    fixture.componentInstance.text.set(
      'https://www.roaster.example/collections/kiambu-aa-washed',
    );
    await settle();
    expect(spans()).toEqual(['span 4', 'span 4', 'span 4', 'span 12']);

    fixture.componentInstance.text.set('x.de');
    await settle();
    expect(spans()).toEqual(['span 3', 'span 3', 'span 3', 'span 3']);
  });

  it('measures a typed text when the field is left, not while it is typed', async () => {
    fixture.componentInstance.width.set(690);
    fixture.componentInstance.text.set('Kurz');
    await settle();
    const field = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLInputElement>('app-cell:last-child input');
    field.focus();
    field.value = 'Daterra Sweet Collection Reserve Lot 7';
    field.dispatchEvent(new Event('input'));
    await settle();
    expect(spans()).toEqual(['span 3', 'span 3', 'span 3', 'span 3']);

    field.blur();
    await settle();
    expect(spans()).toEqual(['span 4', 'span 4', 'span 4', 'span 12']);
  });

  it('gives a cell whose word does not fit a row of its own', async () => {
    fixture.componentInstance.third.set(
      'Extraktionsausbeuteberechnungsgrundlage',
    );
    fixture.componentInstance.width.set(690);
    await settle();

    expect(spans()).toEqual(['span 6', 'span 6', 'span 12']);
  });

  it('draws a line above each row but the first, and between the cells of a row', () => {
    const cells = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('app-cell'),
    ];

    expect(cells.map((cell) => cell.classList.contains('top'))).toEqual([
      true,
      true,
      false,
    ]);
    expect(cells.map((cell) => cell.classList.contains('start'))).toEqual([
      true,
      false,
      true,
    ]);
    expect(cells.map((cell) => cell.classList.contains('end'))).toEqual([
      false,
      true,
      true,
    ]);
  });
});
