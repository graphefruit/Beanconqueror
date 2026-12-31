import { findElement } from '../brew-session/__tests__/find-element';
import { accessibleName } from './accessible-name';
import type {
  AroundTheForm,
  BrewFormFields,
  Writing,
} from './brew-form-fields';
import { advance } from './fake-clock';
import { tap } from './tap';
import { typeInto, typeText } from './type-into';

/** How a kind of field says its name and shows its value. */
interface FieldKind {
  name(field: HTMLElement): string | Promise<string>;
  shown(field: HTMLElement): string | Promise<string>;
}

/** Below the scale: the rating somebody left out on purpose. */
const NO_RATING = -1;
/** What a field without a value shows: a number or a time shows 0, as if that had been entered. */
const NO_VALUE = /^(?:[0:.]*|No vessel)$/;

const TEXT: FieldKind = {
  name: async (field) => {
    const { label } = field as HTMLIonInputElement;
    if (label) {
      return label;
    }
    const { ariaLabel, ariaLabelledByElements } = await inputOf(field);
    const text = ariaLabelledByElements?.[0];
    // The name of an amount has the brew ratio below it.
    const name = text?.querySelector('.field-label') ?? text;
    return ariaLabel ?? name?.textContent.trim() ?? '';
  },
  shown: async (field) => (await inputOf(field)).value,
};

const KINDS: Readonly<Record<string, FieldKind>> = {
  'ion-input': TEXT,
  'ion-textarea': TEXT,
  'ion-select': {
    // Ionic names it "Unit, ml", with what is chosen behind its name.
    name: (field) =>
      (field as HTMLIonSelectElement).label ??
      field.shadowRoot.querySelector('button').ariaLabel.split(', ')[0],
    shown: (field) =>
      field.shadowRoot.querySelector('.select-text:not(.select-placeholder)')
        ?.textContent ?? '',
  },
  'ion-range': {
    name: (field) =>
      field.shadowRoot.querySelector('[role=slider]').ariaLabel ?? '',
    // The number stands above the slider.
    shown: (field) =>
      field
        .closest('ion-item')
        .previousElementSibling.querySelector('ion-badge').textContent,
  },
  'app-vessel-field': {
    name: (field) => field.querySelector('.label').textContent,
    shown: (field) => field.querySelector('.name').textContent,
  },
};

/** The parts of a time as BrewFormFields takes it. */
const TIME = /^(?:(?:(\d+):)?(\d+):)?(\d+)(?:\.(\d{1,3}))?$/;

/** The dialog in which a time is entered. */
const timeDialog = (): HTMLElement =>
  findElement(document.body, 'app-datetime-popover', 'dialog of a time');

/** The fields of a brew as its form renders them. */
export class RenderedBrewFields implements BrewFormFields {
  public constructor(private readonly around: AroundTheForm) {}

  public async names(): Promise<string[]> {
    return Promise.all(
      this.all().map(async (field) => kindOf(field).name(field)),
    );
  }

  public async shown(name: string): Promise<string> {
    const field = await this.find(name);
    return (await kindOf(field).shown(field)).trim();
  }

  public async empty(name: string): Promise<boolean> {
    return NO_VALUE.test(await this.shown(name));
  }

  public async locked(name: string): Promise<boolean> {
    return isLocked(await this.find(name));
  }

  public async type(name: string, text: string): Promise<void> {
    typeText(await inputOf(await this.changeable(name)), text);
    await advance();
  }

  public async keyboard(name: string): Promise<string> {
    return (await inputOf(await this.find(name))).inputMode;
  }

  public async writing(name: string): Promise<Writing> {
    const field = await this.find(name);
    const input = await inputOf(field);
    return {
      capitals: input.autocapitalize,
      corrected: input.getAttribute('autocorrect') !== 'off',
      spellchecked: input.spellcheck,
      grows: (field as HTMLIonTextareaElement).autoGrow === true,
    };
  }

  public async offered(name: string): Promise<string[]> {
    return optionsOf(await this.find(name)).map(accessibleName);
  }

  public async choose(name: string, ...chosen: string[]): Promise<void> {
    const field = await this.changeable(name);
    if (optionsOf(field).length > 0) {
      chooseOption(field as HTMLIonSelectElement, chosen[0]);
    } else {
      (field.querySelector('button') ?? field).click();
      await advance();
      this.around.chosen(chosen);
    }
    // Another preparation connects its machine a moment later.
    await advance(200);
  }

  public async tick(name: string): Promise<void> {
    const boxes = [
      ...this.around
        .form()
        .querySelectorAll<HTMLElement>('ion-checkbox, ion-radio'),
    ];
    const names = boxes.map(accessibleName);
    if (!names.includes(name)) {
      throw new Error(`There is no box "${name}", only ${names.join(', ')}`);
    }
    boxes[names.indexOf(name)].click();
    await advance();
  }

  public async setTime(name: string, time: string): Promise<void> {
    await this.enterTime(name, time);
    await this.closeTime('Choose');
  }

  public async giveUpTime(name: string, time: string): Promise<void> {
    await this.enterTime(name, time);
    await this.closeTime('Cancel');
  }

  public async confirmTime(name: string): Promise<void> {
    await this.openTime(name);
    await this.closeTime('Choose');
  }

  public async tapTimeTwice(name: string): Promise<void> {
    const input = await inputOf(await this.changeable(name));
    input.click();
    input.click();
    await advance();
  }

  public async deleteTime(name: string): Promise<void> {
    await this.openTime(name);
    tap(timeDialog(), 'Delete');
    await this.closeTime('Choose');
  }

  public async pickDate(name: string, date: Date | undefined): Promise<void> {
    const input = await inputOf(await this.changeable(name));
    const phone = window as { cordova?: object };
    const { cordova } = phone;
    phone.cordova = {
      plugins: {
        DateTimePicker: {
          show: (picker: {
            success(picked: Date): void;
            error(reason: string): void;
          }) => (date ? picker.success(date) : picker.error('cancelled')),
        },
      },
    };
    input.click();
    phone.cordova = cordova;
    await advance(50);
  }

  /** Moves the slider step by step, as with a keyboard. */
  public async rate(rating: number | 'none'): Promise<void> {
    const range = (await this.changeable('Rating')) as HTMLIonRangeElement;
    const knob = range.shadowRoot.querySelector('[role=slider]');
    const wanted = rating === 'none' ? NO_RATING : rating;
    const value = () => range.value as number;
    const key = value() < wanted ? 'ArrowRight' : 'ArrowLeft';
    while (value() !== wanted) {
      const before = value();
      knob.dispatchEvent(new KeyboardEvent('keydown', { key }));
      const passed = before < wanted !== value() < wanted;
      if (value() === before || (passed && value() !== wanted)) {
        throw new Error(`The scale has no rating of ${rating}`);
      }
    }
    await advance();
  }

  public async rating(): Promise<number | 'none'> {
    const rating = Number(await this.shown('Rating'));
    return rating === NO_RATING ? 'none' : rating;
  }

  public async saidRating(): Promise<string> {
    const range = await this.find('Rating');
    return range.shadowRoot.querySelector('[role=slider]').ariaValueText;
  }

  public machine(): string {
    return accessibleName(
      this.around.form().querySelector('brew-brewing-preparation-device'),
    );
  }

  private async enterTime(name: string, time: string): Promise<void> {
    const [, hours, minutes, seconds, fraction] = TIME.exec(time) ?? [];
    await this.openTime(name);
    const parts = {
      Hours: hours,
      Minutes: minutes,
      Seconds: seconds,
      MS: fraction?.padEnd(3, '0'),
    };
    for (const [part, value] of Object.entries(parts)) {
      if (value !== undefined) {
        await typeInto(timeDialog(), part, value);
      }
    }
    await advance();
  }

  private async openTime(name: string): Promise<void> {
    (await inputOf(await this.changeable(name))).click();
    await advance();
  }

  private async closeTime(button: 'Choose' | 'Cancel'): Promise<void> {
    tap(timeDialog(), button);
    await advance();
  }

  /** The field with this name, which a person can change. */
  private async changeable(name: string): Promise<HTMLElement> {
    const field = await this.find(name);
    if (isLocked(field)) {
      throw new Error(`"${name}" cannot be changed`);
    }
    return field;
  }

  private all(): HTMLElement[] {
    return [
      ...this.around
        .form()
        .querySelectorAll<HTMLElement>(Object.keys(KINDS).join()),
    ];
  }

  private async find(name: string): Promise<HTMLElement> {
    const names = await this.names();
    const field = this.all()[names.indexOf(name)];
    if (!field) {
      throw new Error(`The form has no "${name}", only ${names.join(', ')}`);
    }
    return field;
  }
}

function kindOf(field: HTMLElement): FieldKind {
  return KINDS[field.localName];
}

/** What Ionic renders for a field to type into. */
function inputOf(
  field: HTMLElement,
): Promise<HTMLInputElement | HTMLTextAreaElement> {
  return (
    field as HTMLIonInputElement | HTMLIonTextareaElement
  ).getInputElement();
}

/** By itself or with the row it stands in. */
function isLocked(field: HTMLElement): boolean {
  return (
    (field as HTMLIonInputElement).disabled ||
    field.closest('ion-item')?.disabled === true
  );
}

function optionsOf(field: HTMLElement): HTMLIonSelectOptionElement[] {
  return [...field.querySelectorAll('ion-select-option')];
}

function chooseOption(select: HTMLIonSelectElement, name: string): void {
  const option = optionsOf(select).find(
    (candidate) => accessibleName(candidate) === name,
  );
  if (!option) {
    throw new Error(`"${name}" is not offered`);
  }
  select.value = option.value as unknown;
  select.dispatchEvent(new CustomEvent('ionChange', { bubbles: true }));
}
