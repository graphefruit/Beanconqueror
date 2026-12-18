import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  Type,
} from '@angular/core';

import {
  IonContent,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SheetHeadComponent } from '../sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../sheet/open-sheet';

/**
 * One value of a choice; `label` and `hint` are translated text keys or text.
 * `head` starts a group of values in a card of its own below that heading.
 */
export interface ChoiceOption<T> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
  readonly head?: string;
}

/** Values of a choice in one card, below a heading or not. */
interface ChoiceSection<T> {
  readonly head?: string;
  readonly options: readonly ChoiceOption<T>[];
}

function sectioned<T>(
  options: readonly ChoiceOption<T>[],
): readonly ChoiceSection<T>[] {
  const sections: { head?: string; options: ChoiceOption<T>[] }[] = [];
  for (const option of options) {
    if (option.head || sections.length === 0) {
      sections.push({ head: option.head, options: [] });
    }
    sections[sections.length - 1].options.push(option);
  }
  return sections;
}

let sheets = 0;

/**
 * Whether a change of a radio group chooses: Ionic checks the next radio on
 * an arrow key, and closing then would leave a keyboard only the neighbour
 * of the chosen value. Keys choose with `radioChosenByKey`.
 */
export function chosenByPointer(
  event: RadioGroupCustomEvent<unknown>,
): boolean {
  return !(event.detail.event instanceof KeyboardEvent);
}

/** The radio chosen with Enter or Space, which then does nothing else. */
export function radioChosenByKey(
  event: KeyboardEvent,
): HTMLIonRadioElement | undefined {
  const radio = (event.target as HTMLElement | null)?.closest('ion-radio');
  if (!radio || (event.key !== 'Enter' && event.key !== ' ')) {
    return undefined;
  }
  event.preventDefault();
  return radio;
}

/** Role the sheet closes with when a value was chosen. */
export const CHOSEN_ROLE = 'choose';

/** Role the sheet closes with when its link row was tapped. */
export const LINK_ROLE = 'link';

/** A row below the values that leads elsewhere; text keys or text. */
export interface ChoiceLink {
  readonly label: string;
  readonly hint?: string;
}

/**
 * Opens a sheet that closes with `CHOSEN_ROLE`: as high as its content on a
 * phone, a centred dialog on a tablet. `label` names the dialog when its
 * title alone does not. Resolves the chosen value, or undefined when the
 * sheet was closed without one.
 */
export async function openChosen<T>(
  modalController: ModalController,
  tablet: boolean,
  component: Type<unknown>,
  componentProps: Record<string, unknown>,
  label?: string,
): Promise<T | undefined> {
  const { data, role } = await openSheet<T>(modalController, {
    component,
    props: componentProps,
    tablet,
    label,
  });
  return role === CHOSEN_ROLE ? data : undefined;
}

/**
 * The values of a choice as a group of radio buttons in a sheet (a centred
 * dialog on tablets), opened from a choice row. Choosing a value closes the
 * sheet with it (role `choose`); the close button and a tap beside the sheet
 * close it without one.
 */
@Component({
  selector: 'app-choice-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonContent,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    SheetHeadComponent,
  ],
  template: `
    <app-sheet-head
      [title]="title()"
      (closed)="close($event, undefined, 'cancel')"
    />
    <ion-content>
      <ion-radio-group
        [value]="value()"
        [attr.aria-label]="title()"
        (ionChange)="choose($event)"
        (keydown)="chooseByKey($event)"
      >
        @for (section of sections(); track $index) {
          @let headId = section.head ? headIds + $index : null;
          @if (section.head) {
            <h2 class="bq-section-title" [id]="headId">
              {{ section.head | translate }}
            </h2>
          }
          <div
            [attr.role]="headId ? 'group' : null"
            [attr.aria-labelledby]="headId"
          >
            <ion-list class="bq-rows" inset>
              @for (option of section.options; track $index) {
                <ion-item lines="none">
                  <ion-radio
                    [value]="option.value"
                    justify="start"
                    labelPlacement="end"
                  >
                    <span class="label">{{ option.label | translate }}</span>
                    @if (option.hint) {
                      <span class="hint">{{ option.hint | translate }}</span>
                    }
                  </ion-radio>
                </ion-item>
              }
            </ion-list>
          </div>
        }
      </ion-radio-group>
      @if (link(); as link) {
        @let label = link.label | translate;
        @let hint = link.hint ? (link.hint | translate) : '';
        <ion-list class="bq-rows link" inset>
          <ion-item
            button
            detail
            lines="none"
            [attr.aria-label]="hint ? label + ', ' + hint : label"
            (click)="close($event.target, undefined, linkRole)"
          >
            <span aria-hidden="true">
              <span class="label">{{ label }}</span>
              @if (hint) {
                <span class="hint">{{ hint }}</span>
              }
            </span>
          </ion-item>
        </ion-list>
      }
    </ion-content>
  `,
  styles: `
    /* Room at the end of the sheet, above the home bar. */
    ion-content {
      --padding-bottom: calc(
        var(--bq-space-4) + env(safe-area-inset-bottom, 0px)
      );
    }

    ion-radio-group {
      display: block;
    }

    /* A sheet keeps its rows 12 below its head, a page 16. */
    ion-radio-group > div:first-child > ion-list.bq-rows {
      margin-top: var(--bq-space-3);
    }

    /*
     * A row of a choice: the circle first, 12 before the name, the name 17,
     * a line across the card between rows, 4 above and below the text. Ionic
     * adds the padding to the least height: 40 and 8 make the 48 of a row
     * of one line.
     */
    ion-list.bq-rows ion-item {
      --min-height: calc(48px - 2 * var(--bq-space-1));
      --padding-top: var(--bq-space-1);
      --padding-bottom: var(--bq-space-1);
    }

    ion-item + ion-item {
      border-top: 1px solid var(--bq-border-subtle);
    }

    /* Ionic's label keeps 10 above and below and 16 off the circle. */
    ion-radio::part(label) {
      margin-block: 0;
      margin-inline-start: var(--bq-space-3);
      white-space: normal;
    }

    .label,
    .hint {
      display: block;
    }

    /* 17 as the names of the sheet rows of the concept; the scale has no step for it. */
    .label {
      font-size: 1.0625rem;
      line-height: var(--bq-leading-caption);
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    /*
     * The row that leads elsewhere: 8 above and below its two lines, 62 in
     * all as the navigation row of the concept, so the name and the line
     * below it sit as on the other rows. Ionic adds the padding to the
     * least height.
     */
    ion-list.bq-rows.link ion-item {
      --min-height: calc(62px - 2 * var(--bq-space-2));
      --padding-top: var(--bq-space-2);
      --padding-bottom: var(--bq-space-2);
    }
  `,
})
export class ChoiceSheetComponent<T> {
  /** Name of the setting, shown as the title. */
  public readonly title = input.required<string>();
  public readonly options = input.required<readonly ChoiceOption<T>[]>();
  /** The chosen value. */
  public readonly value = input<T>();
  /** A row below the values that closes the sheet with `LINK_ROLE`. */
  public readonly link = input<ChoiceLink>();

  protected readonly linkRole = LINK_ROLE;
  protected readonly sections = computed(() => sectioned(this.options()));
  protected readonly headIds = `choice-sheet-${++sheets}-head-`;

  protected choose(event: RadioGroupCustomEvent<T>): void {
    if (chosenByPointer(event)) {
      void this.close(event.target, event.detail.value, CHOSEN_ROLE);
    }
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = radioChosenByKey(event);
    if (radio) {
      void this.close(radio, radio.value as T, CHOSEN_ROLE);
    }
  }

  /** Closes the sheet the element sits in. */
  protected close(
    from: EventTarget | null,
    value: T | undefined,
    role: string,
  ): Promise<void> {
    return closeSheet(from, value, role);
  }
}

/** The label of the chosen value, or the value itself without an option. */
export function choiceLabel<T>(
  options: readonly ChoiceOption<T>[],
  value: T,
): string {
  return (
    options.find((option) => option.value === value)?.label ?? String(value)
  );
}
