import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { BarTitleComponent } from '../../components/ui/bar-title/bar-title.component';
import { ListHeadComponent } from '../../components/ui/list-head/list-head.component';
import { isSettingsGroup } from '../../stores/profile-hub-rules';
import {
  GROUP_LABEL_KEYS,
  SettingsGroup,
} from '../../stores/settings/settings-registry';
import { focusOnEnter } from './group/focus-on-enter';
import { saveInputOnPause } from './group/save-input-on-pause';
import { scrollLock } from './group/scroll-lock';
import { SettingsGroupComponent } from './group/settings-group.component';

/**
 * One group of the settings, opened from the profile hub
 * (`/home/profile/settings/:group`). With `?focus=<setting id>` the control
 * of that setting takes focus once the page is in, so the screen reader
 * starts there instead of at the title.
 */
@Component({
  selector: 'app-settings-group-page',
  templateUrl: './settings-group.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    SettingsGroupComponent,
  ],
})
export class SettingsGroupPage {
  private readonly route = inject(ActivatedRoute);

  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly focusTarget = focusOnEnter();

  /** The route guard lets only groups through (home.routes.ts). */
  public readonly group = computed<SettingsGroup>(() => {
    const group = this.params().get('group');
    return isSettingsGroup(group) ? group : 'bruehen';
  });
  public readonly title = computed(() => GROUP_LABEL_KEYS[this.group()]);
  /** The devices start with their large title, as the pages below them. */
  protected readonly largeTitle = computed(() => this.group() === 'geraete');

  protected readonly scroll = scrollLock();

  public constructor() {
    saveInputOnPause();
  }

  public async ionViewDidEnter(): Promise<void> {
    await this.focusTarget();
  }
}

export default SettingsGroupPage;
