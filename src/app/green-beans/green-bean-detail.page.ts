import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import {
  IonContent,
  IonFooter,
  IonHeader,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { RoastHistoryPage } from '../../components/roast-history/roast-history.page';
import { DetailBarComponent } from '../../components/ui/detail/detail-bar.component';
import { SaveLineComponent } from '../../components/ui/save-line/save-line.component';
import GREEN_BEAN_TRACKING from '../../data/tracking/greenBeanTracking';
import { GREEN_BEAN_ACTION } from '../../enums/green-beans/greenBeanAction';
import { IGreenBean } from '../../interfaces/green-bean/iGreenBean';
import { DeepReadonly } from '../../stores/core/read-only';
import { greenBeanMain } from '../../stores/green-beans/green-bean-action-rules';
import { GreenBeanStore } from '../../stores/green-beans/green-bean.store';
import { EquipmentDetailPage } from '../equipment/equipment-detail-page';
import { GreenBeanDetailComponent } from './green-bean-detail.component';
import { GreenBeanMenu } from './green-bean-menu';

type GreenBeanEntry = DeepReadonly<IGreenBean>;

/** The list of green beans, in the stack of the profile tab. */
export const GREEN_BEANS_ROUTE = '/home/profile/green-beans';

/**
 * The details of a green bean as a page in the stack of the profile tab:
 * the bar "‹ Back · Green coffee · Edit · …", the details, and Roast as the
 * main button (an archived one: Unarchive). Once the green bean is gone or
 * deleted, the page goes back to the list.
 */
@Component({
  selector: 'app-green-bean-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    DetailBarComponent,
    GreenBeanDetailComponent,
    SaveLineComponent,
    IonHeader,
    IonContent,
    IonFooter,
  ],
  styles: `
    ion-content {
      --background: var(--bq-surface-page);
    }

    ion-footer {
      background: var(--bq-surface-page);
      box-shadow: 0 -1px 0 var(--bq-border-subtle);
    }
  `,
  template: `
    <ion-header>
      <app-detail-bar
        [title]="'PROFILE_HUB.GREEN_BEANS' | translate"
        [name]="greenBean()?.name ?? ''"
        [menuOpen]="menuOpen()"
        editLabel="BEAN_PAGE_EDIT_GREEN"
        (back)="leave()"
        (edit)="edit()"
        (more)="more()"
      />
    </ion-header>
    <ion-content>
      @if (greenBean(); as shown) {
        <app-green-bean-detail [greenBean]="shown" (allRoasts)="allRoasts()" />
      }
    </ion-content>
    @if (main(); as action) {
      <ion-footer class="ion-no-border">
        <app-save-line
          detail
          [label]="action.translationKey"
          (save)="runMain()"
        />
      </ion-footer>
    }
  `,
})
export class GreenBeanDetailPage extends EquipmentDetailPage<GreenBeanEntry> {
  private readonly menu = inject(GreenBeanMenu);
  private readonly store = inject(GreenBeanStore);
  private readonly modalController = inject(ModalController);

  /** Hidden while Undo of its deletion is offered, so the page goes back. */
  protected readonly entries = computed(() => {
    const hidden = this.menu.hidden();
    return this.store
      .entries()
      .filter((entry) => !hidden.has(entry.config.uuid));
  });
  protected readonly listRoute = GREEN_BEANS_ROUTE;
  protected override readonly tracking = GREEN_BEAN_TRACKING;
  protected readonly greenBean = this.entry;
  protected readonly main = computed(() => {
    const greenBean = this.greenBean();
    return greenBean ? greenBeanMain(greenBean) : undefined;
  });

  protected async edit(): Promise<void> {
    const greenBean = this.greenBean();
    if (greenBean) {
      await this.menu.run(greenBean, GREEN_BEAN_ACTION.EDIT);
    }
  }

  protected pick(
    greenBean: GreenBeanEntry,
  ): Promise<GREEN_BEAN_ACTION | undefined> {
    return this.menu.pick(greenBean, true);
  }

  protected run(
    greenBean: GreenBeanEntry,
    role: string | undefined,
    gone: () => void,
  ): Promise<void> {
    const action = role as GREEN_BEAN_ACTION | undefined;
    // Taking back keeps the green bean in its list: the page stays.
    return this.menu.run(greenBean, action, {
      gone: action === GREEN_BEAN_ACTION.DELETE ? gone : undefined,
    });
  }

  protected async runMain(): Promise<void> {
    const greenBean = this.greenBean();
    const main = this.main();
    if (greenBean && main) {
      await this.menu.run(greenBean, main.role);
    }
  }

  /** "All roasts" over the details; the focus goes back to its row. */
  protected async allRoasts(): Promise<void> {
    const greenBean = this.greenBean();
    if (greenBean) {
      const opener = document.activeElement as HTMLElement | null;
      await RoastHistoryPage.open(this.modalController, {
        at: 'green',
        uuid: greenBean.config.uuid,
      });
      opener?.focus();
    }
  }
}

export default GreenBeanDetailPage;
