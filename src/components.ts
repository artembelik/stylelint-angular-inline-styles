import ts from 'typescript';

import { matchesLiteralValue } from './literal.ts';

const delimiterWidth = 1;
const tokenStep = 1;

const collectComponentNames = (bindings: ts.NamedImports, names: Set<string>) => {
  for (const specifier of bindings.elements) {
    if (!specifier.isTypeOnly && (specifier.propertyName ?? specifier.name).text === 'Component') {
      names.add(specifier.name.text);
    }
  }
};

const componentImports = (file: ts.SourceFile) => {
  const names = new Set<string>();
  const namespaces = new Set<string>();
  for (const statement of file.statements.filter(ts.isImportDeclaration)) {
    const bindings = statement.importClause?.namedBindings;
    if (
      ts.isStringLiteralLike(statement.moduleSpecifier) &&
      statement.moduleSpecifier.text === '@angular/core' &&
      bindings &&
      !statement.importClause.isTypeOnly
    ) {
      if (ts.isNamespaceImport(bindings)) {
        namespaces.add(bindings.name.text);
      } else {
        collectComponentNames(bindings, names);
      }
    }
  }
  return { names, namespaces };
};

const isComponent = (
  callee: ts.Expression,
  { names, namespaces }: ReturnType<typeof componentImports>,
) => {
  if (ts.isIdentifier(callee)) {
    return names.has(callee.text);
  }
  return (
    ts.isPropertyAccessExpression(callee) &&
    ts.isIdentifier(callee.expression) &&
    namespaces.has(callee.expression.text) &&
    callee.name.text === 'Component'
  );
};

const unwrap = (node: ts.Expression) => {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
};

const isStylesProperty = (prop: ts.Node): prop is ts.PropertyAssignment => {
  if (!ts.isPropertyAssignment(prop)) {
    return false;
  }
  if (ts.isComputedPropertyName(prop.name)) {
    return ts.isStringLiteralLike(prop.name.expression) && prop.name.expression.text === 'styles';
  }
  return prop.name.text === 'styles';
};

const listTokens = (children: readonly ts.Node[], file: ts.SourceFile) =>
  children.find((child) => child.kind === ts.SyntaxKind.SyntaxList)?.getChildren(file) ?? [];

const isArrayBoundary = (node?: ts.Node) => !node || node.kind === ts.SyntaxKind.CommaToken;

const separatedElements = function* separatedElements(
  elements: Iterator<ts.Expression, undefined>,
  tokens: readonly ts.Node[],
  closed: boolean,
) {
  for (const [index, token] of tokens.entries()) {
    if (!isArrayBoundary(token)) {
      const element = elements.next().value;
      const endsAtBoundary = isArrayBoundary(tokens[index + tokenStep]);
      // Stop if recovery crossed into other metadata. Only a closed array can resync after a missing comma.
      if (token !== element || (!closed && !endsAtBoundary)) {
        return;
      }
      if (endsAtBoundary && isArrayBoundary(tokens[index - tokenStep])) {
        yield element;
      }
    }
  }
};

const arrayElements = (value: ts.ArrayLiteralExpression, file: ts.SourceFile) => {
  const children = value.getChildren(file);
  const closed = children.some((child) => child.kind === ts.SyntaxKind.CloseBracketToken);
  return separatedElements(value.elements.values(), listTokens(children, file), closed);
};

const propertyLiterals = function* propertyLiterals(
  prop: ts.PropertyAssignment,
  file: ts.SourceFile,
) {
  const value = unwrap(prop.initializer);
  const inArray = ts.isArrayLiteralExpression(value);
  let elements: Iterable<ts.Expression> = [value];
  if (inArray) {
    elements = arrayElements(value, file);
  }
  for (const element of elements) {
    const literal = unwrap(element);
    if (ts.isStringLiteralLike(literal)) {
      yield { inArray, literal };
    }
  }
};

const metadataLiterals = function* metadataLiterals(
  metadata: ts.ObjectLiteralExpression,
  file: ts.SourceFile,
) {
  const children = listTokens(metadata.getChildren(file), file);
  for (const [index, property] of children.entries()) {
    // A quoted metadata key can be recovered as the value of the preceding property.
    if (
      isStylesProperty(property) &&
      children[index + tokenStep]?.kind !== ts.SyntaxKind.ColonToken
    ) {
      yield* propertyLiterals(property, file);
    }
  }
};

const componentLiterals = function* componentLiterals(
  statement: ts.ClassDeclaration,
  imports: ReturnType<typeof componentImports>,
  file: ts.SourceFile,
) {
  for (const { expression: call } of ts.getDecorators(statement) ?? []) {
    if (ts.isCallExpression(call) && isComponent(call.expression, imports)) {
      const [argument] = call.arguments;
      const metadata = argument && unwrap(argument);
      if (metadata && ts.isObjectLiteralExpression(metadata)) {
        yield* metadataLiterals(metadata, file);
      }
    }
  }
};

const fileLiterals = function* fileLiterals(file: ts.SourceFile) {
  const imports = componentImports(file);
  if (imports.names.size || imports.namespaces.size) {
    for (const statement of file.statements.filter(ts.isClassDeclaration)) {
      yield* componentLiterals(statement, imports, file);
    }
  }
};

const isValidStyleLiteral = (literal: ts.StringLiteralLike, file: ts.SourceFile) => {
  if (literal.isUnterminated) {
    return false;
  }
  const spelling = literal.getText(file);
  return !spelling.includes('\\') || matchesLiteralValue(spelling, literal.text);
};

export const styleLiterals = function* styleLiterals(source: string) {
  if (!source.includes('\\') && (!source.includes('styles') || !source.includes('@angular/core'))) {
    return;
  }
  const file = ts.createSourceFile(
    'component.ts',
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  for (const { inArray, literal } of fileLiterals(file)) {
    if (isValidStyleLiteral(literal, file)) {
      yield {
        end: literal.end - delimiterWidth,
        inArray,
        start: literal.getStart(file) + delimiterWidth,
        value: literal.text,
      };
    }
  }
};
