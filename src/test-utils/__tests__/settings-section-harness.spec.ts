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
