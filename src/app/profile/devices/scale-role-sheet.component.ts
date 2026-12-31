import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';

import { IonContent, IonModalToken, ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  ChoiceRowsComponent,
  ChoiceRowsOption,
} from '../../../components/ui/choice-rows/choice-rows.component';
import {
  CHOSEN_ROLE,
  openChosen,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import { ScaleRole } from '../../../interfaces/settings/iScaleSetup';
import {
  ROLE_NAME_KEYS,
  SCALE_ROLES,
} from '../../../stores/settings/scale-role-rules';

const HINT_KEYS: Readonly<Record<ScaleRole, string>> = {
  all: 'SCALE_ROLE.ALL_HINT',
  espresso: 'SCALE_ROLE.ESPRESSO_HINT',
  filter: 'SCALE_ROLE.FILTER_HINT',
};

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
export function openScaleRoleSheet(
  modalController: ModalController,
  translate: TranslateService,
  tablet: boolean,
  props: ScaleRoleSheetProps,
): Promise<ScaleRole | undefined> {
  return openChosen<ScaleRole>(
    modalController,
    tablet,
    ScaleRoleSheetComponent,
    { ...props },
    `${translate.instant('SCALE_ROLE.USE_FOR')}, ${props.name}`,
  );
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
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    ChoiceRowsComponent,
    IonContent,
  ],
  template: `
    <app-sheet-head
      [title]="'SCALE_ROLE.USE_FOR' | translate"
      titleId="scale-role-title"
      (closed)="close()"
    >
      <span class="sub">{{ name() }}</span>
    </app-sheet-head>
    <ion-content>
      <app-sheet-edge />
      <app-choice-rows
        labelledBy="scale-role-title"
        [options]="options()"
        [value]="role()"
        (chosen)="close($event)"
      />
    </ion-content>
  `,
  styles: `
    .sub {
      display: block;
      font-size: var(--bq-type-caption);
      font-weight: 400;
      color: var(--bq-text-secondary);
    }

    app-choice-rows {
      padding-block: var(--bq-space-2) var(--bq-space-6);
    }
  `,
})
export class ScaleRoleSheetComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly choices = viewChild.required(ChoiceRowsComponent<ScaleRole>);

  public readonly name = input.required<string>();
  public readonly role = input<ScaleRole>();
  public readonly otherName = input('');
  public readonly otherRole = input<ScaleRole>();

  protected readonly options = computed((): ChoiceRowsOption<ScaleRole>[] => {
    const own = this.role();
    const other = this.otherRole();
    const word = (role: ScaleRole) =>
      this.translate.instant(ROLE_NAME_KEYS[role]) as string;
    return SCALE_ROLES.map((role) => {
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
    // Once the sheet stands, the chosen role is whole in sight and takes the focus.
    afterNextRender(() => {
      const modal = this.host.closest('ion-modal');
      const reveal = () => {
        this.choices().reveal();
        this.choices().focus(this.role());
      };
      if (modal) {
        modal.addEventListener('ionModalDidPresent', reveal, { once: true });
      } else {
        reveal();
      }
    });
  }

  protected close(role?: ScaleRole): void {
    void this.hostModal?.dismiss(
      role,
      role === undefined ? 'cancel' : CHOSEN_ROLE,
    );
  }
}
