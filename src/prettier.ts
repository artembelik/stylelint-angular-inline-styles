import type { Position, Root } from 'postcss';

import { type Difference, generateDifferences, showInvisibles } from 'prettier-linter-helpers';
import stylelint from 'stylelint';

import { encodeBody, type Literal, rawOffset } from './literal.ts';
import { linePositions } from './positions.ts';
import { configuration, type Configuration } from './prettier/configuration.ts';
import { formatStyle } from './prettier/embed.ts';
import { inlineStyle } from './syntax.ts';

export const ruleName = 'angular-inline-styles/prettier';

type Context = { result: stylelint.PostcssResult; root: Root; style: Style };
type Style = NonNullable<ReturnType<typeof inlineStyle>>;

const firstOffset = 0;

const messages = stylelint.utils.ruleMessages(ruleName, {
  delete: (text: string) => `Delete "${showInvisibles(text)}"`,
  failed: (reason: string) => `Prettier could not format this style. ${reason}`,
  insert: (text: string) => `Insert "${showInvisibles(text)}"`,
  replace: (from: string, to: string) =>
    `Replace "${showInvisibles(from)}" with "${showInvisibles(to)}"`,
});

const describeChange = ({ positionAt }: Style, difference: Difference) => {
  const start = positionAt(difference.offset);
  if (difference.operation === 'insert') {
    return { end: start, message: messages.insert(difference.insertText), start };
  }
  const end = positionAt(difference.offset + difference.deleteText.length);
  if (difference.operation === 'delete') {
    return { end, message: messages.delete(difference.deleteText), start };
  }
  return { end, message: messages.replace(difference.deleteText, difference.insertText), start };
};

const overlapsDisable = (
  { config, disabledRanges }: stylelint.StylelintPostcssResult,
  first: number,
  last: number,
) => {
  const ranges = disabledRanges[ruleName] ?? disabledRanges.all ?? [];
  return (
    !config?.ignoreDisables &&
    ranges.some(
      ({ end, rules, start }) =>
        start <= last && (end ?? Infinity) >= first && (!rules || rules.includes(ruleName)),
    )
  );
};

const canFix = (state: stylelint.StylelintPostcssResult, { end, literal, start }: Style) => {
  const { config, disabledRanges } = state;
  if (!(config?.fix || config?.computeEditInfo) || literal.body !== literal.baseline) {
    return false;
  }
  if (config.ignoreDisables) {
    return true;
  }
  // Stylelint includes both boundary lines. Reflow can move code past either directive.
  const inside = (line?: number) =>
    typeof line === 'number' && start.line <= line && line <= end.line;
  return (
    !overlapsDisable(state, start.line, end.line) &&
    !Object.values(disabledRanges).some((ranges) =>
      ranges.some(
        (range) =>
          inside(range.start) || inside(range.end) || inside(range.node.source?.start?.line),
      ),
    )
  );
};

// TypeScript normalizes physical CRLFs to LF in decoded templates.
// Encode the decoded value first to avoid inserting a literal backslash-r.
const encodeStyle = (formatted: string, literal: Literal) => {
  if (!literal.offsets) {
    return encodeBody(formatted, literal);
  }
  const [newline = '\n'] = formatted.match(/\r\n?|\n/u) ?? [];
  const encoded = encodeBody(formatted.replaceAll(/\r\n?/gu, '\n'), literal);
  return encoded.replaceAll(/\r\n?|\n/gu, newline);
};

const reportChanges = (context: Context, source: string, replacement: string) => {
  const { result, root, style } = context;
  const fix = canFix(result.stylelint, style) && style.fix(source, replacement);
  // Diff the spelling the user sees, including TypeScript escapes.
  for (const difference of generateDifferences(style.literal.raw, replacement)) {
    stylelint.utils.report({
      ...describeChange(style, difference),
      ...(fix && { fix }),
      node: root,
      result,
      ruleName,
    });
  }
};

const unlocatedError = ({ result, root, style }: Context, config: Configuration) => {
  const disabled = (line: number) => overlapsDisable(result.stylelint, line, line);
  const first: { active?: Position; skipped?: Position } = {};
  root.walk((node) => {
    const start = node.source?.start;
    if (node.type !== 'comment' && start) {
      if (disabled(start.line)) {
        first.skipped ??= start;
      } else {
        first.active ??= start;
      }
    }
    return first.active && first.skipped && false;
  });
  const { active, skipped } = first;
  if (!skipped || !active) {
    return active ?? skipped ?? style.start;
  }
  // Only retry ambiguous failures. Never use the filtered text for a fix.
  const { literal, positionAt } = style;
  const enabled = literal.body.replaceAll(/[^\r\n]+/gu, (text, index: number) => {
    if (disabled(positionAt(rawOffset(literal, index)).line)) {
      return '';
    }
    return text;
  });
  return formatStyle(enabled, literal, config).then(
    () => skipped,
    () => active,
  );
};

const errorPosition = (
  context: Context,
  config: Configuration,
  error: Error & { loc?: { start?: Pick<Position, 'column' | 'line'> } },
) => {
  const { root, style } = context;
  const location = error.loc?.start;
  const input = root.source?.input;
  if (location && input) {
    const index =
      Number(input.hasBOM) + linePositions(input).fromLineAndColumn(location.line, location.column);
    if (Number.isInteger(index) && index >= firstOffset && index <= style.literal.body.length) {
      return style.positionAt(rawOffset(style.literal, index));
    }
  }
  return unlocatedError(context, config);
};

const checkStyle = async (context: Context, config: Configuration) => {
  const {
    result,
    root,
    style: { current, end, literal },
  } = context;
  // Include earlier fixes in CLI mode. Editor diagnostics use the original text.
  let source = literal.body;
  if (result.stylelint.config?.fix) {
    source = current(result.opts.syntax);
  }
  const formatted = await formatStyle(source, literal, config).catch(async (error: unknown) => {
    if (!(error instanceof Error)) {
      throw error;
    }
    stylelint.utils.report({
      end,
      message: messages.failed(error.message),
      node: root,
      result,
      ruleName,
      start: await errorPosition(context, config, error),
    });
    return null;
  });
  if (formatted === null || (source === formatted && !literal.offsets)) {
    return;
  }
  const replacement = encodeStyle(formatted, literal);
  if (replacement !== literal.raw) {
    reportChanges(context, source, replacement);
  }
};

const rule: stylelint.Rule = (primary) => {
  // Stylelint creates one rule instance per document, shared by its roots.
  let settings: null | ReturnType<typeof configuration> = null;
  return async (root, result) => {
    const style = inlineStyle(root);
    if (
      !style ||
      !style.literal.body.trim() ||
      !stylelint.utils.validateOptions(result, ruleName, { actual: primary })
    ) {
      return;
    }
    settings ??= configuration(style.input);
    const config = await settings;
    if (config) {
      await checkStyle({ result, root, style }, config);
    }
  };
};
rule.ruleName = ruleName;
rule.messages = messages;
rule.meta = {
  fixable: true,
  url: 'https://github.com/artembelik/stylelint-angular-inline-styles#prettier',
};

export default stylelint.createPlugin(ruleName, rule);
