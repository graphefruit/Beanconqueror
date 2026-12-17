import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonReorder,
  IonReorderGroup,
  ItemReorderEventDetail,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../../components/reorder-buttons/reorder-buttons.component';
import { BarTitleComponent } from '../../../components/ui/bar-title/bar-title.component';
import { ListHeadComponent } from '../../../components/ui/list-head/list-head.component';
import { UIAlert } from '../../../services/uiAlert';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { VesselActionRunner } from '../../../stores/vessels/vessel-action-runner';
import { VesselCommands } from '../../../stores/vessels/vessel-commands';
import {
  inOwnOrder,
  movedSortIndexes,
  vesselLists,
  vesselSubline,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VESSELS_ROUTE } from '../vessel-menu';
import { VesselWording } from '../vessel-wording';

/**
 * "Set sort order" (V5 T13): the current vessels in their custom order, each
 * with a handle to drag it and, as dragging is never the only way, buttons
 * that move it one place up or down. Every move is saved at once; the list
 * and the vessel chooser follow it under "Custom sort".
 */
@Component({
  selector: 'app-vessel-order',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    ReorderButtonsComponent,
    IonBackButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonReorder,
    IonReorderGroup,
  ],
  styles: `
    ion-item {
      --min-height: var(--bq-touch-target);
    }

    .sub {
      margin: calc(-1 * var(--bq-space-2)) var(--bq-gutter) var(--bq-space-4);
      font-size: var(--bq-type-body);
      color: var(--bq-text-secondary);
    }

    .text {
      display: flex;
      flex: 1 1 auto;
      flex-direction: column;
      gap: var(--bq-space-1);
      min-width: 0;
      padding-block: var(--bq-space-2);
      overflow-wrap: anywhere;
    }

    .line {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ion-header>
      <!-- The bar of the list it opens from: "‹ Vessels" (V5 T13). -->
      <app-header class="bq-list-bar" singleLine title="">
        <ion-back-button
          header-slot="start"
          class="bq-backlink"
          icon="chevron-back-outline"
          [text]="'VESSEL.NAV' | translate"
          [attr.aria-label]="
            'LIST_HEAD_BACK_TO' | translate: { name: 'VESSEL.NAV' | translate }
          "
          [defaultHref]="back"
        />
        <app-bar-title
          header-slot="start"
          [title]="'VESSEL.ORDER_TITLE' | translate"
          titleId="vessel-order-title"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <app-list-head
        titleId="vessel-order-title"
        searchName=""
        [title]="'VESSEL.ORDER_TITLE' | translate"
        [searchable]="false"
      >
        <p class="sub">{{ 'VESSEL.NAV' | translate }}</p>
      </app-list-head>
      <ion-list
        class="bq-rows"
        inset
        role="list"
        aria-labelledby="vessel-order-title"
      >
        <ion-reorder-group [disabled]="false" (ionReorderEnd)="dropped($event)">
          @for (
            row of rows();
            track row.uuid;
            let index = $index;
            let last = $last
          ) {
            <ion-item role="listitem" [lines]="last ? 'none' : 'full'">
              <span class="text">
                <span>{{ row.name }}</span>
                @if (row.line) {
                  <span class="line">{{ row.line }}</span>
                }
              </span>
              <app-reorder-buttons
                [index]="index"
                [count]="rows().length"
                [name]="row.name"
                (moved)="move($event)"
              />
              <ion-reorder slot="end" aria-hidden="true">
                <ion-icon name="beanconqueror-grip" />
              </ion-reorder>
            </ion-item>
          }
        </ion-reorder-group>
      </ion-list>
    </ion-content>
  `,
})
export class VesselOrderPage {
  private readonly vessels = inject(VesselStore);
  private readonly hidden = inject(VesselActionRunner).hidden;
  private readonly commands = inject(VesselCommands);
  private readonly usage = inject(BrewUsageStore);
  private readonly words = inject(VesselWording);
  private readonly uiAlert = inject(UIAlert);

  protected readonly back = VESSELS_ROUTE;

  /** The current vessels in their order; a move shows before it is saved. */
  private readonly ordered = linkedSignal(() =>
    inOwnOrder(
      vesselLists(
        this.vessels
          .entries()
          .filter((vessel) => !this.hidden().has(vessel.config.uuid)),
      ).open,
    ),
  );

  protected readonly rows = computed(() =>
    this.ordered().map((vessel) => ({
      uuid: vessel.config.uuid,
      name: vessel.name,
      line: vesselSubline(
        vessel,
        this.usage.byVessel().get(vessel.config.uuid)?.brews ?? 0,
        undefined,
        this.words.shownWords(),
      ).join(' · '),
    })),
  );

  protected dropped(event: CustomEvent<ItemReorderEventDetail>): void {
    // The list keeps the place the vessel was dropped at.
    event.detail.complete();
    void this.move(event.detail);
  }

  /** Moves a vessel and saves the places that changed. */
  protected async move({ from, to }: ReorderMove): Promise<void> {
    const before = this.ordered();
    const places = movedSortIndexes(before, from, to);
    const moved = [...before];
    moved.splice(to, 0, ...moved.splice(from, 1));
    this.ordered.set(moved);
    if (
      !(await storedOrReported(this.uiAlert, () =>
        this.commands.reorder(places),
      ))
    ) {
      this.ordered.set(before);
    }
  }
}

export default VesselOrderPage;
