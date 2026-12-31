import { Component, signal, ViewEncapsulation } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { ListRowComponent } from '../list-row.component';

@Component({
  imports: [ListRowComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `<app-list-row
    title="Kiambu AA"
    panelId="card"
    [objectCard]="object()"
    [line]="line()"
  />`,
})
class HostComponent {
  public readonly object = signal(true);
  public readonly line = signal(true);
}

describe('ListRowComponent in a list', () => {
  /** What is free below the card, to the next one. */
  async function below(object: boolean, line: boolean): Promise<string> {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.object.set(object);
    fixture.componentInstance.line.set(line);
    await fixture.whenStable();
    const card = (fixture.nativeElement as HTMLElement).querySelector(
      'app-list-row',
    );
    return getComputedStyle(card).marginBottom;
  }

  it('stands 12 off the next card, one with a picture and an outline alike', async () => {
    expect(await below(false, true)).toBe('12px');
    expect(await below(true, true)).toBe('12px');
  });

  it('stands 8 off the next card in the compact view', async () => {
    expect(await below(true, false)).toBe('8px');
  });
});
