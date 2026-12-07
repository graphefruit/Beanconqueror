import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { TranslateModule, TranslateService } from '@ngx-translate/core';

import { LIVE_REGION } from '../../../../services/a11y/live-region';
import { ReorderMove } from '../../../reorder-buttons/reorder-buttons.component';
import { MoveGroupComponent } from '../move-group.component';

@Component({
  imports: [MoveGroupComponent],
  template: `<app-move-group
    idPrefix="card"
    name="By country"
    [index]="index()"
    [count]="4"
    (moved)="moved.push($event)"
  />`,
})
class HostComponent {
  public readonly index = signal(1);
  public readonly moved: ReorderMove[] = [];
}

describe('MoveGroupComponent', () => {
  let fixture: ComponentFixture<HostComponent>;

  function element(): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [{ provide: LIVE_REGION, useValue: { announce: () => 0 } }],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', {
      PREPARATION_FIELD_ORDER: 'Reihenfolge',
      PREPARATION_FIELD_POSITION: 'Position {{position}} von {{count}}',
    });
    translate.use('de');
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
  });

  it('is a group described by the position of the entry', () => {
    const group = element().querySelector('[role=group]');
    expect(group?.getAttribute('aria-label')).toBe('Reihenfolge');
    expect(group?.getAttribute('aria-describedby')).toBe('card-position');
    expect(element().querySelector('#card-position')?.textContent?.trim()).toBe(
      'Position 2 von 4',
    );
  });

  it('passes a move on', async () => {
    element().querySelector<HTMLElement>('.move-down')?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.moved).toEqual([{ from: 1, to: 2 }]);
  });
});
