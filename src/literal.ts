import ts from 'typescript';

export type Literal = LiteralSpan & {
  body: string;
  delimiter: string;
  offsets?: number[];
  raw: string;
};
export type OffsetRange = { end: number; start: number };
type LiteralSpan = OffsetRange & { value: string };
type MappedRange = OffsetRange & { rawIndex: (index: number) => number };

const startOfString = 0;
const codeUnit = 1;
const surrogatePairLength = 2;
const lastIndex = -1;

const characterAt = (text: string, index: number) => {
  const character = text[index];
  if (!character) {
    throw new RangeError(`Invalid string offset ${index}`);
  }
  return character;
};

const newlineWidth = (raw: string, start: number) => {
  if (raw.startsWith('\r\n', start)) {
    return '\r\n'.length;
  }
  return codeUnit;
};

const readUnicode = (raw: string, digits: number) => {
  if (raw[digits] === '{') {
    const end = raw.indexOf('}', digits + codeUnit);
    if (end < startOfString) {
      throw new Error('Invalid Unicode escape');
    }
    const radix = 16;
    const point = Number.parseInt(raw.slice(digits + codeUnit, end), radix);
    return { end: end + codeUnit, units: String.fromCodePoint(point).length };
  }
  const unicodeDigits = 4;
  return { end: digits + unicodeDigits, units: codeUnit };
};

const readEscape = (raw: string, start: number) => {
  const marker = characterAt(raw, start);
  const digits = start + codeUnit;
  if ('\r\n\u2028\u2029'.includes(marker)) {
    return { end: start + newlineWidth(raw, start), units: 0 };
  }
  if (marker === 'x') {
    const hexDigits = 2;
    return { end: digits + hexDigits, units: codeUnit };
  }
  if (marker === 'u') {
    return readUnicode(raw, digits);
  }
  return { end: digits, units: codeUnit };
};

const appendOffsets = (
  offsets: number[],
  start: number,
  { end, units }: ReturnType<typeof readEscape>,
) => {
  if (units === surrogatePairLength) {
    offsets.push(start);
  }
  if (units) {
    offsets.push(end);
  } else {
    offsets[offsets.length - codeUnit] = end;
  }
  return end;
};

// Map decoded UTF-16 boundaries back to the spelling of a TypeScript string.
const boundaries = (raw: string, value: string) => {
  const offsets = [startOfString];
  let index = startOfString;
  while (index < raw.length) {
    if (raw[index] === '\\') {
      index = appendOffsets(offsets, index, readEscape(raw, index + codeUnit));
    } else {
      index += newlineWidth(raw, index);
      offsets.push(index);
    }
  }
  if (offsets.length !== value.length + codeUnit) {
    throw new Error('Unsupported TypeScript escape sequence');
  }
  return offsets;
};

export const readLiteral = (source: string, literal: LiteralSpan): Literal => {
  const raw = source.slice(literal.start, literal.end);
  const delimiter = characterAt(source, literal.start - codeUnit);
  if (raw.includes('\\')) {
    return {
      ...literal,
      body: literal.value,
      delimiter,
      offsets: boundaries(raw, literal.value),
      raw,
    };
  }
  // Unescaped template literals retain their original line endings.
  return { ...literal, body: raw, delimiter, raw };
};

const escapeText = (text: string, literal: Literal) => {
  const quote = literal.delimiter;
  let encoded = text.replaceAll('\\', '\\\\').replaceAll(quote, `\\${quote}`);
  if (quote === '`') {
    encoded = encoded.replaceAll('${', '\\${');
    if (literal.offsets) {
      encoded = encoded.replaceAll('\r', '\\r');
    }
    return encoded;
  }
  return encoded.replaceAll('\r', '\\r').replaceAll('\n', '\\n');
};

const unchangedEnds = (body: string, fixed: string) => {
  const limit = Math.min(body.length, fixed.length);
  let left = startOfString;
  let right = startOfString;
  while (left < limit && body[left] === fixed[left]) {
    left += codeUnit;
  }
  while (right < limit - left && body.at(lastIndex - right) === fixed.at(lastIndex - right)) {
    right += codeUnit;
  }
  return { left, right };
};

export const matchesLiteralValue = (source: string, expected: string) => {
  let valid = true;
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    source,
    () => {
      valid = false;
    },
  );
  const token = scanner.scan();
  if (token === ts.SyntaxKind.NoSubstitutionTemplateLiteral && source.includes('\\')) {
    // The initial scan allows tagged-template escapes. Component styles are untagged.
    scanner.reScanTemplateToken(false);
  }
  return (
    valid &&
    (token === ts.SyntaxKind.StringLiteral ||
      token === ts.SyntaxKind.NoSubstitutionTemplateLiteral) &&
    !scanner.isUnterminated() &&
    scanner.getTokenEnd() === source.length &&
    scanner.getTokenValue() === expected
  );
};

const editedSpelling = (fixed: string, literal: Literal, { end, rawIndex, start }: MappedRange) => {
  const { left, right } = unchangedEnds(literal.body.slice(start, end), fixed);
  return (
    literal.raw.slice(rawIndex(start), rawIndex(start + left)) +
    escapeText(fixed.slice(left, fixed.length - right), literal) +
    literal.raw.slice(rawIndex(end - right), rawIndex(end))
  );
};

const editedValue = (literal: Literal, fixed: string, { end, start }: OffsetRange) => {
  const value = literal.body.slice(startOfString, start) + fixed + literal.body.slice(end);
  if (!literal.offsets && literal.delimiter === '`') {
    return value.replace(/\r\n?/gu, '\n');
  }
  return value;
};

const spellingCheck = (fixed: string, literal: Literal, { end, rawIndex, start }: MappedRange) => {
  const before = literal.delimiter + literal.raw.slice(startOfString, rawIndex(start));
  const after = literal.raw.slice(rawIndex(end)) + literal.delimiter;
  const expected = editedValue(literal, fixed, { end, start });
  return (encoded: string) => matchesLiteralValue(before + encoded + after, expected);
};

export const rawOffset = (literal: Literal, index: number) => {
  if (!literal.offsets) {
    return index;
  }
  const offset = literal.offsets[index];
  if (typeof offset !== 'number') {
    throw new RangeError(`Invalid decoded string offset ${index}`);
  }
  return offset;
};

export const encodeRange = (fixed: string, literal: Literal, { end, start }: OffsetRange) => {
  const rawIndex = (index: number) => rawOffset(literal, index);
  const accepts = spellingCheck(fixed, literal, { end, rawIndex, start });
  const edited = editedSpelling(fixed, literal, { end, rawIndex, start });
  if (accepts(edited)) {
    return edited;
  }
  // An edit can form a new escape or a template substitution at either boundary.
  const encoded = escapeText(fixed, literal);
  if (accepts(encoded)) {
    return encoded;
  }
  throw new Error('Cannot represent the fixed stylesheet as a TypeScript string');
};

export const encodeBody = (fixed: string, literal: Literal) => {
  // A leading line continuation is outside the range of decoded characters.
  const firstCharacter = rawOffset(literal, startOfString);
  return (
    literal.raw.slice(startOfString, firstCharacter) +
    encodeRange(fixed, literal, { end: literal.body.length, start: startOfString })
  );
};
