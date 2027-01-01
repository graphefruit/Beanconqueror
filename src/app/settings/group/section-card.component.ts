import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { addIcons } from 'ionicons';
import {
  albumsOutline,
  analyticsOutline,
  archiveOutline,
  bluetoothOutline,
  chatbubblesOutline,
  cloudUploadOutline,
  colorPaletteOutline,
  contrastOutline,
  documentTextOutline,
  downloadOutline,
  expandOutline,
  globeOutline,
  gridOutline,
  heartOutline,
  helpCircleOutline,
  homeOutline,
  imageOutline,
  informationCircleOutline,
  languageOutline,
  optionsOutline,
  personOutline,
  phonePortraitOutline,
  readerOutline,
  saveOutline,
  settingsOutline,
  shareOutline,
  shieldCheckmarkOutline,
  speedometerOutline,
  starOutline,
  statsChartOutline,
  volumeHighOutline,
} from 'ionicons/icons';

import { largeTextOfApp } from '../../../components/ui/cell-grid/large-text';
import { SectionTitleComponent } from './section-title.component';

/**
 * A section of a settings page as a card of its own (`.bq-section-card`): its title with a
 * sign, and the rows (`ion-list.bq-rows`) it is given. Without a title the rows start the
 * card. The signs of the sections are registered here; those of Nodo are always there.
 */
@Component({
  selector: 'app-section-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SectionTitleComponent],
  host: { '[class.bq-large]': 'large()' },
  template: `
    <section class="bq-section-card">
      @if (heading()) {
        <app-section-title
          inCard
          [icon]="icon()"
          [level]="level()"
          [headingId]="headingId()"
          >{{ heading() }}</app-section-title
        >
      }
      <ng-content />
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin-inline: var(--bq-gutter);
    }
  `,
})
export class SectionCardComponent {
  /** The title, translated. */
  public readonly heading = input('');
  /** The sign before the title, the name of a registered icon. */
  public readonly icon = input('');
  /** See `app-section-title`. */
  public readonly level = input<2 | 3 | 4>(2);
  public readonly headingId = input('');

  protected readonly large = largeTextOfApp();

  public constructor() {
    addIcons({
      albumsOutline,
      analyticsOutline,
      archiveOutline,
      bluetoothOutline,
      chatbubblesOutline,
      cloudUploadOutline,
      colorPaletteOutline,
      contrastOutline,
      documentTextOutline,
      downloadOutline,
      expandOutline,
      globeOutline,
      gridOutline,
      heartOutline,
      helpCircleOutline,
      homeOutline,
      imageOutline,
      informationCircleOutline,
      languageOutline,
      optionsOutline,
      personOutline,
      phonePortraitOutline,
      readerOutline,
      saveOutline,
      settingsOutline,
      shareOutline,
      shieldCheckmarkOutline,
      speedometerOutline,
      starOutline,
      statsChartOutline,
      volumeHighOutline,
    });
  }
}
