import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonModalToken,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { CellComponent } from '../../../components/ui/cell/cell.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { SheetKeysComponent } from '../../../components/ui/sheet-keys/sheet-keys.component';
import { openSheet } from '../../../components/ui/sheet/open-sheet';
import { appText } from '../../../services/i18n/app-language';
import { DEVICE_LABEL_MAX } from '../../../stores/settings/known-device-rules';

const NAMED = 'named';

/**
 * "Rename device": a name of the user's own for a Bluetooth grinder; blank is the name
 * that it tells of itself. Stores nothing.
 */
@Component({
  selector: 'app-grinder-name-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    CellComponent,
    IonContent,
    IonFooter,
    SheetEdgeComponent,
    SheetHeadComponent,
    SheetKeysComponent,
  ],
  styles: `
    /* Above it there is room for the ring of the focus. */
    .field {
      padding: var(--bq-space-1) var(--bq-gutter) 0;
    }

    p {
      margin: calc(var(--bq-space-1) * 1.5) 0 0;
      color: var(--bq-text-secondary);
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <app-sheet-head [title]="'GRINDER.RENAME' | translate" (closed)="close()" />
    <ion-content>
      <app-sheet-edge />
      <div class="field">
        <app-cell
          label="KNOWN_DEVICES.NAME"
          kind="text"
          [terms]="true"
          [maxLength]="maxLength"
          data-sr-focus
          [(value)]="typed"
          [warnedBy]="hintId"
        />
        <p [id]="hintId">
          {{ 'GRINDER.RENAME_HINT' | translate: { name: ownName() } }}
        </p>
      </div>
    </ion-content>
    <ion-footer class="ion-no-border">
      <app-sheet-keys
        [keys]="keys()"
        (pressed)="$event === 'save' ? save() : close()"
      />
    </ion-footer>
  `,
})
export class GrinderNameSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly text = appText();

  /** What the user calls it now, '' for no name of his own. */
  public readonly label = input.required<string>();
  /** What it calls itself. */
  public readonly ownName = input.required<string>();

  protected readonly maxLength = DEVICE_LABEL_MAX;
  protected readonly hintId = 'grinder-name-hint';
  protected readonly typed = linkedSignal(() => this.label() || this.ownName());
  protected readonly keys = computed(() => [
    {
      press: 'save',
      text: this.text('SAVE'),
      isMain: true,
      isAlone: true,
    },
    { press: 'cancel', text: this.text('CANCEL'), isQuiet: true },
  ]);

  /** Resolves the new name, '' for that of the grinder; undefined where it was closed. */
  public static async ask(
    modalController: ModalController,
    tablet: boolean,
    title: string,
    props: { readonly label: string; readonly ownName: string },
  ): Promise<string | undefined> {
    const { data, role } = await openSheet<string>(modalController, {
      component: GrinderNameSheetComponent,
      props: { ...props },
      tablet,
      label: title,
      focus: true,
    });
    return role === NAMED ? data : undefined;
  }

  protected save(): void {
    const name = this.typed().trim().slice(0, DEVICE_LABEL_MAX);
    void this.hostModal?.dismiss(name === this.ownName() ? '' : name, NAMED);
  }

  protected close(): void {
    void this.hostModal?.dismiss(undefined, 'cancel');
  }
}
