import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { HeaderDismissButtonComponent } from '../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../components/header/header.component';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import { CardLevelChoice } from '../../../stores/core/card-level-choice';
import { BeanCardComponent } from '../bean-card/bean-card.component';

/**
 * The beans an import has brought, on the cards of the bean list in the view chosen there,
 * only to look at: a card opens, but nothing is changed from here.
 */
@Component({
  selector: 'app-bean-popover-list',
  templateUrl: './bean-popover-list.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    VirtualListComponent,
    VirtualRowDirective,
    BeanCardComponent,
    TranslatePipe,
    IonHeader,
    IonContent,
    HeaderComponent,
    HeaderDismissButtonComponent,
  ],
})
export class BeanPopoverListComponent {
  private readonly modalController = inject(ModalController);

  public static readonly COMPONENT_ID = 'bean-popover-list';

  public readonly beansList = input<readonly Bean[]>([]);
  protected readonly level = new CardLevelChoice('BEANS').level;
  /** The uuid of the open card, one at a time. */
  protected readonly open = signal('');

  public readonly beanKey = (bean: Bean): string => bean.config.uuid;

  protected toggle(bean: Bean): void {
    const { uuid } = bean.config;
    this.open.update((open) => (open === uuid ? '' : uuid));
  }

  public dismiss(): void {
    void this.modalController.dismiss(
      { dismissed: true },
      undefined,
      BeanPopoverListComponent.COMPONENT_ID,
    );
  }
}
