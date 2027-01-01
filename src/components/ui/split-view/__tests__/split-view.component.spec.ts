import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SplitShown, SplitViewComponent } from '../split-view.component';

@Component({
  imports: [SplitViewComponent],
  template: `<app-split-view [labelledBy]="title()" [show]="show()">
    <ul bqList>
      <li>Niche</li>
    </ul>
    <div bqDetail><h2 id="title">Niche</h2></div>
  </app-split-view>`,
})
class HostComponent {
  public readonly show = signal<SplitShown>('both');
  public readonly title = signal<string | undefined>('title');
}

describe('SplitViewComponent', () => {
  it('shows the list first and the detail as a region named by its heading', async () => {
    const fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    const split = (fixture.nativeElement as HTMLElement).querySelector(
      'app-split-view',
    );

    expect(split.classList.contains('bq-split')).toBeTrue();
    expect(split.children[0].querySelector('li')).not.toBeNull();
    expect(split.children[1].tagName).toBe('SECTION');
    expect(split.children[1].getAttribute('aria-labelledby')).toBe('title');

    // Without a name an empty column is no region.
    fixture.componentInstance.title.set(undefined);
    await fixture.whenStable();
    expect(split.children[1].hasAttribute('aria-labelledby')).toBeFalse();

    fixture.componentInstance.show.set('list');
    await fixture.whenStable();
    expect(split.querySelector('section')).toBeNull();
    expect(split.classList.contains('bq-split--list')).toBeTrue();

    fixture.componentInstance.show.set('detail');
    await fixture.whenStable();
    expect(split.querySelector('section h2')).not.toBeNull();
    expect(split.classList.contains('bq-split--detail')).toBeTrue();
  });
});
