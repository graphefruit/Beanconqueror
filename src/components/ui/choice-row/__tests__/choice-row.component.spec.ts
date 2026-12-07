import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ChoiceRowComponent } from '../choice-row.component';

@Component({
  imports: [ChoiceRowComponent],
  template: `<app-choice-row
      controlId="general.dateFormat"
      label="Date format"
      [valueLabel]="value()"
      [description]="description()"
      [describedFrom]="warning()"
      (opened)="opened = opened + 1"
    />
    <p id="warning">Lowering hides ratings.</p>`,
})
class HostComponent {
  public readonly value = signal('YYYY-MM-DD');
  public readonly description = signal('');
  public readonly warning = signal<string | null>(null);
  public opened = 0;
}

describe('ChoiceRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function button(): HTMLButtonElement {
    return (fixture.nativeElement as HTMLElement).querySelector('button');
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is a native button named with the setting and its value', () => {
    expect(button().type).toBe('button');
    expect(button().id).toBe('general.dateFormat');
    expect(button().getAttribute('aria-label')).toBe('Date format, YYYY-MM-DD');
    expect(button().getAttribute('aria-haspopup')).toBe('dialog');
    expect(button().getAttribute('aria-describedby')).toBeNull();
    expect(button().querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
  });

  it('shows the words it is named with, so speech input finds it', async () => {
    fixture.componentInstance.description.set('As on the brew card');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().textContent?.replace(/\s+/g, ' ').trim()).toBe(
      'Date format YYYY-MM-DD',
    );
  });

  it('breaks between words; only a word wider than the row is hyphenated', async () => {
    fixture.componentInstance.value.set('Bearer token');
    fixture.detectChanges();
    await fixture.whenStable();

    // Each word is a box no wider than the row: it moves down whole and is
    // hyphenated inside only when it alone does not fit a line.
    const words = [...button().querySelectorAll<HTMLElement>('.word')];
    expect(words.map((word) => word.textContent)).toEqual([
      'Date',
      'format',
      'Bearer',
      'token',
    ]);
    for (const word of words) {
      const style = getComputedStyle(word);
      expect(style.display).toBe('inline-block');
      expect(style.maxWidth).toBe('100%');
      expect(style.hyphens).toBe('auto');
    }
    // Between the words, the text is not hyphenated.
    for (const part of ['.label', '.value']) {
      expect(getComputedStyle(button().querySelector(part)).hyphens)
        .withContext(part)
        .toBe('manual');
    }
    expect(button().querySelector('.value')?.textContent).toBe('Bearer token');
  });

  it('follows the chosen value', async () => {
    fixture.componentInstance.value.set('DD.MM.YYYY');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().getAttribute('aria-label')).toBe('Date format, DD.MM.YYYY');
    expect(button().querySelector('.value')?.textContent).toBe('DD.MM.YYYY');
  });

  it('is described by its quiet line and a further text', async () => {
    fixture.componentInstance.description.set('As on the brew card');
    fixture.componentInstance.warning.set('warning');
    fixture.detectChanges();
    await fixture.whenStable();

    expect(button().getAttribute('aria-describedby')).toBe(
      'general.dateFormat-description warning',
    );
    expect(
      (fixture.nativeElement as HTMLElement).querySelector(
        '[id="general.dateFormat-description"]',
      )?.textContent,
    ).toContain('As on the brew card');
  });

  it('reports a tap, so the page opens the choice', () => {
    button().click();
    expect(fixture.componentInstance.opened).toBe(1);
  });

  it('reports a tap on its quiet line as well', async () => {
    fixture.componentInstance.description.set('As on the brew card');
    fixture.detectChanges();
    await fixture.whenStable();

    const line = (
      fixture.nativeElement as HTMLElement
    ).querySelector<HTMLElement>('.description');
    const { x, y, width, height } = line.getBoundingClientRect();
    (
      document.elementFromPoint(x + width / 2, y + height / 2) as HTMLElement
    ).click();
    expect(fixture.componentInstance.opened).toBe(1);
  });
});
