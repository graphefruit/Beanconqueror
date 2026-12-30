import { extractJsonFromResponse } from './llm-communication.service';

/** What an answer has at its top: the name of a coffee, or its two sources. */
const COFFEE = ['name'];
const SOURCES = ['label', 'website'];
const NAMES_A_SOURCE = /"(?:label|website)"\s*:/;

/**
 * The bean a model answered with; nothing when its text holds none. A part
 * that can be read on its own is no answer: with the list of origins the form
 * would open nearly empty and still say what it recognised, and one of two
 * sources would pass for the label, also when it is the website.
 */
export function beanAnswer(text: string): Record<string, unknown> | undefined {
  const keys = NAMES_A_SOURCE.test(text) ? SOURCES : COFFEE;
  return (
    answerIn(extractJsonFromResponse(withBreaksEscaped(text)), keys) ??
    // After words with a lone quote the line breaks between the fields are
    // taken for some inside a string; the text as it came may be fine.
    answerIn(extractJsonFromResponse(text), keys)
  );
}

function answerIn(
  json: unknown,
  keys: readonly string[],
): Record<string, unknown> | undefined {
  const answer: unknown = Array.isArray(json) ? json[0] : json;
  return answer !== null &&
    typeof answer === 'object' &&
    keys.some((key) => Object.hasOwn(answer, key))
    ? (answer as Record<string, unknown>)
    : undefined;
}

/**
 * Models copy a note of several paragraphs with its line breaks and tabs,
 * which JSON does not allow inside a string. Valid JSON stays as it is.
 */
function withBreaksEscaped(json: string): string {
  return json.replace(/"[^"\\]*(?:\\.[^"\\]*)*"/gs, (string) =>
    string.replace(/[\n\r\t]/g, (char) => JSON.stringify(char).slice(1, -1)),
  );
}
