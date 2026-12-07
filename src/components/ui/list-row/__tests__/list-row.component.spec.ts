import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ListRowComponent } from '../list-row.component';

@Component({
  imports: [ListRowComponent],
  template: `<app-list-row
    title="Niche Zero"
    subtitle="Zahl"
    [side]="side()"
    said=", Zahl, 12 Brühungen"
    panelId="mill-1-actions"
    [expanded]="open()"
    [current]="current()"
    (toggled)="open.set(!open())"
  >
    <span bqLead>Bild</span>
    <span bqValues>Werte</span>
    <span class="added">Leiste</span>
    <a bqExtra href="#detail" class="extra-link">Alle Details</a>
  </app-list-row>`,
})
class HostComponent {
  public readonly open = signal(false);
  public readonly side = signal('');
  public readonly current = signal<boolean | undefined>(undefined);
}

describe('ListRowComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function head(): HTMLButtonElement {
    return element().querySelector('button.head');
  }

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent],
    });
    fixture = TestBed.createComponent(HostComponent);
    await settle();
  });

  it('is one button named with its values that opens and closes the card', async () => {
    expect(head().querySelector('.visually-hidden').textContent).toBe(
      ', Zahl, 12 Brühungen',
    );
    expect(head().querySelector('.title').textContent).toBe(
      'Niche Zero, Zahl, 12 Brühungen',
    );
    expect(head().querySelector('.sub').getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(head().getAttribute('aria-expanded')).toBe('false');
    expect(head().getAttribute('aria-controls')).toBeNull();
    expect(head().textContent).toContain('Bild');
    expect(element().querySelector('.added')).toBeNull();

    head().click();
    await settle();

    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(head().getAttribute('aria-controls')).toBe('mill-1-actions');
    expect(element().querySelector('#mill-1-actions .added')).not.toBeNull();
  });

  it('turns the arrow at the end of its head, at the same place open and closed', async () => {
    const arrow = head().querySelector('.chevron');
    expect(arrow.getAttribute('aria-hidden')).toBe('true');
    expect(head().lastElementChild).toBe(arrow);
    expect(getComputedStyle(arrow).transform).toBe('none');

    head().click();
    await settle();

    expect(head().lastElementChild).toBe(head().querySelector('.chevron'));
    expect(
      getComputedStyle(head().querySelector('.chevron')).transform,
    ).not.toBe('none');
    // No words for the gesture, no foot.
    expect(element().textContent).not.toContain('Mehr zeigen');
  });

  it('puts the actions of an open card right below its values, then what it adds', async () => {
    const values = element().querySelector('.values');
    expect(head().contains(values)).toBeFalse();
    expect(values.getAttribute('aria-hidden')).toBe('true');
    expect(values.textContent).toContain('Werte');
    expect(element().querySelector('.extra-link')).toBeNull();

    head().click();
    await settle();

    const parts = [...element().querySelector('app-list-row').children].map(
      (part) => part.className.split(' ')[0],
    );
    expect(parts).toEqual(['head', 'values', 'panel', 'extra']);
    const extra = element().querySelector('.extra');
    expect(extra.querySelector('.extra-link').textContent).toBe('Alle Details');
    expect(extra.closest('[aria-hidden]')).toBeNull();
    // Above the button of the head, which takes a tap anywhere on the card.
    for (const part of [extra, element().querySelector('.panel')]) {
      expect(getComputedStyle(part).position).toBe('relative');
      expect(getComputedStyle(part).zIndex).toBe('1');
    }
  });

  it('shows the side text only when there is one', async () => {
    expect(element().querySelector('.side')).toBeNull();
    fixture.componentInstance.side.set('Archiviert');
    await settle();
    expect(element().querySelector('.side').textContent).toBe('Archiviert');
  });

  it('chooses instead of opening beside a detail and marks the one shown', async () => {
    fixture.componentInstance.current.set(false);
    await settle();
    expect(head().getAttribute('aria-expanded')).toBeNull();
    expect(head().getAttribute('aria-current')).toBeNull();
    expect(element().querySelector('.chevron')).toBeNull();

    fixture.componentInstance.current.set(true);
    await settle();
    expect(head().getAttribute('aria-current')).toBe('true');
    expect(
      element().querySelector('app-list-row').classList.contains('current'),
    ).toBeTrue();
  });
});
