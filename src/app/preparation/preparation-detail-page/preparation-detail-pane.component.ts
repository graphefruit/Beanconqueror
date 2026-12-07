import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import {
  CardAction,
  CardActionsComponent,
} from '../../../components/ui/card-actions/card-actions.component';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  preparationBar,
  PreparationRole,
} from '../../../stores/preparations/preparation-action-rules';
import { machineAsked } from '../../../stores/preparations/preparation-detail-rules';
import { MachinePower } from '../../../stores/preparations/preparation-device-rules';
import { PreparationMenu } from '../preparation-menu';
import { PreparationDetailViewComponent } from './preparation-detail-view.component';

/** Id of the title that names the right column (`app-split-view`). */
export const PREPARATION_PANE_TITLE = 'preparation-pane-title';

/**
 * The detail of a method in the right column beside the list on a wide
 * tablet: no head of its own, the title with its picture, then
 * "Edit · Brew (Barista) · …" on a card; the sheet of "…" has no "Details".
 * Edit and the machine settings open in that column, which the list page
 * decides (`edit`, `machine`); `gone` once the method has left the list.
 */
@Component({
  selector: 'app-preparation-detail-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CardActionsComponent, PreparationDetailViewComponent],
  styles: `
    :host {
      display: block;
      padding-top: var(--bq-space-3);
    }

    .bar-card {
      margin: var(--bq-space-3) var(--bq-gutter) 0;
      padding: var(--bq-card-pad);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-card-edge);
      overflow: hidden;
    }
  `,
  template: `
    <app-preparation-detail-view
      [preparation]="preparation()"
      [power]="power()"
      [level]="2"
      [titleId]="titleId"
      (switchOn)="switchOn()"
      (machineSettings)="machine.emit()"
      (manageTools)="edit.emit()"
      (fields)="fields()"
    >
      <div bqAfterTitle class="bar-card">
        <app-card-actions
          [actions]="bar()"
          [name]="preparation().name"
          [menuOpen]="menuOpen()"
          (action)="act($event)"
          (more)="more()"
        />
      </div>
    </app-preparation-detail-view>
  `,
})
export class PreparationDetailPaneComponent {
  private readonly menu = inject(PreparationMenu);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly destroyed = signal(false);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** Edit was chosen; the list page opens the form in the column. */
  public readonly edit = output();
  /** The machine settings were chosen. */
  public readonly machine = output();
  /** Archived, restored or deleted: the list page clears the selection. */
  public readonly gone = output();

  protected readonly titleId = PREPARATION_PANE_TITLE;
  protected readonly menuOpen = signal(false);
  protected readonly power = signal<MachinePower>('checking');
  protected readonly bar = computed((): CardAction[] =>
    preparationBar(this.preparation()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
    })),
  );

  private readonly asked = computed(() => machineAsked(this.preparation()));
  /** Only the answer to the newest question is shown. */
  private question = 0;

  public constructor() {
    inject(DestroyRef).onDestroy(() => this.destroyed.set(true));
    // Asked again for another method shown in the column, or another machine.
    effect(() => {
      this.asked();
      untracked(() => void this.readPower());
    });
  }

  protected async act(role: string): Promise<void> {
    await this.run(role as PreparationRole | undefined);
  }

  protected async more(): Promise<void> {
    this.menuOpen.set(true);
    const role = await this.menu.pick(this.preparation(), true);
    this.menuOpen.set(false);
    await this.run(role as PreparationRole | undefined);
  }

  protected async switchOn(): Promise<void> {
    await this.menu.switchPower(this.preparation(), 'on');
    await this.readPower();
  }

  protected async fields(): Promise<void> {
    await this.uiPreparationHelper.editCustomParameters(this.preparation());
  }

  /** Edit opens in the column; the rest as on the page. */
  private async run(role: PreparationRole | undefined): Promise<void> {
    if (role === PREPARATION_ACTION.EDIT) {
      this.edit.emit();
      return;
    }
    const switched = await this.menu.run(this.preparation(), role, () =>
      this.gone.emit(),
    );
    if (switched) {
      await this.readPower();
    }
  }

  private async readPower(): Promise<void> {
    const question = ++this.question;
    this.power.set('checking');
    const power = await this.menu.readPower(this.preparation());
    if (!this.destroyed() && question === this.question) {
      this.power.set(power);
    }
  }
}
