import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';

import {
  radioKeyTarget,
  radioTabStop,
} from '../../../components/ui/radio-keys/radio-keys';
import {
  VirtualListComponent,
  VirtualRowDirective,
} from '../../../components/virtual-list/virtual-list.component';
import type { IBean } from '../../../interfaces/bean/iBean';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import type { ChoiceWords } from '../../../stores/beans/bean-choice-rules';
import type { BeanUsage } from '../../../stores/beans/bean-usage.store';
import type { DeepReadonly } from '../../../stores/core/read-only';
import { BeanChoiceRowComponent } from './bean-choice-row.component';

type BeanEntry = DeepReadonly<IBean>;

/**
 * Beans of one group to choose from, however many there are. A tap, Space or Enter takes one; the
 * arrow keys only move the focus, so that nothing is chosen while somebody reads the rows.
 */
@Component({
  selector: 'app-bean-choice-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BeanChoiceRowComponent, VirtualListComponent, VirtualRowDirective],
  styles: `
    :host {
      display: block;
    }
  `,
  host: {
    '[attr.role]': "isMultiple() || adds() ? 'group' : 'radiogroup'",
    '[attr.aria-label]': 'label()',
  },
  template: `
    <app-virtual-list
      [items]="beans()"
      [itemKey]="uuidOf"
      [estimateSize]="65"
      [clearOfAddButton]="false"
    >
      <ng-template [appVirtualRow]="beans()" let-bean>
        @let uuid = uuidOf(bean);
        <app-bean-choice-row
          [class.first]="bean === beans()[0]"
          [bean]="bean"
          [usage]="usage().get(uuid)"
          [words]="words()"
          [isApart]="namesArchived() && !!bean.finished"
          [isPicked]="picked().includes(uuid)"
          [isMultiple]="isMultiple()"
          [adds]="adds()"
          [last]="picked().includes(uuid) ? last() : ''"
          [attr.tabindex]="
            isMultiple() || adds() || uuid === tabStop() ? 0 : -1
          "
          (focus)="focused.set(uuid)"
          (click)="taken.emit(uuid)"
          (keydown)="key($event, uuid)"
        />
      </ng-template>
    </app-virtual-list>
  `,
})
export class BeanChoiceListComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  public readonly beans = input.required<readonly BeanEntry[]>();
  /** What the group is called. */
  public readonly label = input.required<string>();
  public readonly picked = input.required<readonly string[]>();
  public readonly isMultiple = input(false);
  /** Each tap takes one more, in the place of a choice between them. */
  public readonly adds = input(false);
  /** The last grind size of the one that is picked. */
  public readonly last = input('');
  public readonly usage = input.required<ReadonlyMap<string, BeanUsage>>();
  public readonly words = input.required<ChoiceWords>();
  /** One from the archive says so, as it is not in the group of these. */
  public readonly namesArchived = input(false, { transform: booleanAttribute });
  /** The uuid of the bean that was tapped, the chosen one as well. */
  public readonly taken = output<string>();

  private readonly list =
    viewChild.required<VirtualListComponent<BeanEntry>>(VirtualListComponent);
  private readonly rows = viewChildren(BeanChoiceRowComponent);

  protected readonly focused = signal<string | undefined>(undefined);
  /** Only the rows in sight are there, and Tab has to reach one of them. */
  protected readonly tabStop = computed(() => {
    const shown = this.rows().map((row) => this.uuidOf(row.bean()));
    return (
      [this.focused(), ...this.picked()].find(
        (uuid) => uuid && shown.includes(uuid),
      ) ?? radioTabStop(shown, undefined)
    );
  });

  protected readonly uuidOf = (bean: BeanEntry): string => bean.config.uuid;

  /** Brings the row of a bean into sight, if it is one of these. */
  public show(uuid: string): void {
    this.list().scrollToKey(uuid);
  }

  /** Back to the beginning of the sheet, as after a search. */
  public showFirst(): void {
    this.list().scrollToTop();
  }

  protected key(event: KeyboardEvent, uuid: string): void {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.taken.emit(uuid);
      return;
    }
    const beans = this.beans();
    const next = radioKeyTarget(
      event,
      beans.findIndex((bean) => this.uuidOf(bean) === uuid),
      beans.length,
      // Down the page, left and right keep their meaning in RTL.
      { homeEnd: true, rtl: false },
    );
    if (next === undefined) {
      return;
    }
    event.preventDefault();
    this.focus(this.uuidOf(beans[next]));
  }

  private focus(uuid: string): void {
    this.show(uuid);
    focusAfterRender(this.injector, () =>
      this.host.nativeElement.querySelector<HTMLElement>(
        `[data-bean="${CSS.escape(uuid)}"]`,
      ),
    );
  }
}
