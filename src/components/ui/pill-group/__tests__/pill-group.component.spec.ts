import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { PillGroupComponent, PillOption } from '../pill-group.component';

type Unit = 'g' | 'oz';

@Component({
  imports: [PillGroupComponent],
  template: `<app-pill-group
    label="UNIT"
    [options]="options"
    [(value)]="unit"
    (valueChange)="changes.push($event)"
  />`,
})
class HostComponent {
  public readonly options: readonly PillOption<Unit>[] = [
    { value: 'g', label: 'GRAM' },
    { value: 'oz', label: 'OUNCE' },
  ];
  public readonly unit = signal<Unit>('g');
  public readonly changes: Unit[] = [];
}

describe('PillGroupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function group(): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '[role="group"]',
    );
  }

  function pills(): HTMLButtonElement[] {
    return [...group().querySelectorAll('button')];
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      UNIT: 'Einheit',
      GRAM: 'Gramm',
      OUNCE: 'Unze',
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('is a named group of toggle buttons, not tabs', () => {
    expect(group().getAttribute('aria-label')).toBe('Einheit');
    expect(group().querySelector('[role="tab"], ion-segment')).toBeNull();
    expect(pills().map((pill) => pill.textContent?.trim())).toEqual([
      'Gramm',
      'Unze',
    ]);
    expect(pills().map((pill) => pill.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ]);
  });

  it('is reached and operated with the keyboard as native buttons', () => {
    for (const pill of pills()) {
      expect(pill.type).toBe('button');
      expect(pill.tabIndex).toBe(0);
    }
  });

  it('presses the chosen value and reports it', async () => {
    pills()[1].click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(fixture.componentInstance.unit()).toBe('oz');
    expect(fixture.componentInstance.changes).toEqual(['oz']);
    expect(pills().map((pill) => pill.getAttribute('aria-pressed'))).toEqual([
      'false',
      'true',
    ]);
  });

  it('reports nothing when the pressed value is chosen again', () => {
    pills()[0].click();
    expect(fixture.componentInstance.changes).toEqual([]);
  });
});
