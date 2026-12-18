import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ListFilterButtonComponent } from '../list-filter-button.component';

@Component({
  imports: [ListFilterButtonComponent],
  template: `<app-list-filter-button
    [say]="say()"
    [count]="count()"
    (pressed)="opened = opened + 1"
  />`,
})
class HostComponent {
  public readonly say = signal(
    'Sortieren und filtern, sortiert nach zuletzt benutzt zuerst',
  );
  public readonly count = signal(0);
  public opened = 0;
}

describe('ListFilterButtonComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function button(): HTMLElement | null {
    return element().querySelector('ion-button');
  }

  /** Ionic moves the aria attributes from the host into its button. */
  function said(name: string): string | null {
    const host = button();
    return (
      host.shadowRoot?.querySelector('button')?.getAttribute(name) ??
      host.getAttribute(name)
    );
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('is one symbol named with the sorting that opens a sheet', () => {
    expect(element().querySelectorAll('ion-button').length).toBe(1);
    expect(said('aria-label')).toBe(
      'Sortieren und filtern, sortiert nach zuletzt benutzt zuerst',
    );
    expect(said('aria-haspopup')).toBe('dialog');
    const icon = button().querySelector('ion-icon');
    expect(icon.getAttribute('name')).toBe('options-outline');
    expect(icon.getAttribute('slot')).toBe('icon-only');
    expect(icon.getAttribute('aria-hidden')).toBe('true');

    button().click();
    expect(fixture.componentInstance.opened).toBe(1);
  });

  it('counts the filters set in a badge the name already says', async () => {
    expect(element().querySelector('.badge')).toBeNull();

    fixture.componentInstance.count.set(2);
    await settle();
    const badge = element().querySelector('.badge');
    expect(badge.textContent.trim()).toBe('2');
    expect(badge.getAttribute('aria-hidden')).toBe('true');
  });

  it('is not there where the list has no sort', async () => {
    fixture.componentInstance.say.set('');
    fixture.componentInstance.count.set(1);
    await settle();
    expect(button()).toBeNull();
    expect(element().querySelector('.badge')).toBeNull();
  });
});
