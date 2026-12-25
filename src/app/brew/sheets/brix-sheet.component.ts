import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
} from '@angular/core';

import { IonContent, IonFooter } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CellGridComponent } from '../../../components/ui/cell-grid/cell-grid.component';
import { CellComponent } from '../../../components/ui/cell/cell.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { SheetKeysComponent } from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { leaveField } from '../../../services/a11y/leave-field';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { tdsOfBrix } from '../../../stores/brews/brew-extraction-rules';
import {
  positiveDecimal,
  typedNumberText,
} from '../../../stores/core/number-text';
import { roundedNumber } from '../../../stores/core/rounded-number';
import { calculatorKeys, TAKEN_OVER } from './calculator-keys';

/** The TDS of a brew from degrees Brix, as a refractometer for sugar shows them. */
@Component({
  selector: 'app-brix-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    CellComponent,
    CellGridComponent,
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    TranslatePipe,
  ],
  template: `
    <app-sheet-head
      [title]="'A11Y.CALCULATE_BRIX_TO_TDS' | translate"
      (closed)="close()"
    />
    <ion-content>
      <app-sheet-edge />
      <app-cell-grid box [maxColumns]="2" (keydown.enter)="endTyping()">
        <app-cell
          box
          label="BREW_BRIX_CALCULATION"
          enterKeyHint="done"
          data-sr-focus
          [(value)]="brix"
        />
        <app-cell
          box
          label="BREW_CARD_TDS"
          unit="%"
          [readonly]="true"
          [unitSaid]="'ROAST_UNIT_PERCENT' | translate"
          [value]="result()"
        />
      </app-cell-grid>
      <span #end></span>
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-sheet-keys [keys]="keys()" [below]="end" (pressed)="press($event)" />
    </ion-footer>
  `,
  styleUrl: './calculator-sheet.scss',
})
export class BrixSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly text = appText();
  private readonly language = appLanguage();

  protected readonly brix = signal('');
  private readonly tds = computed(() =>
    roundedNumber(tdsOfBrix(positiveDecimal(this.brix(), this.language())), 2),
  );
  protected readonly result = computed(() =>
    this.tds() > 0 ? typedNumberText(this.tds(), this.language()) : '',
  );
  protected readonly keys = computed(() =>
    calculatorKeys(this.text, 'BREW_AMOUNT.TAKE_TDS', this.tds() > 0),
  );

  protected endTyping(): void {
    leaveField(this.host);
  }

  protected press(key: 'close' | 'take'): void {
    if (key === 'take') {
      void closeSheet(this.host, this.tds(), TAKEN_OVER);
    } else {
      this.close();
    }
  }

  protected close(): void {
    void closeSheet(this.host);
  }
}
