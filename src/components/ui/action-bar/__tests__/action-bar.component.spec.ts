import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { ActionBarComponent, BarAction } from '../action-bar.component';

@Component({
  imports: [ActionBarComponent],
  template: `<app-action-bar
    [actions]="actions"
    name="Niche Zero"
    [menuOpen]="open()"
    (action)="chosen.push($event)"
    (more)="more.push($event)"
  />`,
})
class HostComponent {
  public readonly actions: readonly BarAction[] = [
    { id: 'edit', label: 'EDIT', icon: 'beanconqueror-edit' },
    { id: 'detail', label: 'DETAIL', icon: 'beanconqueror-detail' },
  ];
  public readonly open = signal(false);
  public readonly chosen: string[] = [];
  public readonly more: MouseEvent[] = [];
}

describe('ActionBarComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function buttons(): HTMLButtonElement[] {
    return [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll('button'),
    ];
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      EDIT: 'Bearbeiten',
      DETAIL: 'Details',
      ACTION_BAR_LABEL: 'Aktionen für {{name}}',
      ACTION_BAR_MORE: 'Weitere',
      A11Y: { OPTIONS_FOR: 'Weitere Aktionen für {{name}}' },
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('names its places, the group and "Weitere" with the entry', () => {
    const group = (fixture.nativeElement as HTMLElement).querySelector(
      '[role="group"]',
    );
    expect(group.getAttribute('aria-label')).toBe('Aktionen für Niche Zero');
    expect(buttons().map((button) => button.textContent.trim())).toEqual([
      'Bearbeiten',
      'Details',
      'Weitere',
    ]);
    const more = buttons()[2];
    expect(more.getAttribute('aria-label')).toBe(
      'Weitere Aktionen für Niche Zero',
    );
    expect(more.getAttribute('aria-haspopup')).toBe('menu');
    expect(more.getAttribute('aria-expanded')).toBe('false');
  });

  it('reports the action chosen and the click on "…"', () => {
    buttons()[1].click();
    buttons()[2].click();
    expect(fixture.componentInstance.chosen).toEqual(['detail']);
    expect(fixture.componentInstance.more.length).toBe(1);

    fixture.componentInstance.open.set(true);
    fixture.detectChanges();
    expect(buttons()[2].getAttribute('aria-expanded')).toBe('true');
  });
});
