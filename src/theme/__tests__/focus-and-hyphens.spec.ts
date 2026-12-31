import {
  ChangeDetectionStrategy,
  Component,
  ViewEncapsulation,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

/** A page with the styles of the app. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  styleUrls: ['../bq-tokens.scss', '../../app/app.scss', '../_bq-blocks.scss'],
  template: `<div class="bq-page">
    <p style="width: 9.2em"></p>
  </div>`,
})
class HostComponent {}

describe('the styles of every page', () => {
  let element: HTMLElement;

  beforeEach(async () => {
    const fixture = TestBed.createComponent(HostComponent);
    element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    await fixture.whenStable();
  });

  afterEach(() => element.remove());

  it('hyphenate a long word only, and leave no part of it short', () => {
    const style = getComputedStyle(element.querySelector('p'));
    expect(style.hyphens).toBe('auto');
    expect(style.getPropertyValue('hyphenate-limit-chars')).toBe('10 4 4');
  });
});
