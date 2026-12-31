import { Component, signal, ViewEncapsulation } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { accessibleName } from '../../../../test-utils/accessible-name';
import { FoldSectionComponent } from '../fold-section.component';

@Component({
  imports: [FoldSectionComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrl: '../../../../theme/bq-tokens.scss',
  template: `
    <app-fold-section
      heading="Gefroren"
      said="Gefroren, 3 Bohnen"
      icon="beanconqueror-nodo-snowflake"
      tone="frozen"
      [count]="3"
      [(expanded)]="isOpen"
    >
      @if (isOpen()) {
        <p>Kiambu AA</p>
      }
    </app-fold-section>
  `,
})
class HostComponent {
  public readonly isOpen = signal(false);
}

describe('FoldSectionComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  const page = () => fixture.nativeElement as HTMLElement;
  const key = () => page().querySelector('button');

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    page().style.cssText = 'display: block; width: 390px';
    document.body.append(page());
    await fixture.whenStable();
  });

  afterEach(() => page().remove());

  it('is a heading whose key says what it folds, how many, and that it is closed', () => {
    expect(key().closest('h2')).not.toBeNull();
    expect(accessibleName(key())).toBe('Gefroren, 3 Bohnen');
    expect(key().innerText.replace(/\s+/g, ' ').trim()).toContain(
      'Gefroren · 3',
    );
    expect(key().getAttribute('aria-expanded')).toBe('false');
    expect(page().textContent).not.toContain('Kiambu AA');
  });

  it('opens and closes with a tap', async () => {
    key().click();
    await fixture.whenStable();

    expect(fixture.componentInstance.isOpen()).toBeTrue();
    expect(key().getAttribute('aria-expanded')).toBe('true');
    const folded = document.getElementById(key().getAttribute('aria-controls'));
    expect(folded.textContent.trim()).toBe('Kiambu AA');

    key().click();
    await fixture.whenStable();
    expect(key().getAttribute('aria-expanded')).toBe('false');
  });

  it('is opened by its page as well, e.g. while a search finds something in it', async () => {
    fixture.componentInstance.isOpen.set(true);
    await fixture.whenStable();

    expect(key().getAttribute('aria-expanded')).toBe('true');
  });

  it('can be touched on its whole row', () => {
    const { width, height } = key().getBoundingClientRect();

    expect(height).toBe(52);
    // Its words begin at the edge of the sheet, its ground reaches 10 beyond them.
    expect(width).toBe(page().clientWidth - 2 * 6);
  });
});
