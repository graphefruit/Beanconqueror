import { Component, signal, ViewEncapsulation } from '@angular/core';

import { refreshTextScale } from '../../../../../classes/angular/text-scale';
import { DetailGroupComponent } from '../../../../../components/ui/detail/detail-group.component';
import { DrawnPart } from '../../../../../test-utils/drawn-part';
import { SanremoFirmwareComponent } from '../sanremo-firmware.component';

@Component({
  imports: [DetailGroupComponent, SanremoFirmwareComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../../test-utils/drawn-part.scss',
    '../../../../../theme/bq-tokens.scss',
    '../../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page bq-page" lang="de" [style.width.px]="width()">
    <app-detail-group
      rows
      style="display: block; margin-inline: var(--bq-gutter)"
      icon="settings-outline"
      heading="Firmware"
    >
      <app-sanremo-firmware
        plain
        choice="custom"
        state="detected"
        standardLine="Firmware von Sanremo"
        detail="Vorgeschlagen, weil die Maschine YOUmod-Werte sendet"
      />
    </app-detail-group>
  </div>`,
})
class HostComponent {
  public readonly width = signal(320);
}

describe('SanremoFirmwareComponent as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(() => part.open(HostComponent));
  afterEach(() => {
    part.close();
    refreshTextScale(document);
  });

  it('begins no line with the comma after "Vorgeschlagen" at 200 % on a small phone', async () => {
    await part.resize(320, 200);
    refreshTextScale(document);
    await part.drawn();
    const text = part.find('.m-state .m-value').firstChild;
    const topOf = (at: number) => {
      const letter = document.createRange();
      letter.setStart(text, at);
      letter.setEnd(text, at + 1);
      return letter.getBoundingClientRect().top;
    };
    const comma = text.textContent.indexOf(',');

    expect(topOf(comma)).toBe(topOf(0));
  });
});
