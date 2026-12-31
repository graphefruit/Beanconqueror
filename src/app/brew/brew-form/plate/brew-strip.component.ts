import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { ThumbComponent } from '../../../../components/ui/thumb/thumb.component';
import { appText } from '../../../../services/i18n/app-language';
import { NO_VALUE } from '../../../../stores/core/number-text';
import type { Told } from '../told';
import { ChosenNameComponent } from './chosen-name.component';
import type { ChosenView } from './chosen-view';
import {
  areLong,
  stripBeans,
  type StockPart,
  type StripBean,
} from './strip-rules';

type Chooser = 'bean' | 'method' | 'mill';

/** What stands beside the pictures, a key to its chooser. */
interface Choice {
  readonly opens: Chooser;
  /** The key of what it is, for a screen reader. */
  readonly kind: string;
  /** Its name, and what else tells it apart. */
  readonly names: readonly string[];
  /** Where these leave something out. */
  readonly said: string;
  readonly stock: readonly StockPart[];
  readonly isFresh: boolean;
}

let nextId = 0;

/**
 * What a brew is made with: beans, method and grinder as one strip of pictures, their names
 * beside it, below the bean what is left of its bag. Picture and name both open the chooser; a
 * screen reader and the keyboard have the names alone.
 */
@Component({
  selector: 'app-brew-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ChosenNameComponent, IonIcon, ThumbComponent, TranslatePipe],
  templateUrl: './brew-strip.component.html',
  styleUrl: './brew-strip.component.scss',
})
export class BrewStripComponent {
  private readonly text = appText();

  public readonly beans = input.required<readonly StripBean[]>();
  public readonly method = input.required<ChosenView>();
  /** Left out where the brew has no such field. */
  public readonly mill = input<ChosenView>();
  /** The grinder is named here, as its grind size is somewhere else. */
  public readonly namesMill = input(false, { transform: booleanAttribute });
  /** From the tap on "Start" until the shot is over. */
  public readonly locked = input(false, { transform: booleanAttribute });
  public readonly told = output<Told>();

  protected readonly noteId = `brew-strip-${nextId++}-note`;

  private readonly beanNames = computed(() =>
    stripBeans(this.beans(), this.text),
  );
  protected readonly choices = computed<Choice[]>(() => {
    const mill = this.mill();
    return [
      this.beanChoice(),
      this.choiceOf('method', 'BREW_DATA_PREPARATION_METHOD', this.method()),
      ...(mill && this.namesMill()
        ? [this.choiceOf('mill', 'BREW_DATA_MILL', mill)]
        : []),
    ];
  });
  protected readonly isLong = computed(() =>
    areLong(this.beanNames().names, this.method().name),
  );
  /** What a screen reader says besides of the names that are locked, or of the new ones. */
  protected readonly note = computed(() => {
    const isAnyFresh = this.choices().some(({ isFresh }) => isFresh);
    return this.locked()
      ? 'BREW_FIELD.LOCKED'
      : isAnyFresh
        ? 'BREW_PLATE.FRESH'
        : undefined;
  });

  public constructor() {
    addIcons({ warningOutline });
  }

  protected open(sheet: Chooser, bean = 0): void {
    if (!this.locked()) {
      this.told.emit({
        do: 'open',
        sheet,
        ...(sheet === 'bean' && { bean }),
      });
    }
  }

  private beanChoice(): Choice {
    const { names, said, stock } = this.beanNames();
    return {
      opens: 'bean',
      kind:
        this.beans().length > 1
          ? 'BREW_DETAIL_GROUP_BEANS'
          : 'BEAN_DETAIL_TITLE',
      names: [names],
      said: said === names ? '' : said,
      stock,
      isFresh: false,
    };
  }

  private choiceOf(
    opens: Chooser,
    kind: string,
    { name, detail, fresh = false }: ChosenView,
  ): Choice {
    return {
      opens,
      kind,
      names: [name || NO_VALUE, ...(detail ? [detail] : [])],
      said: '',
      stock: [],
      isFresh: fresh,
    };
  }
}
