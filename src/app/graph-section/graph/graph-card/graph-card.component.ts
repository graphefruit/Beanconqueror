import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
} from '@angular/core';

import { addIcons } from 'ionicons';
import { analyticsOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { FlowProfileReader } from '../../../../components/brews/graph/flow-profile-reader.service';
import { GraphButtonComponent } from '../../../../components/brews/graph/graph-button/graph-button.component';
import {
  CardAction,
  CardActionsComponent,
} from '../../../../components/ui/card-actions/card-actions.component';
import { ListRowComponent } from '../../../../components/ui/list-row/list-row.component';
import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import { BrewUsageStore } from '../../../../stores/brews/brew-usage.store';
import { countKey } from '../../../../stores/core/count-key';
import { numberText } from '../../../../stores/core/number-text';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { graphCardBar } from '../../../../stores/graphs/graph-action-rules';

/**
 * The row of a reference curve: the drawing of a curve, its name and below
 * it the brews brewed against it. Opened, the curve follows as the button
 * into the large graph, then its notes and the brews, then Edit (Restore
 * when archived) · "…" as the last line; a long press opens the sheet of
 * "…" as well. Its file is read only once the card is opened. The page
 * carries out the actions.
 */
@Component({
  selector: 'app-graph-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.data-graph]': 'graph().config.uuid' },
  imports: [
    ListRowComponent,
    CardActionsComponent,
    ThumbComponent,
    GraphButtonComponent,
    TranslatePipe,
  ],
  styles: `
    :host {
      display: block;
    }
    app-graph-button {
      margin-block-end: var(--bq-space-3);
    }
    /* A note of a curve is a sentence, no figure: each label stands over its
       value, in the weight of the text, instead of beside it. */
    .bq-facts {
      gap: calc(1.5 * var(--bq-space-1));
    }
    .bq-facts > div {
      display: block;
    }
    .bq-facts dd {
      margin-inline-start: 0;
      font-weight: inherit;
      text-align: start;
    }
  `,
  template: `
    <app-list-row
      leadFill
      [title]="graph().name"
      [subtitle]="subtitle()"
      [said]="said()"
      [expanded]="expanded()"
      [panelId]="panelId()"
      (toggled)="toggled.emit()"
      (held)="more.emit()"
    >
      <app-thumb bqLead size="edge" icon="analytics-outline" />
      <!-- Projected content is built even where it is not shown: only on an
           open card. -->
      @if (expanded()) {
        <div bqExtra>
          <app-graph-button
            [flow]="flow.value()"
            [label]="enlargeLabel()"
            (pressed)="enlarge.emit()"
          />
          <dl class="bq-facts">
            @if (graph().note) {
              <div>
                <dt>{{ 'NOTES' | translate }}</dt>
                <dd>{{ graph().note }}</dd>
              </div>
            }
            <div>
              <dt>{{ 'GRAPH_USED_IN' | translate }}</dt>
              <dd>{{ usedIn() }}</dd>
            </div>
          </dl>
        </div>
      }
      @if (expanded()) {
        <app-card-actions
          [actions]="bar()"
          [name]="graph().name"
          [menuOpen]="menuOpen()"
          (action)="action.emit($event)"
          (more)="more.emit()"
        />
      }
    </app-list-row>
  `,
})
export class GraphCardComponent {
  private readonly usageStore = inject(BrewUsageStore);
  private readonly reader = inject(FlowProfileReader);
  private readonly language = appLanguage();
  private readonly t = appText();

  public readonly graph = input.required<DeepReadonly<IGraph>>();
  public readonly expanded = input(false);
  public readonly menuOpen = input(false);
  public readonly toggled = output<void>();
  /** A place of the bar: GRAPH_ACTION.EDIT or UNARCHIVE. */
  public readonly action = output<string>();
  /** "…" of an opened card, or a long press on the card. */
  public readonly more = output<void>();
  /** The curve of the opened card was pressed: the large graph. */
  public readonly enlarge = output<void>();

  public constructor() {
    addIcons({ analyticsOutline });
  }

  /** Read once the card opens; a new revision of the file is read anew. */
  protected readonly flow = resource({
    params: () =>
      this.expanded()
        ? { path: this.graph().flow_profile, rev: this.graph().config.rev }
        : undefined,
    loader: ({ params }) => this.reader.read(params.path),
  });

  protected readonly bar = computed((): CardAction[] =>
    graphCardBar(this.graph()).map((entry) => ({
      id: entry.role,
      label: entry.translationKey,
    })),
  );

  private readonly brews = computed(
    () => this.usageStore.byGraph().get(this.graph().config.uuid)?.brews ?? 0,
  );

  /** "12 brews" or "no brew", after "Reference in". */
  protected readonly usedIn = computed(() => {
    const brews = this.brews();
    if (brews === 0) {
      return this.t('GRAPH_USED_IN_NONE');
    }
    const text = countKey('PREPARATION_LIST_BREWS', brews, this.language());
    return this.t(text.key, {
      count: numberText(brews, this.language(), { max: 0 }),
    });
  });

  /** "Reference in 12 brews"; nothing while no brew uses it. */
  private readonly usedLine = computed(() =>
    this.brews() > 0
      ? this.t('GRAPH_USED_IN_LINE', { brews: this.usedIn() })
      : '',
  );

  protected readonly subtitle = computed(() => {
    const line = this.usedLine();
    return line ? [line] : [];
  });

  protected readonly panelId = computed(
    () => `graph-${this.graph().config.uuid}-actions`,
  );

  protected readonly enlargeLabel = computed(() =>
    this.t('GRAPH_ENLARGE', { name: this.graph().name }),
  );

  /** What a screen reader says after the name. */
  protected readonly said = computed(() =>
    [
      this.usedLine(),
      this.graph().finished ? this.t('MILL_CARD_SAY_ARCHIVED') : '',
    ]
      .filter((part) => part !== '')
      .map((part) => `, ${part}`)
      .join(''),
  );
}
