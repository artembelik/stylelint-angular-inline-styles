import type { Input } from 'postcss';
import type { Options } from 'prettier';

import { resolve } from 'node:path';

const fileOptions = { ignorePath: '.prettierignore', resolveConfig: false };

const loadPrettier = async () => {
  try {
    return await import('prettier');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND') {
      throw new Error(
        'Install Prettier to format Angular inline styles (npm install -D prettier@^3.2.5).',
        { cause: error },
      );
    }
    throw error;
  }
};

const lineEnding = (source: string) => {
  const [newline] = source.match(/\r\n?|\n/u) ?? [];
  if (newline === '\r\n') {
    return 'crlf';
  }
  if (newline === '\r') {
    return 'cr';
  }
  return 'lf';
};

// Pragmas belong to the component file, outside the embedded stylesheet.
const skipByPragma = async (source: string, { checkIgnorePragma, requirePragma }: Options) => {
  if (!requirePragma && !checkIgnorePragma) {
    return false;
  }
  const { parsers } = await import('prettier/plugins/typescript');
  const parser = parsers.typescript;
  return (
    (requirePragma && parser.hasPragma?.(source) === false) ||
    (checkIgnorePragma && parser.hasIgnorePragma?.(source))
  );
};

export const configuration = async ({ css, file: filepath }: Input) => {
  const prettier = await loadPrettier();
  if (filepath && (await prettier.getFileInfo(filepath, fileOptions)).ignored) {
    return null;
  }
  const file = filepath ?? resolve('component.ts');
  const options = {
    ...(await prettier.resolveConfig(file, { editorconfig: true, useCache: false })),
    filepath: file,
  };
  if (await skipByPragma(css, options)) {
    return null;
  }
  if (options.endOfLine === 'auto') {
    // A one-line literal has no newline to infer from. Use the complete TypeScript file.
    options.endOfLine = lineEnding(css);
  }
  return { options, prettier };
};

export type Configuration = NonNullable<Awaited<ReturnType<typeof configuration>>>;
