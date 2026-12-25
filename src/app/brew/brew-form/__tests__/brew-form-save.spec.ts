import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { runFramesAtOnce } from '../../../../test-utils/frames-at-once';
import { BrewFormSave } from '../brew-form-save';
import { BrewNewPage } from '../brew-new.page';
import { OpenedForm } from './opened-form';

describe('the form of a brew that is being saved', () => {
  it('cannot be used until that has failed', async () => {
    runFramesAtOnce();
    const isSaving = signal(false);
    TestBed.overrideProvider(BrewFormSave, { useValue: { isSaving } });
    const form = new OpenedForm(BrewNewPage, {});
    await form.filled();
    const { inert: before } = form.find('app-brew-form');

    isSaving.set(true);
    await form.drawn();
    const { inert: meanwhile } = form.find('app-brew-form');
    form.close();

    expect([before, meanwhile]).toEqual([false, true]);
  });
});
