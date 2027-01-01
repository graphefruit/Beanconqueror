import type { Provider } from '@angular/core';

import { FlowSeriesBuffer } from '../../../components/brews/graph/flow-series-buffer';
import { AutomaticSave } from './automatic-save';
import { BeanWeighing } from './bean-weighing';
import { BrewAnew } from './brew-anew';
import { BrewDuties } from './brew-duties';
import { BrewEmptying } from './brew-emptying';
import { BrewEntryEditor } from './brew-entry-editor';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormActions } from './brew-form-actions';
import { BrewFormBar } from './brew-form-bar';
import { BrewFormChange } from './brew-form-change';
import { BrewFormChart } from './brew-form-chart';
import { BrewFormChoices } from './brew-form-choices';
import { BrewFormDevices } from './brew-form-devices';
import { BrewFormFacts } from './brew-form-facts';
import { BrewFormLive } from './brew-form-live';
import { BREW_FORM_MODE, type BrewFormMode } from './brew-form-mode';
import { BrewFormSave } from './brew-form-save';
import {
  BREW_SESSION,
  connectedMachine,
  openedSession,
} from './brew-form-session';
import { BrewFormSheets } from './brew-form-sheets';
import { BrewFormSources } from './brew-form-sources';
import { BrewFormView } from './brew-form-view';
import { BrewLeaving } from './brew-leaving';
import { BrewMarking } from './brew-marking';
import { BrewNeeds } from './brew-needs';
import { BrewPlace } from './brew-place';
import { BurrInstalling } from './burr-installing';
import { ChoiceUndo } from './choice-undo';
import { DeviceKeys } from './device-keys';
import { FieldAnswers } from './field-answers';
import { FormFocus } from './form-focus';
import { MACHINE_OF_BREW } from './form-machine';
import { FormTyping } from './form-typing';
import { LiveLayer } from './live-layer';
import { ProfileLink } from './profile-link';
import { RefractometerReader } from './refractometer-reader';
import { TakenValueSpeech } from './taken-value-speech';
import { ValueTakes } from './value-takes';

/**
 * All that a page needs to hold a brew, in one form or in another screen: the brew itself, its
 * session, and what can be done with it. They live as long as the page.
 */
export function provideBrewForm(mode: BrewFormMode): Provider[] {
  return [
    { provide: BREW_FORM_MODE, useValue: mode },
    { provide: FlowSeriesBuffer, useFactory: () => new FlowSeriesBuffer() },
    { provide: MACHINE_OF_BREW, useFactory: connectedMachine },
    { provide: BREW_SESSION, useFactory: openedSession },
    AutomaticSave,
    BeanWeighing,
    BrewAnew,
    BrewDuties,
    BrewEmptying,
    BrewEntryEditor,
    BrewEntryState,
    BrewFormActions,
    BrewFormBar,
    BrewFormChange,
    BrewFormChart,
    BrewFormChoices,
    BrewFormDevices,
    BrewFormFacts,
    BrewFormLive,
    BrewFormSave,
    BrewFormSheets,
    BrewFormSources,
    BrewFormView,
    BrewLeaving,
    BrewMarking,
    BrewNeeds,
    BrewPlace,
    BurrInstalling,
    ChoiceUndo,
    DeviceKeys,
    FieldAnswers,
    FormFocus,
    FormTyping,
    LiveLayer,
    ProfileLink,
    RefractometerReader,
    TakenValueSpeech,
    ValueTakes,
  ];
}
