import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';
import { map } from 'rxjs';

import { HeaderComponent } from '../../components/header/header.component';
import { isSettingsGroup } from '../../stores/profile-hub-rules';
import {
  GROUP_LABEL_KEYS,
  SettingsGroup,
} from '../../stores/settings/settings-registry';
import { focusSetting } from './group/focus-setting';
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
  imports: [
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    SettingsGroupComponent,
  ],
})
export class SettingsGroupPage {
  private readonly route = inject(ActivatedRoute);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly focus = toSignal(
    this.route.queryParamMap.pipe(map((query) => query.get('focus'))),
    { initialValue: this.route.snapshot.queryParamMap.get('focus') },
  );
  /** The setting focused last; going back to the page keeps focus where it was. */
  private focused: string | null = null;

  /** The route guard lets only groups through (home.routes.ts). */
  public readonly group = computed<SettingsGroup>(() => {
    const group = this.params().get('group');
    return isSettingsGroup(group) ? group : 'bruehen';
  });
  public readonly title = computed(() => GROUP_LABEL_KEYS[this.group()]);

  /** Sliders take no touch while the page scrolls and shortly after. */
  public readonly isScrolling = signal(false);

  private scrollEndTimer: ReturnType<typeof setTimeout> | undefined;

  public constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.scrollEndTimer));
  }

  /** After the transition: focus set earlier would be lost with it. */
  public async ionViewDidEnter(): Promise<void> {
    const id = this.focus();
    if (id === null || id === this.focused) {
      return;
    }
    this.focused = id;
    await focusSetting(this.host.nativeElement, id);
  }

  public handleScrollStart(): void {
    clearTimeout(this.scrollEndTimer);
    this.isScrolling.set(true);
  }

  public handleScrollEnd(): void {
    clearTimeout(this.scrollEndTimer);
    this.scrollEndTimer = setTimeout(() => {
      this.isScrolling.set(false);
    }, 1000);
  }
}

export default SettingsGroupPage;
