import { Component, signal, ViewEncapsulation } from '@angular/core';

import { provideIonicAngular } from '@ionic/angular';

import { DrawnPart } from '../../../../test-utils/drawn-part';
import { SaveLineComponent } from '../save-line.component';

@Component({
  imports: [SaveLineComponent],
  encapsulation: ViewEncapsulation.None,
  styleUrls: [
    '../../../../test-utils/drawn-part.scss',
    '../../../../theme/bq-tokens.scss',
    '../../../../app/app.scss',
    '../../../../theme/_bq-blocks.scss',
  ],
  template: `<div class="page" [style.width.px]="width()">
    <app-save-line
      detail
      label="BEAN_ACTION_BREW"
      beside="BEAN_ACTION_REBUY"
      besideIcon="bag-outline"
    />
  </div>`,
})
class HostComponent {
  public readonly width = signal(390);
}

describe('SaveLineComponent with two keys as it is drawn', () => {
  const part = new DrawnPart<HostComponent>();

  beforeEach(async () => {
    await part.open(HostComponent, [provideIonicAngular({ mode: 'md' })]);
  });
  afterEach(() => part.close());

  /** Width and height of both keys, once Ionic has drawn them. */
  async function keys(width: number, textSize = 100): Promise<number[][]> {
    await part.resize(width, textSize);
    const buttons = part.all('ion-button');
    for (let frame = 0; frame < 60; frame++) {
      await new Promise((done) => requestAnimationFrame(done));
      if (buttons.every((button) => button.classList.contains('hydrated'))) {
        break;
      }
    }
    return buttons.map((button) => {
      const { width: wide, height } = button.getBoundingClientRect();
      return [Math.round(wide), Math.round(height)];
    });
  }

  it('gives both keys about half the width, also at 320', async () => {
    expect(await keys(390)).toEqual([
      [175, 48],
      [175, 48],
    ]);
    const [[rebuy, height], [brew]] = await keys(320);
    expect(rebuy + brew).toBe(280);
    expect(rebuy - brew).toBeLessThanOrEqual(8);
    expect(height).toBe(48);
  });

  it('grows with its words at large text', async () => {
    for (const [, height] of await keys(390, 200)) {
      expect(height).toBeGreaterThanOrEqual(56);
    }
  });
});
