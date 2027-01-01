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
    [side]="side()"
    ><span bqMarks class="mark" [hidden]="!side()">★ 4</span></app-list-row
  >`,
})
class HostComponent {
  public readonly object = signal(true);
  public readonly line = signal(true);
  public readonly side = signal('');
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

  it('keeps its marks off a word at the end of the title line', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.componentInstance.side.set('Archived');
    const host = fixture.nativeElement as HTMLElement;
    host.style.width = '320px';
    await fixture.whenStable();
    const box = (selector: string) =>
      host.querySelector(selector).getBoundingClientRect();

    expect(box('.mark').left - box('.side').right).toBeGreaterThanOrEqual(8);
  });
});
