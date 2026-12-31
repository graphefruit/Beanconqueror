import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';
import { defineCustomElement as defineModal } from '@ionic/core/components/ion-modal.js';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import german from '../../../../assets/i18n/de.json';
import { Bean } from '../../../../classes/bean/bean';
import { Settings } from '../../../../classes/settings/settings';
import type { IBean } from '../../../../interfaces/bean/iBean';
import type { IBeanPageFilter } from '../../../../interfaces/bean/iBeanPageFilter';
import type { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIBeanHelper } from '../../../../services/uiBeanHelper';
import {
  BeanUsage,
  BeanUsageStore,
} from '../../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { accessibleName } from '../../../../test-utils/accessible-name';
import { BeanChooserComponent } from '../bean-chooser.component';

/** A bean as it is stored, under its name. */
export function storedBean(name: string, fields: Partial<IBean> = {}): IBean {
  const bean = Object.assign(new Bean(), { name }, fields);
  bean.config.uuid = name;
  return JSON.parse(JSON.stringify(bean)) as IBean;
}
export const FROZEN = { frozenDate: '2026-11-01T00:00:00.000Z' };
export const ARCHIVED = { finished: true };

/** The chooser of beans in a sheet of a phone, over stores that a spec fills. */
export class OpenedBeanChooser {
  public readonly stored = signal<readonly IBean[]>([]);
  public readonly used = signal<ReadonlyMap<string, BeanUsage>>(new Map());
  public readonly settings = signal<ISettings>(
    Object.assign(new Settings(), { freeze_coffee_beans: true }),
  );
  /** What the form for a new bean does until it closes. */
  public addBean: () => void = () => undefined;
  /** What the sheet has closed with, undefined for nothing. */
  public readonly answers: unknown[] = [];
  /** How high the sheet is, in px. */
  public height = 600;

  private page?: ComponentFixture<BeanChooserComponent>;
  private readonly sheet: HTMLElement;

  constructor(...beans: IBean[]) {
    // Else it would depend on the specs before whether Ionic knows the tag.
    defineModal();
    this.sheet = document.createElement('ion-modal');
    this.stored.set(beans);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        {
          provide: BeanStore,
          useValue: {
            entries: this.stored,
            byUuid: computed(
              () => new Map(this.stored().map((e) => [e.config.uuid, e])),
            ),
          },
        },
        { provide: BeanUsageStore, useValue: { usage: this.used } },
        {
          provide: SettingsStore,
          useValue: {
            settings: this.settings,
            update: (change: (draft: ISettings) => void) => {
              const draft = structuredClone({ ...this.settings() });
              change(draft);
              this.settings.set(draft);
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UIBeanHelper,
          useValue: {
            addBean: () => {
              this.addBean();
              return Promise.resolve();
            },
          },
        },
        { provide: ModalController, useValue: {} },
        {
          provide: Platform,
          useValue: { is: () => false, pause: EMPTY, resume: EMPTY },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('de', german);
    translate.use('de');
    // Nobody presents it, so it is only what the chooser lies in and closes. Ionic hides it until
    // then, but the rows need room.
    this.sheet.style.display = 'block';
    Object.assign(this.sheet, {
      dismiss: (answer: unknown) => {
        this.answers.push(answer);
        return Promise.resolve(true);
      },
    });
  }

  /** A filter that an app of whatever age has stored for the chooser. */
  public storeFilter(filter: Partial<IBeanPageFilter>): void {
    this.settings.update((settings) => ({
      ...settings,
      bean_filter_selection: {
        ...settings.bean_filter_selection,
        OPEN: filter as IBeanPageFilter,
      },
    }));
  }

  public async open(inputs: Record<string, unknown> = {}): Promise<this> {
    this.page = TestBed.createComponent(BeanChooserComponent);
    this.tell(inputs);
    this.element.style.cssText = `position: fixed; inset: 0; display: flex; flex-direction: column; width: 390px; height: ${this.height}px`;
    this.sheet.append(this.element);
    document.body.append(this.sheet);
    await this.page.whenStable();
    this.sheet.dispatchEvent(new CustomEvent('ionModalWillPresent'));
    await this.drawn();
    return this;
  }

  /** Tells the open sheet something else. */
  public async with(inputs: Record<string, unknown>): Promise<void> {
    this.tell(inputs);
    await this.drawn();
  }

  private tell(inputs: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(inputs)) {
      this.page.componentRef.setInput(name, value);
    }
  }

  public close(): void {
    this.page?.destroy();
    this.sheet.remove();
  }

  public get element(): HTMLElement {
    return this.page.nativeElement as HTMLElement;
  }

  /** The names of the beans in a group of rows, as they stand from top to bottom. */
  public names(group = 'Vorrätig'): string[] {
    return this.rows(group).map(({ dataset }) => dataset.bean);
  }

  public rows(group = 'Vorrätig'): HTMLElement[] {
    return [
      ...this.element.querySelectorAll<HTMLElement>(
        `app-bean-choice-list[aria-label="${group}"] app-bean-choice-row`,
      ),
    ];
  }

  public row(name: string): HTMLElement {
    const row = this.element.querySelector<HTMLElement>(
      `[data-bean="${name}"]`,
    );
    if (!row) {
      throw new Error(`There is no row for ${name}`);
    }
    return row;
  }

  public button(name: string): HTMLButtonElement {
    const found = [...this.element.querySelectorAll('button')].find(
      (button) => (button.ariaLabel ?? accessibleName(button)) === name,
    );
    if (!found) {
      throw new Error(`There is no button "${name}"`);
    }
    return found;
  }

  /** The folded groups by what a screen reader says of them, with whether they are open. */
  public folds(): string[] {
    return [
      ...this.element.querySelectorAll<HTMLButtonElement>(
        'app-fold-section button',
      ),
    ].map((key) => `${accessibleName(key)}: ${key.ariaExpanded}`);
  }

  public async tap(target: HTMLElement): Promise<void> {
    target.click();
    await this.drawn();
  }

  public async press(target: HTMLElement, key: string): Promise<void> {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    );
    await this.drawn();
  }

  public async search(text: string): Promise<void> {
    this.element
      .querySelector('ion-searchbar')
      .dispatchEvent(new CustomEvent('ionInput', { detail: { value: text } }));
    await this.drawn();
  }

  /** What scrolls between the head and the keys. */
  public scroller(): Promise<HTMLElement> {
    return this.element.querySelector('ion-content').getScrollElement();
  }

  /** Whether something comes about while the sheet scrolls. */
  public async until(isSo: () => boolean): Promise<boolean> {
    for (let i = 0; i < 40 && !isSo(); i++) {
      await this.drawn();
    }
    return isSo();
  }

  public async drawn(): Promise<void> {
    // The lists learn from the screen how much room they have.
    for (let i = 0; i < 6; i++) {
      await this.page.whenStable();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  }
}
