import {
  Component,
  provideZonelessChangeDetection,
  signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SectionTitleComponent } from '../../settings/group/section-title.component';
import {
  lowerHeadings,
  SubordinateHeadingsDirective,
} from '../subordinate-headings.directive';

function levels(root: ParentNode): (string | null)[] {
  return [...root.querySelectorAll('[role="heading"]')].map((each) =>
    each.getAttribute('aria-level'),
  );
}

describe('lowerHeadings', () => {
  it('puts each heading without a tag one level below the level its content gave it, once', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<h2>Section</h2><div role="heading" aria-level="2">Card</div><div role="heading" aria-level="3">Part</div>';

    lowerHeadings(root);
    lowerHeadings(root);

    expect(levels(root)).toEqual(['3', '4']);
    // A heading tag keeps its level; app-section-title picks the tag.
    expect(root.querySelector('h2').hasAttribute('aria-level')).toBeFalse();
  });
});

@Component({
  imports: [SubordinateHeadingsDirective, SectionTitleComponent],
  template: `<div appSubordinateHeadings>
      @if (shown()) {
        <div role="heading" aria-level="2">Later</div>
      }
      <div id="card" role="heading" aria-level="2">Card</div>
      <app-section-title>Section</app-section-title>
    </div>
    <app-section-title>Outside</app-section-title>`,
})
class Host {
  public readonly shown = signal(false);
}

describe('SubordinateHeadingsDirective', () => {
  function flushed(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve));
  }

  it('lowers headings that come later and keeps them lowered when the level is set again', async () => {
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection()],
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    await flushed();
    expect(levels(root)).toEqual(['3']);
    // Section titles below take the next tag, those outside keep h2.
    expect(
      [...root.querySelectorAll('.bq-section-title')].map((each) => [
        each.tagName,
        each.textContent,
      ]),
    ).toEqual([
      ['H3', 'Section'],
      ['H2', 'Outside'],
    ]);

    fixture.componentInstance.shown.set(true);
    await fixture.whenStable();
    await flushed();
    expect(levels(root)).toEqual(['3', '3']);

    // Ionic renders a card title with level 2 again.
    root.querySelector('#card').setAttribute('aria-level', '2');
    await flushed();
    expect(levels(root)).toEqual(['3', '3']);

    fixture.destroy();
  });
});
