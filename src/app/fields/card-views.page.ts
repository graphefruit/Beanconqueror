import { ChangeDetectionStrategy, Component } from '@angular/core';

import { FIELDS_LIST_IMPORTS, FieldsListPage } from './fields-list-page';

/**
 * Views of the brew card: the template, with whom it applies to, and every current method
 * with how full its card is and whether it has a brew yet. A row opens the tab "Card".
 */
@Component({
  selector: 'app-card-views-page',
  templateUrl: './fields-list.page.html',
  styleUrls: [
    '../equipment/equipment-list.page.scss',
    './fields-list.page.scss',
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'bq-page',
    '[class.bq-split-page]': "layout() !== 'list'",
  },
  imports: [FIELDS_LIST_IMPORTS],
})
export class CardViewsPage extends FieldsListPage {
  protected readonly mode = 'views';
  protected readonly title = 'CARD_VIEWS_TITLE';
  protected readonly home = '/home/brews';
  protected readonly chooseText = 'FIELDS_CHOOSE_PANE_VIEWS';
}

export default CardViewsPage;
