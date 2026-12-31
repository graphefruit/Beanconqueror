import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  type OnInit,
} from '@angular/core';

import type { BrewFlow } from '../../../classes/brew/brewFlow';
import BREW_TRACKING from '../../../data/tracking/brewTracking';
import type { IBean } from '../../../interfaces/bean/iBean';
import type { IBrew } from '../../../interfaces/brew/iBrew';
import type { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { ThemeService } from '../../../services/theme/theme.service';
import { UIAnalytics } from '../../../services/uiAnalytics';
import type { BrewWay } from '../../../stores/brews/brew-entry-open-rules';
import { BrewDuties } from './brew-duties';
import { BrewEntryState } from './brew-entry-state';
import { NEW_BREW } from './brew-form-mode';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormComponent } from './brew-form.component';
import { KeptDraft } from './kept-draft';
import { provideBrewForm } from './provide-brew-form';

/**
 * A new brew. Its id and the names of its inputs are those the app opens the form of a
 * new brew with, however that is built (UIBrewHelper).
 */
@Component({
  selector: 'app-brew-new',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewFormComponent],
  providers: [provideBrewForm(NEW_BREW)],
  template: `<app-brew-form />`,
  styleUrl: './brew-page.scss',
  host: { class: 'bq-page' },
})
export class BrewNewPage implements OnInit {
  public static readonly COMPONENT_ID = 'brew-add';

  /** The brew to repeat. */
  public readonly brew_template = input<IBrew>();
  /** The curve that a link brings, to compare the brew with. */
  public readonly brew_flow_preset = input<BrewFlow>();
  /** The bean that the brew was begun at. */
  public readonly bean_preset = input<IBean>();
  /** The method that the brew was begun at. */
  public readonly loadSpecificLastPreparation = input<IPreparation>();

  private readonly brew = inject(BrewEntryState);
  private readonly duties = inject(BrewDuties);
  private readonly draft = inject(KeptDraft);
  private readonly analytics = inject(UIAnalytics);

  public constructor() {
    // It is there before the brew, which asks it where it stands.
    inject(BREW_SESSION);
    inject(ThemeService).darkenStatusBar(inject(DestroyRef));
  }

  public ngOnInit(): void {
    this.brew.open(this.way());
    this.duties.begin();
    this.analytics.trackEvent(BREW_TRACKING.TITLE, BREW_TRACKING.ACTIONS.ADD);
  }

  private way(): BrewWay {
    const brew = this.brew_template();
    const method = this.loadSpecificLastPreparation()?.config.uuid;
    const bean = this.bean_preset()?.config.uuid;
    const curve = this.brew_flow_preset();
    if (brew) {
      return { by: 'repeat', brew };
    }
    if (method) {
      return { by: 'method', method, ...(bean && { bean }) };
    }
    if (bean) {
      return { by: 'bean', bean };
    }
    if (curve) {
      return { by: 'new', curve };
    }
    const kept = this.draft.get();
    return kept ? { by: 'kept', kept } : { by: 'new' };
  }
}
