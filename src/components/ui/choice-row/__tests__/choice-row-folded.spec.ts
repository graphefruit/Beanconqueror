import { Component, signal, ViewEncapsulation } from '@angular/core';

import {
  IonAccordion,
  IonAccordionGroup,
  IonItem,
  IonList,
} from '@ionic/angular';

import { DrawnPart } from '../../../../test-utils/drawn-part';
import { ChoiceRowComponent } from '../choice-row.component';

/** Rows that only experts need, on the page of a device. */
@Component({
  selector: 'app-folded-rows',
  imports: [
    ChoiceRowComponent,
    IonAccordion,
    IonAccordionGroup,
    IonItem,
    IonList,
  ],
  styleUrl: '../../../../app/profile/devices/devices.scss',
  template: `
    <ion-accordion-group class="bq-fold" value="expert">
      <ion-accordion value="expert">
        <ion-item slot="header">Expert</ion-item>
        <ion-list slot="content" class="bq-rows" inset>
          @for (row of [1, 2]; track row) {
            <ion-item>
              <app-choice-row
                [controlId]="'mode-' + row"
                label="Acaia-Verbindungsmodus"
                valueLabel="V3 - Offenes Acaia-Protokoll (Standard)"
              />
            </ion-item>
          }
        </ion-list>
      </ion-accordion>
    </ion-accordion-group>
  `,
})
class FoldedRowsComponent {}

@Component({
  imports: [FoldedRowsComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page bq-page" [style.width.px]="width()">
    <app-folded-rows />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
}

describe('a choice in the folded rows of a device', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(async () => {
    await part.open(HostComponent);
    for (let frame = 0; frame < 60; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
    }
  });
  afterEach(() => part.close());

  it('has its value 4 below its name where both do not fit beside each other', () => {
    const [name, value] = [part.place('.label'), part.place('.value')];
    expect(value.top - name.bottom).toBe(4);
  });

  it('has a line as wide as its words, as the head above it, and the last one none', () => {
    const lines = part.all('ion-item').map((item) => {
      const [native, inner] = ['.item-native', '.item-inner'].map((part) =>
        item.shadowRoot.querySelector(part),
      );
      const { from, to } = part.place(inner);
      return [
        from,
        to,
        getComputedStyle(native).borderBottomWidth,
        getComputedStyle(inner).borderBottomWidth,
      ];
    });
    expect(lines).toEqual([
      [32, 358, '0px', '1px'],
      [32, 358, '0px', '1px'],
      [32, 358, '0px', '0px'],
    ]);
  });
});
