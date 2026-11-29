import ts from 'typescript';

const startOfString = 0;
const codeUnit = 1;
const surrogatePairLength = 2;
const lastIndex = -1;

const newlineWidth = (raw, start) => {
  if (raw.startsWith('\r\n', start)) {
    return '\r\n'.length;
  }
  return codeUnit;
};

const readUnicode = (raw, digits) => {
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

const readEscape = (raw, start) => {
  const marker = raw[start];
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

const appendOffsets = (offsets, { end, units }) => {
  if (units === surrogatePairLength) {
    offsets.push(offsets.at(lastIndex));
  }
  if (units) {
    offsets.push(end);
  } else {
    offsets[offsets.length - codeUnit] = end;
  }
};

// Map decoded UTF-16 boundaries back to the spelling of a TypeScript string.
const boundaries = (raw, value) => {
  const offsets = [startOfString];
  while (offsets.at(lastIndex) < raw.length) {
    const index = offsets.at(lastIndex);
    if (raw[index] === '\\') {
      appendOffsets(offsets, readEscape(raw, index + codeUnit));
    } else {
      offsets.push(index + newlineWidth(raw, index));
    }
  }
  if (offsets.length !== value.length + codeUnit) {
    throw new Error('Unsupported TypeScript escape sequence');
  }
  return offsets;
};

export const readLiteral = (source, literal) => {
  const raw = source.slice(literal.start, literal.end);
  const delimiter = source[literal.start - codeUnit];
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

const escapeText = (text, literal) => {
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

const unchangedEnds = (body, fixed) => {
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

const roundTrips = (source, expected) => {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.Standard,
    source,
  );
  const token = scanner.scan();
  return (
    (token === ts.SyntaxKind.StringLiteral ||
      token === ts.SyntaxKind.NoSubstitutionTemplateLiteral) &&
    !scanner.isUnterminated() &&
    scanner.getTextPos() === source.length &&
    scanner.getTokenValue() === expected
  );
};

const editedSpelling = (fixed, literal, { end, rawIndex, start }) => {
  const { left, right } = unchangedEnds(literal.body.slice(start, end), fixed);
  return (
    literal.raw.slice(rawIndex(start), rawIndex(start + left)) +
    escapeText(fixed.slice(left, fixed.length - right), literal) +
    literal.raw.slice(rawIndex(end - right), rawIndex(end))
  );
};

const editedValue = (literal, fixed, { end, start }) => {
  const value = literal.body.slice(startOfString, start) + fixed + literal.body.slice(end);
  if (!literal.offsets && literal.delimiter === '`') {
    return value.replace(/\r\n?/gu, '\n');
  }
  return value;
};

const spellingCheck = (fixed, literal, { end, rawIndex, start }) => {
  const before = literal.delimiter + literal.raw.slice(startOfString, rawIndex(start));
  const after = literal.raw.slice(rawIndex(end)) + literal.delimiter;
  const expected = editedValue(literal, fixed, { end, start });
  return (encoded) => roundTrips(before + encoded + after, expected);
};

export const encodeRange = (fixed, literal, { start, end }) => {
  const rawIndex = (index) => literal.offsets?.[index] ?? index;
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

export const encodeBody = (fixed, literal) => {
  // A leading line continuation is outside the range of decoded characters.
  const firstCharacter = literal.offsets?.[startOfString] ?? startOfString;
  return (
    literal.raw.slice(startOfString, firstCharacter) +
    encodeRange(fixed, literal, { end: literal.body.length, start: startOfString })
  );
};
