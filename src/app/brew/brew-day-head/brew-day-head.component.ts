import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';

import moment from 'moment';

import { appLanguage, appText } from '../../../services/i18n/app-language';
import { countKey } from '../../../stores/core/count-key';
import { monthText } from '../../../stores/core/value-text';
import { lastUsedText } from '../../../stores/mills/mill-card-rules';
import { SettingsStore } from '../../../stores/settings/settings.store';

/**
 * A head of the brew list sorted by date, as a row of its own: the month
 * ("November 2026", a heading of level 2, the first one only read out) or
 * the day (the date in the format of the settings, after "Today" or
 * "Yesterday" for those, a heading of level 3) with the number of its brews
 * at the end.
 */
@Component({
  selector: 'app-brew-day-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      padding-inline: calc(var(--bq-gutter) + var(--bq-space-1));
    }

    h2,
    h3 {
      margin: 0;
      overflow-wrap: anywhere;
    }

    /* 17/700, 22 above it. */
    .month {
      padding-block: calc(var(--bq-space-6) - var(--bq-space-1) / 2) 0;
      font-size: var(--bq-type-value);
      font-weight: 700;
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-primary);
    }

    /* 15/700 and the count 14/400 at the end, 14 above, 8 below. */
    .day {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0 var(--bq-space-3);
      padding-block: calc(var(--bq-space-3) + var(--bq-space-1) / 2)
        var(--bq-space-2);
    }

    h3 {
      font-size: 0.9375rem;
      font-weight: 700;
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }

    .count {
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-placeholder);
      font-variant-numeric: tabular-nums;
    }
  `,
  template: `
    @if (kind() === 'month') {
      <h2 class="month" [class.visually-hidden]="first()">
        {{ label() }}
      </h2>
    } @else {
      <div class="day">
        <!-- prettier-ignore -->
        <h3>@if (named(); as name) {{{ name }}<span aria-hidden="true">&#160;·</span><span class="visually-hidden">,</span>{{ ' ' }}}{{ label() }}</h3>
        <span class="count">{{ countText() }}</span>
      </div>
    }
  `,
})
export class BrewDayHeadComponent {
  private readonly settings = inject(SettingsStore).settings;
  private readonly dateFormat = computed(() => this.settings().date_format);
  private readonly t = appText();
  private readonly language = appLanguage();

  public readonly kind = input.required<'month' | 'day'>();
  /** A brew of the day or month, in seconds. */
  public readonly at = input.required<number>();
  /** The brews of the day. */
  public readonly count = input(0);
  /** Only read out: the month the list starts with. */
  public readonly first = input(false);
  /** The current day, in milliseconds: what is "Today". */
  public readonly today = input.required<number>();

  /** The month, or the day in the date format of the settings. */
  protected readonly label = computed(() => {
    // Moment follows the language of the app: a new name with it.
    this.language();
    const at = this.at();
    return this.kind() === 'month'
      ? monthText(at)
      : moment.unix(at).format(this.dateFormat());
  });

  /** "Today" or "Yesterday" before the date of those days. */
  protected readonly named = computed(() => {
    if (this.kind() === 'month') {
      return '';
    }
    const name = lastUsedText(
      this.at(),
      this.dateFormat(),
      this.t,
      moment(this.today()),
    );
    return name === this.label() ? '' : (name ?? '');
  });

  protected readonly countText = computed(() => {
    const text = countKey('BREW_LIST_COUNT', this.count(), this.language());
    return this.t(text.key, text.params);
  });
}
