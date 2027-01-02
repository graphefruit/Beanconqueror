import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
} from '@angular/core';

import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import {
  CARD_GROUP_CHOICE_NAMES,
  CardGroup,
} from '../../../interfaces/parameter/iCardLevel';
import { beanFieldEffects } from '../../../stores/beans/bean-field-effects';
import type { BeanFieldKey } from '../../../stores/beans/bean-field-rows-rules';
import {
  beanFieldHint,
  BeanFieldRow,
} from '../../../stores/beans/bean-field-section-rules';
import { largeTextOfApp } from '../../ui/cell-grid/large-text';
import { SheetEdgeComponent } from '../../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../ui/sheet/open-sheet';
import { SwitchRowComponent } from '../../ui/switch-row/switch-row.component';

/** The sheet of a field closes to go on with its value on the card. */
export const ON_CARD_ROLE = 'on-card';

/** What the sheet of a field reads and changes through the list. */
export interface BeanFieldSheetHost {
  field(key: BeanFieldKey): BeanFieldRow;
  /** From which view on the card shows it; undefined where it has no value there. */
  level(key: BeanFieldKey): CardGroup | undefined;
  switchInForm(key: BeanFieldKey, on: boolean): Promise<void>;
}

/**
 * The sheet of a field of a bean: whether it is in the form, from which view on the card shows
 * it, which leads to the sheet of that value, and what else the app does with it once it is in
 * the form. It changes the field through the list right away and stays open.
 */
@Component({
  selector: 'app-bean-field-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    IonContent,
    IonIcon,
    SheetEdgeComponent,
    SheetHeadComponent,
    SwitchRowComponent,
  ],
  host: { class: 'bq-page', '[class.bq-large]': 'large()' },
  templateUrl: './bean-field-sheet.component.html',
  styleUrl: './bean-field-sheet.component.scss',
})
export class BeanFieldSheetComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  public readonly list = input.required<BeanFieldSheetHost>();
  public readonly key = input.required<BeanFieldKey>();

  protected readonly large = largeTextOfApp();
  protected readonly levelNames = CARD_GROUP_CHOICE_NAMES;
  protected readonly field = computed(() => this.list().field(this.key()));
  protected readonly level = computed(() => this.list().level(this.key()));
  protected readonly hint = computed(() => beanFieldHint(this.key()));
  protected readonly effects = computed(() => beanFieldEffects(this.key()));

  public constructor() {
    addIcons({ checkmarkOutline, chevronForwardOutline });
  }

  protected close(): Promise<void> {
    return closeSheet(this.host);
  }

  protected openCard(): Promise<void> {
    return closeSheet(this.host, undefined, ON_CARD_ROLE);
  }
}
