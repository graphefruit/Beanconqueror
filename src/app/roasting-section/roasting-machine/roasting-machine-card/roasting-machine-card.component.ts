import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import {
  CardAction,
  CardActionsComponent,
} from '../../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { IRoastingMachine } from '../../../../interfaces/roasting-machine/iRoastingMachine';
import { isArchived } from '../../../../stores/core/archive-rules';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { machineCardBar } from '../../../../stores/roasting-machines/roasting-machine-action-rules';
import { RoastingMachineWording } from '../roasting-machine-wording';

/**
 * The row of a roasting machine, as at a grinder: its photo only when it
 * has one, the name and below it its roasts and the day of the last one
 * ("30 roasts · last 12 Dec"). Opened, the amount roasted follows, then
 * Edit · Details · "…" (Edit · Unarchive when archived); a long press opens
 * the sheet of "…" as well. The page carries out the actions.
 */
@Component({
  selector: 'app-roasting-machine-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'roasting-machine-card',
    '[attr.data-roasting-machine]': 'machine().config.uuid',
  },
  imports: [ListRowComponent, CardActionsComponent, ThumbComponent],
  styles: ':host { display: block; }',
  template: `
    <app-list-row
      leadFill
      [title]="name()"
      [subtitle]="subline().shown"
      [said]="said()"
      [expanded]="expanded()"
      [current]="current()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb
        bqLead
        size="edge"
        icon="beanconqueror-nodo-flame"
        [photo]="photo()"
      />
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded()) {
        <dl bqExtra class="bq-facts">
          <div>
            <dt>
              {{
                words.t(
                  'ROASTING_SECTION.ROASTING_MACHINE.TOTAL_ROAST_QUANTITY'
                )
              }}
            </dt>
            <dd>
              <span aria-hidden="true">{{ amount().shown }}</span><span
                class="visually-hidden"
                >{{ amount().said }}</span
              >
            </dd>
          </div>
        </dl>
      }
      @if (expanded()) {
        <app-card-actions
          [actions]="bar()"
          [name]="name()"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class RoastingMachineCardComponent {
  protected readonly words = inject(RoastingMachineWording);

  public readonly machine = input.required<DeepReadonly<IRoastingMachine>>();
  public readonly expanded = input(false);
  /** Beside the detail on a wide tablet: whether this machine is shown. */
  public readonly current = input<boolean | undefined>(undefined);
  public readonly menuOpen = input(false);
  /** Among current machines, as a hit of the search: "Archived" leads its line. */
  public readonly archivedFirst = input(false);
  public readonly toggled = output<void>();
  /** A button of the bar: ROASTING_MACHINE_ACTION.EDIT, DETAIL or UNARCHIVE. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();

  protected readonly name = computed(() => this.words.name(this.machine()));
  protected readonly photo = computed(() => this.machine().attachments?.[0]);
  private readonly stats = computed(() =>
    this.words.stats(this.machine().config.uuid),
  );
  private readonly line = computed(() => this.words.subline(this.stats()));
  protected readonly subline = computed(() =>
    this.archivedFirst() && isArchived(this.machine())
      ? {
          shown: [this.words.t('ARCHIVED'), ...this.line().shown],
          said: this.line().said,
        }
      : this.line(),
  );
  protected readonly amount = computed(() => this.words.amount(this.stats()));
  protected readonly panelId = computed(
    () => `roasting-machine-${this.machine().config.uuid}-actions`,
  );

  protected readonly bar = computed((): CardAction[] =>
    machineCardBar(this.machine()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
    })),
  );

  /** What a screen reader says after the name: the line below it in words. */
  protected readonly said = computed(() =>
    [
      ...this.subline().said,
      isArchived(this.machine()) ? this.words.t('MILL_CARD_SAY_ARCHIVED') : '',
    ]
      .filter((part) => part !== '')
      .map((part) => `, ${part}`)
      .join(''),
  );
}
