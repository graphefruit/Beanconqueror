import { ChangeDetectionStrategy, Component } from '@angular/core';

import { focusOnEnter } from '../settings/group/focus-on-enter';
import { FIELDS_LIST_IMPORTS, FieldsListPage } from './fields-list-page';

/**
 * Profile › Fields: the fields of the template, which every method without its own follows,
 * of every method, and of a bean in its form and on its card. A way from the beans opens it
 * at their fields.
 */
@Component({
  selector: 'app-fields-page',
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
export class FieldsPage extends FieldsListPage {
  protected readonly mode = 'fields';
  protected readonly title = 'FIELDS_TITLE';
  protected readonly home = '/home/profile';
  protected readonly chooseText = 'FIELDS_CHOOSE_PANE';
  private readonly focusTarget = focusOnEnter();

  public ionViewDidEnter(): Promise<void> {
    return this.focusTarget();
  }
}

export default FieldsPage;
