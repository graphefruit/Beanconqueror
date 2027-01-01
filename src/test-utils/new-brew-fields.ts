import type {
  AroundTheForm,
  BrewFormFields,
  Writing,
} from './brew-form-fields';
import { advance } from './fake-clock';
import { notBuilt } from './new-brew-form';
import { tap } from './tap';
import { typeText } from './type-into';

type Typed = HTMLInputElement | HTMLTextAreaElement;

/** A field as the form shows it. */
interface Box {
  readonly name: string;
  /** What stands in it, a dash for nothing. */
  readonly shown: string;
  /** Undefined where it is chosen, or only read. */
  readonly typed?: Typed;
  /** Opens what it is chosen from; undefined where it is typed. */
  readonly key?: HTMLButtonElement;
  readonly isLocked: boolean;
}

/** How a kind of box says all that. */
const KINDS: Readonly<Record<string, (box: HTMLElement) => Box>> = {
  'app-cell': (box) => {
    const typed = box.querySelector<Typed>('input, textarea') ?? undefined;
    return {
      name: nameIn(box, '.label > span'),
      shown: typed
        ? typed.value || typed.placeholder
        : textIn(box, '.figure .value'),
      typed,
      isLocked: !typed,
    };
  },
  '.bq-pick': (box) => ({
    name: nameIn(box, '.bq-pick-label'),
    shown: textIn(box, '.bq-pick-value'),
    key: box as HTMLButtonElement,
    isLocked: box.ariaDisabled === 'true',
  }),
  'app-brew-choice button': (box) => ({
    // Of several beans each has its number, which nobody asks for.
    name: nameIn(box, '.sort').replace(/^Bean 1 of .*/, 'Bean'),
    shown: textIn(box, '.name'),
    key: box as HTMLButtonElement,
    isLocked: box.ariaDisabled === 'true',
  }),
  'app-rating-card .rated': (box) => ({
    name: 'Rating',
    shown: String(ratingIn(box) || '–'),
    isLocked: false,
  }),
};

/** The names that the tests go by, where a unit stands behind the number and not in its name now. */
const CALLED: Readonly<Record<string, string>> = {
  'Dose (g)': 'Dose',
  'Bean weight (g)': 'Bean weight',
  'Grind Speed (rpm)': 'Grind speed',
  'Total dissolved solids %': 'TDS',
  'Extraction Yield %': 'Extraction yield',
};

/** The fields of a brew in the form that is built anew: each is typed where it stands. */
export class NewBrewFields implements BrewFormFields {
  /** Whoever builds one of them says here how it is worked. */
  public readonly offered = notBuilt;
  public readonly tick = notBuilt;
  public readonly pickDate = notBuilt;
  public readonly machine = notBuilt;
  /** A time that is typed counts as it is left, as any other number does. */
  public readonly giveUpTime = notBuilt;

  public constructor(private readonly around: AroundTheForm) {}

  public names(): Promise<string[]> {
    const asked = Object.entries(CALLED);
    return Promise.resolve(
      this.all().map(
        ({ name }) => asked.find(([, now]) => now === name)?.[0] ?? name,
      ),
    );
  }

  public shown(name: string): Promise<string> {
    return isUnit(name)
      ? this.inUnits(name, (units) =>
          symbolOf(units.find(({ ariaChecked }) => ariaChecked === 'true')),
        )
      : Promise.resolve(this.find(name).shown);
  }

  public empty(name: string): Promise<boolean> {
    const { typed, shown } = this.find(name);
    return Promise.resolve(typed ? typed.value === '' : shown === '–');
  }

  public locked(name: string): Promise<boolean> {
    return Promise.resolve(this.find(name).isLocked);
  }

  public async type(name: string, text: string): Promise<void> {
    typeText(this.typed(name), text);
    await advance();
  }

  public keyboard(name: string): Promise<string> {
    return Promise.resolve(this.typed(name).inputMode);
  }

  public writing(name: string): Promise<Writing> {
    const field = this.typed(name);
    return Promise.resolve({
      capitals: field.autocapitalize || 'sentences',
      corrected: field.getAttribute('autocorrect') !== 'off',
      spellchecked: field.spellcheck,
      grows: field.localName === 'textarea',
    });
  }

  public async choose(name: string, ...chosen: string[]): Promise<void> {
    if (isUnit(name)) {
      await this.inUnits(name, (units) =>
        units.find((unit) => symbolOf(unit) === chosen[0]).click(),
      );
      return;
    }
    const { key, isLocked } = this.find(name);
    if (!key || isLocked) {
      throw new Error(`Nothing can be chosen for "${name}"`);
    }
    key.click();
    await advance();
    this.around.chosen(chosen);
    // Another method connects its machine a moment later.
    await advance(200);
  }

  public setTime(name: string, time: string): Promise<void> {
    return this.type(name, time);
  }

  public deleteTime(name: string): Promise<void> {
    return this.type(name, '');
  }

  public async confirmTime(name: string): Promise<void> {
    const field = this.typed(name);
    field.dispatchEvent(new FocusEvent('focus'));
    field.dispatchEvent(new FocusEvent('blur'));
    await advance();
  }

  public async tapTimeTwice(name: string): Promise<void> {
    const field = this.typed(name);
    field.click();
    field.click();
    await advance();
  }

  /** With each tap on a star that is chosen there is less of it, and none in the end. */
  public async rate(rating: number | 'none'): Promise<void> {
    const box = this.ratingBox();
    const wanted = rating === 'none' ? 0 : rating;
    const field = box.querySelector<HTMLInputElement>('app-stepper input');
    if (field) {
      field.value = String(wanted);
      field.dispatchEvent(new Event('change'));
    } else {
      const star = () =>
        box.querySelectorAll<HTMLButtonElement>('[role="radio"]')[
          Math.max(1, Math.ceil(wanted)) - 1
        ];
      do {
        star().click();
        await advance();
      } while (ratingIn(box) !== wanted && ratingIn(box) > 0);
    }
    await advance();
    if ((await this.rating()) !== rating) {
      throw new Error(`The scale has no rating of ${rating}`);
    }
  }

  public rating(): Promise<number | 'none'> {
    const box = this.ratingBox();
    return Promise.resolve(
      box.querySelector('.left-out') ? 'none' : ratingIn(box),
    );
  }

  public saidRating(): Promise<string> {
    const box = this.ratingBox();
    const field = box.querySelector<HTMLInputElement>('app-stepper input');
    const star = box.querySelector<HTMLElement>('[aria-checked="true"]');
    return Promise.resolve(
      field ? `${field.ariaLabel}: ${field.value}` : (star?.ariaLabel ?? ''),
    );
  }

  /** What `work` finds among the units of an amount, which stand in a sheet of their own. */
  private async inUnits<T>(
    name: string,
    work: (units: readonly HTMLElement[]) => T,
  ): Promise<T> {
    // Loaded ahead, as that takes real time and the clock of a test stands still.
    await import('../app/brew/sheets/amounts');
    tap(this.around.form(), 'Units and calculator');
    await advance();
    // Drawn once it stands.
    await advance();
    const sheet = document.querySelector<HTMLElement>('app-amounts-sheet');
    const units = sheet.querySelectorAll<HTMLElement>(
      `[role="radiogroup"][aria-label="${name}"] [role="radio"]`,
    );
    const found = work([...units]);
    await advance();
    tap(sheet, 'Close');
    await advance();
    return found;
  }

  private ratingBox(): HTMLElement {
    const box = this.around
      .form()
      .querySelector<HTMLElement>('app-rating-card .rated');
    if (!box) {
      throw new Error('The form asks for no rating');
    }
    return box;
  }

  private typed(name: string): Typed {
    const { typed } = this.find(name);
    if (!typed) {
      throw new Error(`Nobody can type into "${name}"`);
    }
    return typed;
  }

  private find(name: string): Box {
    const boxes = this.all();
    const box = boxes.find((one) => one.name === (CALLED[name] ?? name));
    if (!box) {
      const names = boxes.map((one) => one.name).join(', ');
      throw new Error(`The form has no "${name}", only ${names}`);
    }
    return box;
  }

  private all(): Box[] {
    const kinds = Object.entries(KINDS);
    return [
      ...this.around
        .form()
        .querySelectorAll<HTMLElement>(Object.keys(KINDS).join()),
    ].map((box) => kinds.find(([kind]) => box.matches(kind))[1](box));
  }
}

/** An amount says its unit only once it has a number, so it is looked up where it is chosen. */
function isUnit(name: string): boolean {
  return name.startsWith('Unit of ');
}

/** "g" of "Grams (g)". */
function symbolOf(unit: HTMLElement): string {
  return /\((.*)\)/.exec(unit.textContent)[1];
}

/** 0 for none. */
function ratingIn(box: HTMLElement): number {
  const field = box.querySelector<HTMLInputElement>('app-stepper input');
  if (field) {
    return Number(field.value.replace(',', '.'));
  }
  const stars = [...box.querySelectorAll<HTMLIonIconElement>('.fill')];
  return stars.reduce((sum, { name }) => sum + (name === 'star' ? 1 : 0.5), 0);
}

function textIn(box: HTMLElement, selector: string): string {
  return box.querySelector(selector).textContent.trim();
}

/** Without what says where a long one may break. */
function nameIn(box: HTMLElement, selector: string): string {
  return textIn(box, selector).replace(/\u00ad/g, '');
}
