import postcss, {
  type Builder,
  type ChildNode,
  type CssSyntaxError,
  type Document,
  type Input,
  type Position,
  type Root,
  type Source,
  type Syntax,
} from 'postcss';

import type { AngularSyntax, StylesheetLanguage } from './config.ts';

import { styleLiterals } from './components.ts';
import {
  encodeBody,
  encodeRange,
  type Literal,
  type OffsetRange,
  rawOffset,
  readLiteral,
} from './literal.ts';

type Block = ReturnType<typeof blockPositions> & { baseline: string; root: Root };
type Fragment = OffsetRange & { literal: Literal };
type ParsedLiteral = Literal & { baseline: string };
type StylesheetNode = ChildNode | Root;
type StylesheetSyntax = Required<Syntax<Root>>;

const fragments = new WeakMap<Source, Fragment>();
const firstOffset = 0;
const codeUnit = 1;

const hostPosition = (input: Input, offset: number) => {
  const position = input.fromOffset(offset);
  if (!position) {
    throw new RangeError(`Invalid source offset ${offset}`);
  }
  const { col: column, line } = position;
  return { column, line, offset };
};

// Word and index refer to the decoded CSS. Explicit line and column refer to TypeScript.
const mapEscapedPositions = (
  node: StylesheetNode,
  { end, start }: OffsetRange,
  { literal, positionAt }: Block,
) => {
  const { positionBy: originalPosition, rangeBy: originalRange } = node;
  node.positionInside = (index) => positionAt(Math.min(start + index, end));
  node.rangeBy = function rangeBy(options = {}) {
    if (!options.word) {
      return originalRange.call(this, options);
    }
    const index = literal.body.slice(start, end).indexOf(options.word);
    if (index < firstOffset) {
      return originalRange.call(this, {});
    }
    return originalRange.call(this, { endIndex: index + options.word.length, index });
  };
  node.positionBy = function positionBy(options = {}) {
    if (options.word && !options.index) {
      return this.rangeBy({ word: options.word }).start;
    }
    return originalPosition.call(this, options);
  };
};

const blockPositions = (literal: Literal, input: Input) => {
  const { body, offsets, start } = literal;
  const local = new postcss.Input(body, { document: input.document, from: input.file, map: false });
  const absolute = (index: number) => {
    if (offsets) {
      return start + rawOffset(literal, Math.max(firstOffset, Math.min(index, body.length)));
    }
    return start + index;
  };
  // PostCSS removes a leading byte order mark before parsing.
  const indexAt = (pos: Pick<Position, 'column' | 'line'>) =>
    Number(local.hasBOM) + local.fromLineAndColumn(pos.line, pos.column);
  return {
    absolute,
    indexAt,
    input,
    literal,
    local,
    positionAt: (index: number) => hostPosition(input, absolute(index)),
  };
};

const isCssSyntaxError = (error: unknown): error is CssSyntaxError =>
  error instanceof Error && error.name === 'CssSyntaxError' && 'reason' in error;

const parseBlock = (
  inner: StylesheetSyntax,
  { absolute, indexAt, input, literal }: ReturnType<typeof blockPositions>,
) => {
  try {
    return inner.parse(literal.body, { from: input.file, map: false });
  } catch (error) {
    if (!isCssSyntaxError(error) || !error.line || !error.column) {
      throw error;
    }
    const begin = absolute(indexAt({ column: error.column, line: error.line }));
    if (!error.endLine || !error.endColumn) {
      throw input.error(error.reason, begin);
    }
    const end = absolute(indexAt({ column: error.endColumn, line: error.endLine }));
    throw input.error(error.reason, { offset: begin }, { offset: end });
  }
};

const appendsSemicolon = (node: StylesheetNode) =>
  (node.type === 'decl' || (node.type === 'atrule' && !node.nodes)) &&
  (node.parent?.raws.semicolon || node.parent?.last !== node);

const mapFragment = (
  node: StylesheetNode,
  { end, position, source, start }: OffsetRange & { position: Partial<Position>; source: Source },
  { absolute, baseline, literal, root }: Block,
) => {
  if (baseline === literal.body && node !== root) {
    const semicolon = appendsSemicolon(node);
    if (!semicolon || literal.body[end - codeUnit] === ';') {
      position.offset = absolute(end);
      fragments.set(source, { end: end - Number(Boolean(semicolon)), literal, start });
      return;
    }
  }
  // A synthetic semicolon in the serialized CSS makes a fragment edit unsafe.
  delete position.offset;
};

const mapEnd = (
  node: StylesheetNode,
  { source, start }: { source: Source; start: number },
  block: Block,
) => {
  if (!source.end) {
    return block.literal.body.length;
  }
  const last = Math.min(block.indexAt(source.end), block.literal.body.length);
  const end = Math.min(last + codeUnit, block.literal.body.length);
  // Non-root nodes report the inclusive column of their final character.
  const offset = block.absolute(end) - Number(last < block.literal.body.length);
  const position = hostPosition(block.input, offset);
  source.end = position;
  mapFragment(node, { end, position, source, start }, block);
  return end;
};

const relocate = (node: StylesheetNode, block: Block, input: Input) => {
  const original = node.source;
  if (!original?.start) {
    return;
  }
  const start = block.indexAt(original.start);
  node.source = { ...original, input, start: block.positionAt(start) };
  const end = mapEnd(node, { source: node.source, start }, block);
  if (block.literal.offsets) {
    mapEscapedPositions(node, { end, start }, block);
  }
};

const stringifyBlock = (root: Root, inner: StylesheetSyntax, literal: Literal) => {
  // PostCSS omits the stylesheet's byte order mark when its root is in a document.
  const bom = literal.body.slice(firstOffset, Number(root.source?.input.hasBOM ?? false));
  return bom + root.toString(inner.stringify);
};

const appendBlock = (
  document: Document,
  inner: StylesheetSyntax,
  positions: ReturnType<typeof blockPositions>,
) => {
  const { literal } = positions;
  const root = parseBlock(inner, positions);
  document.append(root);
  const baseline = stringifyBlock(root, inner, literal);
  root.raws.angularLiteral = { ...literal, baseline };
  const block = { ...positions, baseline, root };
  root.walk((node) => relocate(node, block, positions.input));
  // Root-level rules inspect the decoded sheet.
  relocate(root, block, positions.local);
};

const parseDocument = (
  inner: StylesheetSyntax,
  source: string,
  options: Pick<postcss.ProcessOptions, 'from'>,
) => {
  const input = new postcss.Input(source, { from: options.from, map: false });
  input.css = source;
  input.document = source;
  const document = postcss.document();
  document.source = {
    end: hostPosition(input, source.length),
    input,
    start: hostPosition(input, firstOffset),
  };
  document.raws.source = source;
  for (const span of styleLiterals(source)) {
    appendBlock(document, inner, blockPositions(readLiteral(source, span), input));
  }
  return document;
};

const fixedBody = (fixed: string, literal: ParsedLiteral, document: Document) => {
  if (fixed === literal.baseline) {
    return literal.raw;
  }
  if (literal.baseline !== literal.body) {
    const message = 'Cannot safely rewrite a stylesheet that does not round-trip';
    throw document.source?.input.error(message, literal.start) ?? new Error(message);
  }
  return encodeBody(fixed, literal);
};

const stringifyDocument = (node: Document, builder: Builder, inner: StylesheetSyntax) => {
  const { source }: { source: string } = node.raws;
  let cursor = firstOffset;
  for (const root of node.nodes) {
    const literal: ParsedLiteral = root.raws.angularLiteral;
    builder(source.slice(cursor, literal.start));
    builder(fixedBody(stringifyBlock(root, inner, literal), literal, node));
    cursor = literal.end;
  }
  builder(source.slice(cursor));
};

export const angularSyntax = (
  inner: StylesheetSyntax,
  language: StylesheetLanguage,
): AngularSyntax => ({
  language,
  parse: (text, options = {}) => parseDocument(inner, String(text), options),
  stringify(node, builder) {
    if (node.type === 'document') {
      return stringifyDocument(node, builder, inner);
    }
    const fragment = node.source && fragments.get(node.source);
    if (!fragment) {
      return inner.stringify(node, builder);
    }
    return builder(encodeRange(node.toString(inner.stringify), fragment.literal, fragment), node);
  },
});
