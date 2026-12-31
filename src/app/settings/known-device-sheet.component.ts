import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';

import { IonButton, IonIcon, IonInput, ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { pencilOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { moveInMenu } from '../../components/ui/action-sheet/action-sheet.component';
import { SheetHeadComponent } from '../../components/ui/sheet-head/sheet-head.component';
import { closeSheet, openSheet } from '../../components/ui/sheet/open-sheet';
import { focusAfterRender } from '../../services/a11y/focus-when-shown';

/** What was chosen in the sheet of a known device. */
export type KnownDeviceChoice =
  | { readonly action: 'rename'; readonly label: string }
  | { readonly action: 'forget' };

/** The longest name of a device; longer ones are cut on saving. */
export const DEVICE_LABEL_MAX = 40;

const CHOSEN = 'chosen';

/**
 * The sheet of a known device: its whole id, then renaming and forgetting
 * (brews stay). Renaming turns the sheet into a field with Save and Cancel
 * below each other; blank shows the name of the device again. As a question
 * (`ask`) it asks before a connected device is forgotten. Closes with the
 * choice; the caller carries it out.
 */
@Component({
  selector: 'app-known-device-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonButton, IonIcon, IonInput, SheetHeadComponent],
  // The entries look like those of every other sheet of actions.
  styleUrls: [
    '../../components/ui/action-sheet/action-sheet.component.scss',
    './known-device-sheet.component.scss',
  ],
  template: `
    @if (question()) {
      <app-sheet-head
        [title]="'KNOWN_DEVICES.FORGET_TITLE' | translate"
        (closed)="close($event)"
      />
      <div class="body">
        <p class="question">{{ question() }}</p>
        <div class="bq-answers">
          <ion-button
            class="bq-primary"
            color="accent"
            expand="block"
            (click)="choose($event.target, { action: 'forget' })"
          >
            <ion-icon slot="start" name="trash-outline" aria-hidden="true" />
            {{ 'KNOWN_DEVICES.FORGET_BUTTON' | translate }}
          </ion-button>
          <ion-button
            class="bq-text"
            fill="clear"
            (click)="close($event.target)"
          >
            {{ 'CANCEL' | translate }}
          </ion-button>
        </div>
      </div>
    } @else {
      <app-sheet-head [title]="title()" (closed)="close($event)" />
      <p class="device-id">
        <span class="id-label">{{ 'KNOWN_DEVICES.ID' | translate }}</span>
        {{ ' ' }}
        <span class="id">{{ deviceId() }}</span>
      </p>
      @if (renaming()) {
        <div class="body">
          <ion-input
            class="name-field"
            [label]="'KNOWN_DEVICES.NAME' | translate"
            labelPlacement="stacked"
            fill="outline"
            [maxlength]="maxLength"
            [placeholder]="placeholder()"
            [value]="label()"
            autocapitalize="sentences"
            (keydown.enter)="enter($event)"
          />
          <div class="bq-answers">
            <ion-button
              class="bq-primary save"
              color="accent"
              expand="block"
              (click)="save($event.target)"
            >
              {{ 'SAVE' | translate }}
            </ion-button>
            <ion-button
              class="bq-text"
              fill="clear"
              (click)="renaming.set(false)"
            >
              {{ 'CANCEL' | translate }}
            </ion-button>
          </div>
        </div>
      } @else {
        <div
          class="menu"
          role="menu"
          tabindex="-1"
          [attr.aria-label]="title()"
          (keydown)="move($event)"
        >
          <button
            type="button"
            role="menuitem"
            class="entry rename"
            (click)="startRenaming()"
          >
            <ion-icon name="pencil-outline" aria-hidden="true" />
            <span class="label">{{
              'KNOWN_DEVICES.RENAME_ACTION' | translate
            }}</span>
          </button>
          <button
            type="button"
            role="menuitem"
            class="entry danger forget"
            tabindex="-1"
            [attr.aria-haspopup]="asks() ? 'dialog' : null"
            (click)="choose($event.currentTarget, { action: 'forget' })"
          >
            <ion-icon name="trash-outline" aria-hidden="true" />
            <span class="label">
              {{ 'KNOWN_DEVICES.FORGET_ACTION' | translate }}
              <span class="note">{{
                'KNOWN_DEVICES.BREWS_STAY' | translate
              }}</span>
            </span>
          </button>
        </div>
      }
    }
  `,
})
export class KnownDeviceSheetComponent {
  /** The name of the device: the title and the name of the dialog. */
  public readonly title = input('');
  /** The whole id, which the list shortens. */
  public readonly deviceId = input('');
  /** The user's name for it, '' for none. */
  public readonly label = input('');
  /** What the device calls itself, shown in an empty name field. */
  public readonly placeholder = input('');
  /** Forgetting asks first (connected device), so the entry opens a dialog. */
  public readonly asks = input(false);
  /** Set: the sheet asks this before the device is forgotten. */
  public readonly question = input('');

  protected readonly renaming = signal(false);
  protected readonly maxLength = DEVICE_LABEL_MAX;
  protected readonly move = moveInMenu;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public constructor() {
    addIcons({ pencilOutline, trashOutline });
  }

  /**
   * Opens the sheet of a device and resolves the choice; undefined when it
   * was closed. Focus goes to the title once shown, and back to where it was
   * when the sheet closes (Ionic).
   */
  public static async open(
    modalController: ModalController,
    tablet: boolean,
    props: {
      readonly title: string;
      readonly deviceId: string;
      readonly label: string;
      readonly placeholder: string;
      readonly asks: boolean;
    },
  ): Promise<KnownDeviceChoice | undefined> {
    const { data, role } = await openSheet<KnownDeviceChoice>(modalController, {
      component: KnownDeviceSheetComponent,
      props: { ...props },
      tablet,
      focus: 'title',
      label: props.title,
    });
    return role === CHOSEN ? data : undefined;
  }

  /** Asks before a connected device is forgotten; resolves whether to. */
  public static async ask(
    modalController: ModalController,
    tablet: boolean,
    question: string,
    title: string,
  ): Promise<boolean> {
    const { role } = await openSheet<KnownDeviceChoice>(modalController, {
      component: KnownDeviceSheetComponent,
      props: { question },
      tablet,
      label: title,
      alert: true,
    });
    return role === CHOSEN;
  }

  protected startRenaming(): void {
    this.renaming.set(true);
    focusAfterRender(this.injector, () => this.field());
  }

  /** The text field inside the Ionic input. */
  private field(): HTMLInputElement | null {
    return this.host.nativeElement.querySelector<HTMLInputElement>(
      '.name-field input',
    );
  }

  /**
   * On pressing, not on letting go: the Enter that chose to rename is still
   * down when the field takes the focus, and would save at once.
   */
  protected enter(event: Event): void {
    const { repeat, isComposing } = event as KeyboardEvent;
    if (!repeat && !isComposing) {
      void this.save(event.target);
    }
  }

  protected async save(from: EventTarget | null): Promise<void> {
    const typed = this.field()?.value ?? '';
    await this.choose(from, {
      action: 'rename',
      label: typed.trim().slice(0, DEVICE_LABEL_MAX),
    });
  }

  protected async choose(
    from: EventTarget | null,
    choice: KnownDeviceChoice,
  ): Promise<void> {
    await closeSheet(from, choice, CHOSEN);
  }

  protected async close(from: EventTarget | null): Promise<void> {
    await closeSheet(from);
  }
}
