import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { IonCheckbox } from '@ionic/angular';

import { SectionHarness } from '../settings-section-harness';

@Component({
  template: `<ion-checkbox [ngModel]="on()">Switch</ion-checkbox>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IonCheckbox],
})
class SwitchSectionComponent {
  public readonly on = signal(false);
}

@Component({
  template: `<ion-checkbox (ionChange)="takeBack($event.target)"
    >Switch</ion-checkbox
  >`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonCheckbox],
})
class RefusingSectionComponent {
  public takeBack(control: HTMLIonCheckboxElement): void {
    control.checked = false;
  }
}

describe('SectionHarness', () => {
  let harness: SectionHarness<SwitchSectionComponent>;

  beforeEach(() => {
    harness = new SectionHarness(SwitchSectionComponent);
    harness.configure();
  });

  it('settles once Ionic shows a value the section sets back', async () => {
    await harness.render();
    const checkbox = harness.checkboxes()[0];

    for (const on of [true, false, true]) {
      harness.component.on.set(on);
      await harness.settle();

      expect(checkbox.getAttribute('aria-checked')).toBe(String(on));
    }
  });
});

describe('SectionHarness of a section that takes a tap back', () => {
  it('goes on at once, though the change never shows', async () => {
    const harness = new SectionHarness(RefusingSectionComponent);
    harness.configure();
    await harness.render();
    const [checkbox] = harness.checkboxes();
    const start = performance.now();

    await harness.tap(checkbox);

    expect(performance.now() - start).toBeLessThan(1000);
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
  });
});
