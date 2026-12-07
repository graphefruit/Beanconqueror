import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonTitle,
  IonToolbar,
  ModalController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  ChoiceRowsComponent,
  ChoiceRowsItem,
} from '../../../components/ui/choice-rows/choice-rows.component';
import { ScaleRole } from '../../../interfaces/settings/iScaleSetup';

/** Role the sheet closes with when a role was chosen. */
const ROLE_CHOSEN = 'chosen';

/** The name of a role, also as the word in a sentence. */
export const ROLE_NAME_KEYS: Readonly<Record<ScaleRole, string>> = {
  all: 'SCALE_ROLE.ALL',
  espresso: 'BEAN_ROASTING_TYPE_ESPRESSO',
  filter: 'BEAN_ROASTING_TYPE_FILTER',
};

const HINT_KEYS: Readonly<Record<ScaleRole, string>> = {
  all: 'SCALE_ROLE.ALL_HINT',
  espresso: 'SCALE_ROLE.ESPRESSO_HINT',
  filter: 'SCALE_ROLE.FILTER_HINT',
};

const ROLES: readonly ScaleRole[] = ['all', 'espresso', 'filter'];

export interface ScaleRoleSheetProps {
  /** The name of the scale. */
  readonly name: string;
  /** Its role; undefined for a scale being added. */
  readonly role: ScaleRole | undefined;
  /** The other scale with its role, if there is one. */
  readonly otherName: string;
  readonly otherRole: ScaleRole | undefined;
}

/**
 * Opens "Use for" for a scale. Its dialog name is the title with the name of
 * the scale. Resolves the chosen role, or undefined when it was closed.
 */
export async function openScaleRoleSheet(
  modalController: ModalController,
  translate: TranslateService,
  tablet: boolean,
  props: ScaleRoleSheetProps,
): Promise<ScaleRole | undefined> {
  const label = `${translate.instant('SCALE_ROLE.USE_FOR')}, ${props.name}`;
  const modal = await modalController.create({
    component: ScaleRoleSheetComponent,
    cssClass: 'bq-sheet',
    ...(tablet ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
    componentProps: { ...props },
    htmlAttributes: { 'aria-label': label },
  });
  await modal.present();
  const { data, role } = await modal.onWillDismiss<ScaleRole>();
  return role === ROLE_CHOSEN ? data : undefined;
}

/**
 * "Use for": everything, espresso or filter, each with what it means. When
 * the other scale holds a role and would get the former role of this one,
 * the row says so beforehand. A scale being added cannot be for everything
 * while the other one is. A role is taken only on a tap, Space or Enter;
 * the sheet then closes with it.
 */
@Component({
  selector: 'app-scale-role-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    ChoiceRowsComponent,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
  ],
  template: `
    <ion-header>
      <ion-toolbar class="bq-head bq-head--sheet">
        <ion-buttons slot="end">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span class="title" role="heading" aria-level="1">{{
            'SCALE_ROLE.USE_FOR' | translate
          }}</span>
          <span class="sub">{{ name() }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="body">
        <app-choice-rows
          [rows]="rows()"
          [value]="role()"
          [label]="'SCALE_ROLE.USE_FOR' | translate"
          (chosen)="close($event)"
        />
      </div>
    </ion-content>
  `,
  styles: `
    ion-title {
      text-align: start;
    }

    .title,
    .sub {
      display: block;
      white-space: normal;
    }

    .title {
      font-size: var(--bq-type-lead);
      font-weight: 600;
    }

    .sub {
      font-size: var(--bq-type-caption);
      font-weight: 400;
      color: var(--bq-text-secondary);
    }

    .body {
      padding: var(--bq-space-2) var(--bq-space-4) var(--bq-space-6);
    }
  `,
})
export class ScaleRoleSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly choices = viewChild(ChoiceRowsComponent);

  public readonly name = input.required<string>();
  public readonly role = input<ScaleRole>();
  public readonly otherName = input('');
  public readonly otherRole = input<ScaleRole>();

  protected readonly rows = computed((): ChoiceRowsItem<ScaleRole>[] => {
    const own = this.role();
    const other = this.otherRole();
    const word = (role: ScaleRole) =>
      this.translate.instant(ROLE_NAME_KEYS[role]) as string;
    return ROLES.map((role) => {
      const lines = [this.translate.instant(HINT_KEYS[role]) as string];
      // Adding: no swap, and "everything" stays with the first scale.
      const taken = own === undefined && other === role && role === 'all';
      if (taken) {
        lines.push(
          this.translate.instant('SCALE_ROLE.ALL_TAKEN', {
            name: this.otherName(),
          }),
        );
      } else if (own !== undefined && other === role && own !== role) {
        lines.push(
          this.translate.instant('SCALE_ROLE.SWAP', {
            name: this.otherName(),
            role: word(own),
          }),
        );
      }
      return {
        value: role,
        label: word(role),
        hint: lines.join('\n'),
        disabled: taken || (own === undefined && other === role),
      };
    });
  });

  public constructor() {
    addIcons({ closeOutline });
    // The chosen role is in sight and takes the focus when the sheet opens.
    afterNextRender(() => this.choices()?.focusChosen());
  }

  protected close(role?: ScaleRole): void {
    void this.hostModal?.dismiss(
      role,
      role === undefined ? 'cancel' : ROLE_CHOSEN,
    );
  }
}
