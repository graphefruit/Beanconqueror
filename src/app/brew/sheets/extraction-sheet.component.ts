import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ExtractionChartComponent } from '../../../components/brews/extraction-chart/extraction-chart.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import type { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { sentenceOf } from '../../../interfaces/i18n/sentence';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import {
  extractionScaleFor,
  isIdealExtraction,
  isInExtractionChart,
  layoutExtractionChart,
  withIdealNameAbove,
  type ExtractionValues,
} from '../../../stores/brews/extraction-chart-rules';
import { typedNumberText } from '../../../stores/core/number-text';

/** In units of the picture, which is drawn as wide as its sheet. */
const SIZE = { width: 342, height: 318 };
const MARGINS = { top: 10, right: 10, bottom: 48, left: 44 };

/** Where a brew lies between weak and strong, and between too little and too much extracted. */
@Component({
  selector: 'app-extraction-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    ExtractionChartComponent,
    IonContent,
    SentenceComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
  ],
  template: `
    <app-sheet-head
      [title]="'EXTRACTION_CHART_TITLE' | translate"
      (closed)="close($event)"
    />
    <ion-content>
      <app-sheet-edge />
      <p class="values"><app-sentence [text]="sentence()" /></p>
      <app-extraction-chart
        [chart]="chart()"
        [name]="name()"
        [viewBox]="viewBox"
      />
      @if (!isInChart()) {
        <p class="off">{{ 'BREW_AMOUNT.OFF_CHART' | translate }}</p>
      }
    </ion-content>
  `,
  styleUrl: './extraction-sheet.component.scss',
})
export class ExtractionSheetComponent {
  private readonly text = appText();
  private readonly language = appLanguage();

  public readonly values = input.required<ExtractionValues>();
  /** Undefined for a brew without a method, as that was deleted. */
  public readonly style = input<PREPARATION_STYLE_TYPE>();

  protected readonly viewBox = `0 0 ${SIZE.width} ${SIZE.height}`;
  private readonly scale = computed(() =>
    withIdealNameAbove(extractionScaleFor(this.style())),
  );
  protected readonly isInChart = computed(() =>
    isInExtractionChart(this.scale(), this.values()),
  );
  protected readonly chart = computed(() =>
    layoutExtractionChart(
      this.scale(),
      SIZE.width,
      SIZE.height,
      this.values(),
      { margins: MARGINS, language: this.language() },
    ),
  );
  /** Both as the app writes them. */
  private readonly written = computed(() => ({
    tds: typedNumberText(this.values().tds, this.language()),
    yield: typedNumberText(this.values().yield, this.language()),
  }));
  protected readonly sentence = computed(() => {
    const { tds, yield: extracted } = this.written();
    return sentenceOf(this.text, 'BREW_AMOUNT.EXTRACTION', {
      tds: { number: tds, unit: '%' },
      yield: { number: extracted, unit: '%' },
    });
  });
  protected readonly name = computed(() => {
    const isIdeal = isIdealExtraction(this.scale(), this.values());
    const target = isIdeal ? 'BREW_AMOUNT.IDEAL' : 'BREW_AMOUNT.NOT_IDEAL';
    return [
      this.text('A11Y.EXTRACTION_GRAPH', this.written()),
      this.text(target),
    ].join(', ');
  });

  protected close(from: EventTarget | null): void {
    void closeSheet(from);
  }
}
