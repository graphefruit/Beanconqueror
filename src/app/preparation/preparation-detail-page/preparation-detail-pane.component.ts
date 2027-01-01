import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import { IonContent, IonFooter, IonHeader } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flashOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { DetailBarComponent } from '../../../components/ui/detail/detail-bar.component';
import { SaveLineComponent } from '../../../components/ui/save-line/save-line.component';
import { PREPARATION_ACTION } from '../../../enums/preparations/preparationAction';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIPreparationHelper } from '../../../services/uiPreparationHelper';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  preparationFoot,
  PreparationRole,
} from '../../../stores/preparations/preparation-action-rules';
import { machineAsked } from '../../../stores/preparations/preparation-detail-rules';
import { SubordinateHeadingsDirective } from '../../profile/subordinate-headings.directive';
import { PreparationMenu } from '../preparation-menu';
import { PreparationDetailViewComponent } from './preparation-detail-view.component';

/** Id of the title that names the right column (`app-split-view`). */
export const PREPARATION_PANE_TITLE = 'preparation-pane-title';

/**
 * The detail of a method in the right column beside the list on a wide
 * tablet: the bar of the details without Back, what the page shows and at the
 * foot its main action; the sheet of "…" has no "Details". Edit, a copy and the
 * machine settings open as the list page decides (`edit`, `duplicate`, `machine`); `gone`
 * once the method has left the list.
 */
@Component({
  selector: 'app-preparation-detail-pane',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'ion-page' },
  imports: [
    TranslatePipe,
    DetailBarComponent,
    PreparationDetailViewComponent,
    SaveLineComponent,
    SubordinateHeadingsDirective,
    IonContent,
    IonFooter,
    IonHeader,
  ],
  template: `
    <ion-header>
      <app-detail-bar
        inPane
        [title]="'BREW_DATA_PREPARATION_METHOD' | translate"
        [name]="preparation().name"
        [menuOpen]="menuOpen()"
        editLabel="PREPARATION_FORM_EDIT_TITLE"
        (edit)="edit.emit()"
        (more)="more()"
      />
    </ion-header>
    <ion-content>
      <app-preparation-detail-view
        appSubordinateHeadings
        [preparation]="preparation()"
        [power]="power()"
        [titleId]="titleId"
        (switchOn)="switchOn()"
        (machineSettings)="machine.emit()"
        (manageTools)="edit.emit()"
        (fields)="fields()"
      />
    </ion-content>
    @if (main(); as action) {
      <ion-footer class="ion-no-border">
        <app-save-line
          detail
          [icon]="action.icon"
          [label]="action.translationKey"
          (save)="act(action.role)"
        />
      </ion-footer>
    }
  `,
})
export class PreparationDetailPaneComponent {
  private readonly menu = inject(PreparationMenu);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** Edit was chosen; the list page opens the form in the column. */
  public readonly edit = output();
  /** "Duplicate" was chosen; the copy opens there, too. */
  public readonly duplicate = output();
  /** The machine settings were chosen. */
  public readonly machine = output();
  /** Archived, restored or deleted: the list page clears the selection. */
  public readonly gone = output();

  protected readonly titleId = PREPARATION_PANE_TITLE;
  protected readonly menuOpen = signal(false);
  protected readonly power = computed(() =>
    this.menu.powerOf(this.preparation().config.uuid),
  );
  protected readonly main = computed(() => preparationFoot(this.preparation()));

  private readonly asked = computed(() => machineAsked(this.preparation()));

  public constructor() {
    addIcons({ flashOutline });
    // Asked again for another method shown in the column, or another machine.
    effect(() => {
      this.asked();
      untracked(() => void this.menu.readPower(this.preparation()));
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
    await this.menu.readPower(this.preparation());
  }

  protected async fields(): Promise<void> {
    await this.uiPreparationHelper.editCustomParameters(this.preparation());
  }

  /** Edit and a copy open in the column; the rest as on the page. */
  private async run(role: PreparationRole | undefined): Promise<void> {
    if (role === PREPARATION_ACTION.EDIT) {
      this.edit.emit();
      return;
    }
    if (role === PREPARATION_ACTION.REPEAT) {
      this.duplicate.emit();
      return;
    }
    const switched = await this.menu.run(this.preparation(), role, () =>
      this.gone.emit(),
    );
    if (switched) {
      await this.menu.readPower(this.preparation());
    }
  }
}
