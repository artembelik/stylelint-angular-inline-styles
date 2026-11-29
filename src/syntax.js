import { encodeBody, encodeRange, readLiteral } from './literal.js';
import postcss from 'postcss';
import { styleLiterals } from './components.js';

const fragments = new WeakMap();
const firstOffset = 0;
const codeUnit = 1;

const hostPosition = (input, offset) => {
  const { line, col: column } = input.fromOffset(offset);
  return { column, line, offset };
};

// Word and index refer to the decoded CSS. Explicit line and column refer to TypeScript.
const mapEscapedPositions = (node, { end, start }, { literal, positionAt }) => {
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

const blockPositions = (literal, input) => {
  const { body, offsets, start } = literal;
  const local = new postcss.Input(body, { document: input.document, from: input.file, map: false });
  const absolute = (index) => {
    if (offsets) {
      return start + offsets[Math.max(firstOffset, Math.min(index, body.length))];
    }
    return start + index;
  };
  // PostCSS removes a leading byte order mark before parsing.
  const indexAt = (pos) => Number(local.hasBOM) + local.fromLineAndColumn(pos.line, pos.column);
  return {
    absolute,
    indexAt,
    input,
    literal,
    local,
    positionAt: (index) => hostPosition(input, absolute(index)),
  };
};

const parseBlock = (inner, { absolute, indexAt, input, literal }) => {
  try {
    return inner.parse(literal.body, { from: input.file, map: false });
  } catch (error) {
    if (error.name !== 'CssSyntaxError' || !error.line) {
      throw error;
    }
    const begin = absolute(indexAt(error));
    if (!error.endLine) {
      throw input.error(error.reason, begin);
    }
    const end = absolute(indexAt({ column: error.endColumn, line: error.endLine }));
    throw input.error(error.reason, { offset: begin }, { offset: end });
  }
};

const appendsSemicolon = (node) =>
  (node.type === 'decl' || (node.type === 'atrule' && !node.nodes)) &&
  (node.parent.raws.semicolon || node.parent.last !== node);

const mapFragment = (node, { end, start }, { absolute, baseline, literal, root }) => {
  const { source } = node;
  if (baseline === literal.body && node !== root) {
    const semicolon = appendsSemicolon(node);
    if (!semicolon || literal.body[end - codeUnit] === ';') {
      source.end.offset = absolute(end);
      fragments.set(source, { end: end - Number(Boolean(semicolon)), literal, start });
      return;
    }
  }
  // A synthetic semicolon in the serialized CSS makes a fragment edit unsafe.
  delete source.end.offset;
};

const mapEnd = (node, { original, start }, block) => {
  if (!original.end) {
    return block.literal.body.length;
  }
  const last = Math.min(block.indexAt(original.end), block.literal.body.length);
  const end = Math.min(last + codeUnit, block.literal.body.length);
  let offset = block.absolute(end);
  if (last < block.literal.body.length) {
    offset -= codeUnit;
  }
  node.source.end = hostPosition(block.input, offset);
  mapFragment(node, { end, start }, block);
  return end;
};

const relocateSource = (node, original, block) => {
  const start = block.indexAt(original.start);
  node.source = { ...original, input: block.input, start: block.positionAt(start) };
  if (node === block.root) {
    // Root-level rules inspect the decoded sheet.
    node.source.input = block.local;
  }
  const end = mapEnd(node, { original, start }, block);
  if (block.literal.offsets) {
    mapEscapedPositions(node, { end, start }, block);
  }
};

const relocate = (node, block) => {
  if (node.type === 'decl' && typeof node.raws.stylusBetween !== 'undefined') {
    node.raws.between = node.raws.stylusBetween;
  }
  if (node.source?.start) {
    relocateSource(node, node.source, block);
  }
};

const stringifyBlock = (root, inner, literal) => {
  // PostCSS omits the stylesheet's byte order mark when its root is in a document.
  const bom = literal.body.slice(firstOffset, Number(root.source.input.hasBOM));
  return bom + root.toString(inner.stringify);
};

const appendBlock = (document, inner, literal) => {
  const positions = blockPositions(literal, document.source.input);
  const root = parseBlock(inner, positions);
  document.append(root);
  const baseline = stringifyBlock(root, inner, literal);
  root.raws.angularLiteral = { ...literal, baseline };
  const block = { ...positions, baseline, root };
  root.walk((node) => relocate(node, block));
  relocate(root, block);
};

const parseDocument = (inner, text, options) => {
  const source = String(text);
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
  for (const span of styleLiterals(source, input)) {
    appendBlock(document, inner, readLiteral(source, span));
  }
  return document;
};

const fixedBody = (fixed, literal, document) => {
  if (fixed === literal.baseline) {
    return literal.raw;
  }
  if (literal.baseline !== literal.body) {
    throw document.source.input.error(
      'Cannot safely rewrite a stylesheet that does not round-trip',
      literal.start,
    );
  }
  return encodeBody(fixed, literal);
};

const stringifyDocument = (node, builder, inner) => {
  const { source } = node.raws;
  let cursor = firstOffset;
  for (const root of node.nodes) {
    const literal = root.raws.angularLiteral;
    builder(source.slice(cursor, literal.start));
    builder(fixedBody(stringifyBlock(root, inner, literal), literal, node));
    cursor = literal.end;
  }
  builder(source.slice(cursor));
};

const writeFragment = (fixed, builder, { end, literal, node, start }) => {
  builder(encodeRange(fixed, literal, { end, start }), node);
};

export const angularSyntax = (inner, language) => ({
  language,
  parse: (text, options = {}) => parseDocument(inner, text, options),
  stringify(node, builder) {
    if (node.type === 'document') {
      return stringifyDocument(node, builder, inner);
    }
    const fragment = fragments.get(node.source);
    if (!fragment) {
      return inner.stringify(node, builder);
    }
    return writeFragment(node.toString(inner.stringify), builder, { ...fragment, node });
  },
});
