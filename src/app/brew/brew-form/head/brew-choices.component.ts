import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { FieldCellComponent } from '../fields/field-cell.component';
import type { Told } from '../told';
import type { BrewChoices } from './bean-amounts';
import { BrewChoiceComponent } from './choice-row.component';
import type { ChoiceView } from './choice-view';

/**
 * What a brew is made with: each bean with its weights below it, the method and the grinder. A
 * single bean has its weights at the same place as the first of several, so nothing moves as one
 * more comes.
 */
@Component({
  selector: 'app-brew-choices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BrewChoiceComponent, FieldCellComponent, TranslatePipe],
  template: `
    @let all = choices();
    <div class="rows">
      <div class="beans">
        @for (bean of all.beans; track $index; let at = $index) {
          <div
            class="bean-row"
            role="group"
            [attr.aria-label]="bean.choice.sort + ', ' + bean.choice.name"
          >
            <app-brew-choice
              [choice]="bean.choice"
              [locked]="locked()"
              sortStays
              (tapped)="open(bean.choice, at)"
            />
            @if (bean.amounts.length > 0) {
              <div class="amounts">
                @for (amount of bean.amounts; track amount.key) {
                  <app-field-cell
                    [view]="amount"
                    [flat]="bean.amounts.length === 1"
                    (told)="weigh($event, at)"
                  />
                }
              </div>
            }
          </div>
        }
        @if (all.sums.together || all.sums.grinding) {
          <div class="sums" [class.of-one]="all.beans.length === 1">
            @if (all.sums.together; as sums) {
              <p class="together">
                <span class="first">{{
                  'BREW_HEAD.TOGETHER' | translate
                }}</span>
                @for (sum of sums; track sum.name) {
                  &ngsp;<span
                    >{{ sum.name }}
                    <b class="bq-figure">{{ sum.text }}</b></span
                  >
                }
              </p>
            }
            @if (all.sums.grinding; as grinding) {
              <p>{{ grinding }}</p>
            }
          </div>
        }
      </div>
      <app-brew-choice
        [choice]="all.method"
        [locked]="locked()"
        (tapped)="open(all.method)"
      />
      @if (all.mill; as mill) {
        <app-brew-choice
          [choice]="mill"
          [locked]="locked()"
          (tapped)="open(mill)"
        />
      }
    </div>
  `,
  styleUrl: './brew-choices.component.scss',
})
export class BrewChoicesComponent {
  public readonly choices = input.required<BrewChoices>();
  /** From the tap on "Start" until the shot is over. */
  public readonly locked = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  protected open({ kind }: ChoiceView, bean?: number): void {
    this.told.emit(
      this.locked()
        ? { do: 'locked' }
        : {
            do: 'open',
            sheet: kind,
            ...(bean !== undefined && { bean }),
          },
    );
  }

  /** A single bean has the weights of the whole brew. */
  protected weigh(told: Told, bean: number): void {
    const isOneOfSeveral = this.choices().beans.length > 1;
    const isOfBean = told.do === 'enter' || told.do === 'take';
    this.told.emit(isOneOfSeveral && isOfBean ? { ...told, bean } : told);
  }
}
