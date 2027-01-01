import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import {
  IonContent,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  type RadioGroupCustomEvent,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  CHOSEN_ROLE,
  chosenByPointer,
  radioChosenByKey,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SentenceComponent } from '../../../components/ui/sentence/sentence.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  SheetKeysComponent,
  type SheetKey,
} from '../../../components/ui/sheet-keys/sheet-keys.component';
import { closeSheet } from '../../../components/ui/sheet/open-sheet';
import { ThumbComponent } from '../../../components/ui/thumb/thumb.component';
import { PlainListDirective } from '../../../directive/plain-list.directive';
import { appText } from '../../../services/i18n/app-language';
import type { SourceChoice } from '../../../stores/brews/source-choice-rules';
import type { ListPicture } from '../../../stores/core/list-picture';

/** The role that the sheet closes with where the values are to be left out. */
export const EMPTY_ROLE = 'empty';

/**
 * The earlier brews that the values of a brew can come from, the newest first: a tap takes one.
 * They all have the method of the brew, whose picture stands beside each.
 */
@Component({
  selector: 'app-sources-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    IonContent,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    PlainListDirective,
    SentenceComponent,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
    ThumbComponent,
    TranslatePipe,
  ],
  template: `
    <app-sheet-head
      [title]="'BREW_SOURCE.SHEET_TITLE' | translate"
      (closed)="close($event)"
    />
    <ion-content>
      <app-sheet-edge />
      <ion-radio-group
        [value]="current()"
        [attr.aria-label]="'BREW_SOURCE.SHEET_TITLE' | translate"
        (ionChange)="choose($event)"
        (keydown)="chooseByKey($event)"
      >
        <!-- No list for a screen reader, as none can hold radios. -->
        <ion-list class="bq-rows bq-choice bq-choice-rows" inset plainList>
          @for (choice of choices(); track choice.uuid) {
            <ion-item lines="none">
              <ion-radio
                justify="start"
                labelPlacement="end"
                [value]="choice.uuid"
              >
                <span class="row">
                  <app-thumb
                    size="row"
                    [icon]="picture().icon"
                    [image]="picture().image"
                    [photo]="picture().photo"
                  />
                  <span class="words">
                    <span class="label">{{ choice.name }}</span>
                    <span class="visually-hidden">, {{ choice.said }}</span>
                    <app-sentence
                      class="hint"
                      aria-hidden="true"
                      [text]="choice.facts"
                    />
                  </span>
                </span>
              </ion-radio>
            </ion-item>
          }
        </ion-list>
      </ion-radio-group>
      <span #end class="bq-sheet-end"></span>
    </ion-content>
    @if (keys().length > 0) {
      <app-sheet-keys
        [keys]="keys()"
        [below]="end"
        (pressed)="close(end, undefined, $event)"
      />
    }
  `,
  styleUrl: './sources-sheet.component.scss',
})
export class SourcesSheetComponent {
  public readonly choices = input.required<readonly SourceChoice[]>();
  /** The uuid of the brew that the values come from now. */
  public readonly current = input<string>();
  /** That of the method. */
  public readonly picture = input.required<ListPicture>();
  /** Something was filled in, so it can be left out. */
  public readonly canEmpty = input(false);

  private readonly text = appText();
  protected readonly keys = computed<readonly SheetKey<'empty'>[]>(() =>
    this.canEmpty()
      ? [{ press: EMPTY_ROLE, text: this.text('BREW_SOURCE.EMPTY') }]
      : [],
  );

  protected choose(event: RadioGroupCustomEvent<string>): void {
    if (chosenByPointer(event)) {
      this.close(event.target, event.detail.value, CHOSEN_ROLE);
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      this.close(radio, radio.value as string, CHOSEN_ROLE);
    }
  }

  protected close(
    from: EventTarget | null,
    uuid?: string,
    role?: string,
  ): void {
    void closeSheet(from, uuid, role);
  }
}
