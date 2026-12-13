// Splits a TypeScript, SCSS or HTML source into code and comments, for the
// checks that look only at one of them. Strings stay code; regular expression
// literals are not recognised, which is close enough for counting.

const HTML_COMMENT = /<!--[\s\S]*?-->/g;

const blank = (text) => text.replace(/[^\n]/g, '');
const lineAt = (source, index) => source.slice(0, index).split('\n').length;

/**
 * The source with its comments blanked out (line breaks kept), and each
 * comment with the line it starts on. Comments in the markup of an inline
 * template count as comments too.
 */
export function splitComments(source, file) {
  const comments = [];
  for (const match of source.matchAll(HTML_COMMENT)) {
    comments.push({ line: lineAt(source, match.index), text: match[0] });
  }
  if (file.endsWith('.html')) {
    return { code: source.replace(HTML_COMMENT, blank), comments };
  }
  let code = '';
  let quote = null;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quote === '`' && char === '/' && source[i + 1] === '*') {
      // A style comment in an inline template stays code, but is checked as a comment.
      const end = source.indexOf('*/', i + 2);
      const stop = end === -1 ? source.length : end + 2;
      comments.push({ line: lineAt(source, i), text: source.slice(i, stop) });
      code += source.slice(i, stop);
      i = stop - 1;
    } else if (quote) {
      code += char;
      if (char === '\\') {
        code += source[++i] ?? '';
      } else if (char === quote) {
        quote = null;
      }
    } else if (
      char === '/' &&
      (source[i + 1] === '/' || source[i + 1] === '*')
    ) {
      const end =
        source[i + 1] === '/'
          ? source.indexOf('\n', i)
          : source.indexOf('*/', i + 2) + 2;
      const stop = end <= 1 ? source.length : end;
      const text = source.slice(i, stop);
      comments.push({ line: lineAt(source, i), text });
      code += blank(text);
      i = stop - 1;
    } else {
      if (char === "'" || char === '"' || char === '`') {
        quote = char;
      }
      code += char;
    }
  }
  return { code, comments: comments.sort((a, b) => a.line - b.line) };
}
