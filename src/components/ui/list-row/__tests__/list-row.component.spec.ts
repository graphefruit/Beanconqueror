import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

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
    (toggled)="open.set(!open())"
  >
    <span bqLead>Bild</span>
    <span bqValues>Werte</span>
    <span class="added">Leiste</span>
  </app-list-row>`,
})
class HostComponent {
  public readonly open = signal(false);
  public readonly side = signal('');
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
      imports: [HostComponent, TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      LIST_ROW_SHOW_MORE: 'Mehr zeigen',
      LIST_ROW_SHOW_LESS: 'Weniger',
    });
    translate.use('de');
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
    expect(head().textContent).toContain('Werte');
    expect(head().textContent).toContain('Mehr zeigen');
    expect(element().querySelector('.added')).toBeNull();

    head().click();
    await settle();

    expect(head().getAttribute('aria-expanded')).toBe('true');
    expect(head().getAttribute('aria-controls')).toBe('mill-1-actions');
    expect(element().querySelector('#mill-1-actions .added')).not.toBeNull();
    expect(head().textContent).toContain('Weniger');
  });

  it('shows the side text only when there is one', async () => {
    expect(element().querySelector('.side')).toBeNull();
    fixture.componentInstance.side.set('Archiviert');
    await settle();
    expect(element().querySelector('.side').textContent).toBe('Archiviert');
  });
});
