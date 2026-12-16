import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import { IonItem, IonList, IonToggle } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import {
  choiceLabel,
  ChoiceOption,
} from '../../../components/ui/choice-sheet/choice-sheet.component';
import { STATISTIC_BEAN_DATE_FIELD_ENUM } from '../../../enums/settings/statisticBeanDateField';
import { openChoice } from '../group/open-choice';
import { SectionTitleComponent } from '../group/section-title.component';
import { SettingsEditor } from '../settings-editor';

/** The dates a bean can be counted by in the statistics. */
export const BEAN_DATE_FIELDS: readonly ChoiceOption<STATISTIC_BEAN_DATE_FIELD_ENUM>[] =
  [
    {
      value: STATISTIC_BEAN_DATE_FIELD_ENUM.ADDED,
      label: 'PAGE_SETTINGS_STATISTIC_BEAN_DATE_FIELD_ADDED',
    },
    {
      value: STATISTIC_BEAN_DATE_FIELD_ENUM.ROAST,
      label: 'BEAN_DATA_ROASTING_DATE',
    },
    { value: STATISTIC_BEAN_DATE_FIELD_ENUM.BUY, label: 'BEAN_DATA_BUY_DATE' },
    {
      value: STATISTIC_BEAN_DATE_FIELD_ENUM.OPEN,
      label: 'BEAN_DATA_OPEN_DATE',
    },
  ];

@Component({
  selector: 'app-settings-statistics',
  templateUrl: './settings-statistics.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    ChoiceRowComponent,
    SectionTitleComponent,
    IonItem,
    IonList,
    IonToggle,
  ],
})
export class SettingsStatisticsComponent {
  private readonly translate = inject(TranslateService);
  private readonly openChoice = openChoice();

  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
  protected readonly beanDateFieldLabel = computed(() =>
    choiceLabel(BEAN_DATE_FIELDS, this.settings().statistics.bean_date_field),
  );

  protected async chooseBeanDateField(): Promise<void> {
    const current = this.settings().statistics.bean_date_field;
    const field = await this.openChoice(
      this.translate.instant('PAGE_SETTINGS_STATISTIC_BEAN_DATE_FIELD'),
      BEAN_DATE_FIELDS,
      current,
    );
    if (field !== undefined && field !== current) {
      await this.editor.change({ statistics: { bean_date_field: field } });
    }
  }
}
