import postcss, { type Input } from 'postcss';

// PostCSS counts LF only. Index lone CRs as LF without changing any source offsets.
export const linePositions = (input: Input) => {
  if (!/\r(?!\n)/u.test(input.css)) {
    return input;
  }
  const lines = new postcss.Input('', { map: false });
  lines.css = input.css.replaceAll(/\r(?!\n)/gu, '\n');
  return lines;
};

export const hostInput = (source: string, from?: string) => {
  const input = new postcss.Input(source, { from, map: false });
  input.css = source;
  input.document = source;
  const lines = linePositions(input);
  if (lines !== input) {
    input.fromOffset = lines.fromOffset.bind(lines);
    input.fromLineAndColumn = lines.fromLineAndColumn.bind(lines);
  }
  return input;
};

export const hostPosition = (input: Input, offset: number) => {
  const position = input.fromOffset(offset);
  if (!position) {
    throw new RangeError(`Invalid source offset ${offset}`);
  }
  const { col: column, line } = position;
  return { column, line, offset };
};
