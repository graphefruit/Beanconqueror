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
import { addIcons } from 'ionicons';
import { reorderThreeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { storedOrReported } from '../../../classes/storedOrReported';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  ReorderButtonsComponent,
  ReorderMove,
} from '../../../components/reorder-buttons/reorder-buttons.component';
import { IVessel } from '../../../interfaces/vessel/iVessel';
import { UIAlert } from '../../../services/uiAlert';
import { BrewUsageStore } from '../../../stores/brews/brew-usage.store';
import { DeepReadonly } from '../../../stores/core/read-only';
import { VesselActionRunner } from '../../../stores/vessels/vessel-action-runner';
import { VesselCommands } from '../../../stores/vessels/vessel-commands';
import {
  inOwnOrder,
  movedSortIndexes,
  vesselGrams,
  vesselLists,
} from '../../../stores/vessels/vessel-rules';
import { VesselStore } from '../../../stores/vessels/vessel.store';
import { VESSELS_ROUTE } from '../vessel-menu';
import { VesselWording } from '../vessel-wording';

/**
 * "Set sort order": the current vessels in their custom order, each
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
  styleUrl: '../../equipment/order-rows.scss',
  // As large as the arrows beside it.
  styles: `
    ion-reorder ion-icon {
      font-size: var(--bq-space-6);
      color: var(--bq-text-secondary);
    }
  `,
  template: `
    <ion-header>
      <app-header
        [title]="'VESSEL.ORDER_TITLE' | translate"
        titleId="vessel-order-title"
      >
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="
            'LIST_HEAD_BACK_TO' | translate: { name: 'VESSEL.NAV' | translate }
          "
          [defaultHref]="back"
        />
      </app-header>
    </ion-header>
    <ion-content>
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
              <div class="row">
                <span class="text">
                  <span class="name">{{ row.name }}</span>
                  @if (row.line) {
                    <span class="line">{{ row.line }}</span>
                  }
                </span>
                <div class="ways">
                  <app-reorder-buttons
                    [index]="index"
                    [count]="rows().length"
                    [name]="row.said"
                    (moved)="move($event)"
                  />
                  <ion-reorder aria-hidden="true">
                    <ion-icon name="reorder-three-outline" />
                  </ion-reorder>
                </div>
              </div>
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
      name: this.words.title(vessel),
      said: this.words.titleSaid(vessel),
      line: this.line(vessel),
    })),
  );

  public constructor() {
    addIcons({ reorderThreeOutline });
  }

  /** "238 g · 312 brews", each part only when known; a line ends after the dot, not in a part. */
  private line(vessel: DeepReadonly<IVessel>): string {
    const grams = vesselGrams(vessel);
    const brews = this.usage.byVessel().get(vessel.config.uuid)?.brews ?? 0;
    return [
      grams > 0 ? this.words.grams(grams) : '',
      brews > 0 ? this.words.brews(brews).replaceAll(' ', '\u00a0') : '',
    ]
      .filter((part) => part !== '')
      .join('\u00a0· ');
  }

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
