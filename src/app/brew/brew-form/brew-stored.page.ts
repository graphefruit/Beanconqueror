import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  type OnInit,
} from '@angular/core';

import BREW_TRACKING from '../../../data/tracking/brewTracking';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { BrewDuties } from './brew-duties';
import { BrewEntryState } from './brew-entry-state';
import { EDITED_BREW } from './brew-form-mode';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormComponent } from './brew-form.component';
import { provideBrewForm } from './provide-brew-form';

/** A stored brew that is edited; id and input as with BrewNewPage. */
@Component({
  selector: 'app-brew-stored',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFormComponent],
  providers: [provideBrewForm(EDITED_BREW)],
  template: `<app-brew-form />`,
  styleUrl: './brew-page.scss',
  host: { class: 'bq-page' },
})
export class BrewStoredPage implements OnInit {
  public static readonly COMPONENT_ID = 'brew-edit';

  public readonly brew = input.required<IBrew>();

  private readonly state = inject(BrewEntryState);
  private readonly duties = inject(BrewDuties);
  private readonly analytics = inject(UIAnalytics);

  public constructor() {
    // It is there before the brew, as what was measured of that lies in it.
    inject(BREW_SESSION);
    inject(ThemeService).darkenStatusBar(inject(DestroyRef));
  }

  public ngOnInit(): void {
    this.state.open({ by: 'edit', brew: this.brew() });
    this.duties.begin();
    this.analytics.trackEvent(BREW_TRACKING.TITLE, BREW_TRACKING.ACTIONS.EDIT);
  }
}
