import { ChangeDetectionStrategy, Component, input, Type } from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonTitle,
  IonToolbar,
  ModalController,
  RadioGroupCustomEvent,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** One value of a choice; `label` and `hint` are translated text keys or text. */
export interface ChoiceOption<T> {
  readonly value: T;
  readonly label: string;
  readonly hint?: string;
}

/** Role the sheet closes with when a value was chosen. */
export const CHOSEN_ROLE = 'choose';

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
  const modal = await modalController.create({
    component,
    cssClass: 'bq-sheet',
    ...(tablet ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
    componentProps,
    ...(label ? { htmlAttributes: { 'aria-label': label } } : {}),
  });
  await modal.present();
  const { data, role } = await modal.onWillDismiss<T>();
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
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonTitle,
    IonToolbar,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target, undefined, 'cancel')"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{ title() }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list class="bq-rows" inset>
        <ion-radio-group
          [value]="value()"
          (ionChange)="choose($event)"
          (keydown)="chooseByKey($event)"
        >
          @for (option of options(); track $index) {
            <ion-item>
              <ion-radio [value]="option.value" justify="space-between">
                <span class="label">{{ option.label | translate }}</span>
                @if (option.hint) {
                  <span class="hint">{{ option.hint | translate }}</span>
                }
              </ion-radio>
            </ion-item>
          }
        </ion-radio-group>
      </ion-list>
    </ion-content>
  `,
  styles: `
    ion-radio::part(label) {
      white-space: normal;
    }

    .label,
    .hint {
      display: block;
    }

    .hint {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
})
export class ChoiceSheetComponent<T> {
  /** Name of the setting, shown as the title. */
  public readonly title = input.required<string>();
  public readonly options = input.required<readonly ChoiceOption<T>[]>();
  /** The chosen value. */
  public readonly value = input<T>();

  public constructor() {
    addIcons({ closeOutline });
  }

  protected choose(event: RadioGroupCustomEvent<T>): void {
    // Ionic checks the next radio on an arrow key; closing then would leave
    // a keyboard only the neighbour of the chosen value. Keys choose below.
    if (event.detail.event instanceof KeyboardEvent) {
      return;
    }
    void this.close(event.target, event.detail.value, CHOSEN_ROLE);
  }

  protected chooseByKey(event: KeyboardEvent): void {
    const radio = (event.target as HTMLElement | null)?.closest('ion-radio');
    if (radio && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      void this.close(radio, radio.value as T, CHOSEN_ROLE);
    }
  }

  /** Closes the sheet the element sits in. */
  protected async close(
    from: EventTarget | null,
    value: T | undefined,
    role: string,
  ): Promise<void> {
    const modal = (from as HTMLElement | null)?.closest('ion-modal');
    await modal?.dismiss(value, role);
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
