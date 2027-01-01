import { inject, Service } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import type { IHandoffEnvelope } from '../../interfaces/brew/IHandoff';
import type { IMill } from '../../interfaces/mill/iMill';
import {
  CREATABLE,
  defaultTakeover,
  type DefaultTakeover,
  type NameRule,
} from '../../stores/brews/brew-handoff-default-rules';
import {
  knownPreparationType,
  nameKey,
  type HandoffChoice,
} from '../../stores/brews/brew-handoff-rules';
import { groupedBy } from '../../stores/core/grouped-by';
import { pluralKey } from '../../stores/core/plural-key';
import { UIAlert } from '../uiAlert';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { BrewImportService } from './brew-import.service';

const MAX_PROMPT_NAME_LENGTH = 60;

interface Question {
  /** What the brews that mean the same entry have in common. */
  readonly keyOf: (envelope: IHandoffEnvelope) => string;
  readonly one: QuestionText;
  /** Without it every entry is asked for by itself. */
  readonly several?: QuestionText<(count: number, language: string) => string>;
}

interface QuestionText<Key = string> {
  readonly title: Key;
  readonly description: Key;
}

const QUESTIONS: Readonly<Record<HandoffChoice['of'], Question>> = {
  bean: {
    keyOf: ({ bean }) => nameKey(bean?.name),
    one: {
      title: 'BREW_IMPORT_CREATE_BEAN_TITLE',
      description: 'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
    },
    several: {
      title: (count, language) =>
        pluralKey('BREW_IMPORT_CREATE_BEANS_TITLE', count, language),
      description: (count, language) =>
        pluralKey('BREW_IMPORT_CREATE_BEANS_DESCRIPTION', count, language),
    },
  },
  preparation: {
    keyOf: ({ brew }) => knownPreparationType(brew.preparationType) ?? '',
    one: {
      title: 'BREW_IMPORT_CREATE_PREPARATION_TITLE',
      description: 'BREW_IMPORT_CREATE_PREPARATION_DESCRIPTION',
    },
  },
  mill: {
    keyOf: ({ brew }) => nameKey(brew.grinderName),
    one: {
      title: 'BREW_IMPORT_CREATE_MILL_TITLE',
      description: 'BREW_IMPORT_CREATE_MILL_DESCRIPTION',
    },
    several: {
      title: (count, language) =>
        pluralKey('BREW_IMPORT_CREATE_MILLS_TITLE', count, language),
      description: (count, language) =>
        pluralKey('BREW_IMPORT_CREATE_MILLS_DESCRIPTION', count, language),
    },
  },
};

/**
 * Asks what to create for brews of another app and chooses the rest. Creates
 * nothing. Resolves what is chosen as of the call: another link can add
 * entries at any time, and take back its own.
 */
@Service()
export class HandoffQuestions {
  private readonly brewImport = inject(BrewImportService);
  private readonly beanStorage = inject(UIBeanStorage);
  private readonly preparationStorage = inject(UIPreparationStorage);
  private readonly millStorage = inject(UIMillStorage);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);

  public async ask(
    envelopes: readonly IHandoffEnvelope[],
    nameRule: NameRule,
  ): Promise<() => DefaultTakeover> {
    const agreed: { of: HandoffChoice['of']; at: number }[] = [];
    // From the storages each time: another link can create the same entry
    // while a question is open, and then it is not created again.
    const plan = () => {
      const stock = {
        bean: [...this.beanStorage.getAllEntries()],
        preparation: [...this.preparationStorage.getAllEntries()],
        mill: [...this.millStorage.getAllEntries()] as IMill[],
      };
      const read = {
        beans: stock.bean,
        preparations: stock.preparation,
        mills: stock.mill,
      };
      const planned = new Map<string, number>();
      for (const { of, at } of agreed) {
        if (CREATABLE[of](envelopes[at], read, nameRule)) {
          const entry = this.brewImport.newEntry(of, envelopes[at]);
          entry.config.uuid = `new-${of}-${at}`;
          (stock[of] as (typeof entry)[]).push(entry);
          planned.set(entry.config.uuid, at);
        }
      }
      return { stock: read, planned };
    };

    for (const of of ['bean', 'preparation', 'mill'] as const) {
      const { stock } = plan();
      const { keyOf, one, several } = QUESTIONS[of];
      const sameEntry = groupedBy(
        [...envelopes.keys()],
        (at) => `${of}|${keyOf(envelopes[at])}`,
      );
      const missing = [...sameEntry.values()]
        .map((brews) =>
          brews.find((at) => CREATABLE[of](envelopes[at], stock, nameRule)),
        )
        .filter((at) => at !== undefined);
      const together =
        several && missing.length > 1 ? [missing] : missing.map((at) => [at]);
      for (const asked of together) {
        const create =
          asked.length > 1
            ? await this.askForSeveral(several, asked.length)
            : await this.askForOne(
                one,
                this.brewImport.newEntry(of, envelopes[asked[0]]).name,
              );
        if (create) {
          agreed.push(...asked.map((at) => ({ of, at })));
        }
      }
    }

    return () => {
      const { stock, planned } = plan();
      return defaultTakeover(envelopes, stock, planned);
    };
  }

  private async askForOne(
    { title, description }: QuestionText,
    name: string,
  ): Promise<boolean> {
    const choice = await this.uiAlert.showConfirm(description, title, true, {
      name:
        name.length <= MAX_PROMPT_NAME_LENGTH
          ? name
          : `${name.slice(0, MAX_PROMPT_NAME_LENGTH - 3)}...`,
    });
    return choice === 'YES';
  }

  private async askForSeveral(
    { title, description }: Question['several'],
    count: number,
  ): Promise<boolean> {
    const language = this.translate.getCurrentLang() ?? 'en';
    const textOf = (keyOf: typeof title) =>
      String(this.translate.instant(keyOf(count, language), { count }));
    const choice = await this.uiAlert.showConfirm(
      textOf(description),
      textOf(title),
      false,
    );
    return choice === 'YES';
  }
}
