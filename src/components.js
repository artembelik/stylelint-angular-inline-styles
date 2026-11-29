import ts from 'typescript';

const delimiterWidth = 1;

const collectComponentNames = (bindings, names) => {
  for (const specifier of bindings.elements) {
    if (!specifier.isTypeOnly && (specifier.propertyName ?? specifier.name).text === 'Component') {
      names.add(specifier.name.text);
    }
  }
};

const componentImports = (file) => {
  const names = new Set();
  const namespaces = new Set();
  for (const statement of file.statements.filter(ts.isImportDeclaration)) {
    const bindings = statement.importClause?.namedBindings;
    if (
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

const isComponent = (callee, { names, namespaces }) => {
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

const unwrap = (node) => {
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

const isStylesProperty = (prop) => {
  if (!ts.isPropertyAssignment(prop)) {
    return false;
  }
  if (ts.isComputedPropertyName(prop.name)) {
    return ts.isStringLiteralLike(prop.name.expression) && prop.name.expression.text === 'styles';
  }
  return prop.name.text === 'styles';
};

const propertyLiterals = function* propertyLiterals(prop) {
  const value = unwrap(prop.initializer);
  if (ts.isArrayLiteralExpression(value)) {
    for (const element of value.elements) {
      const literal = unwrap(element);
      if (ts.isStringLiteralLike(literal)) {
        yield literal;
      }
    }
  } else if (ts.isStringLiteralLike(value)) {
    yield value;
  }
};

const componentLiterals = function* componentLiterals(statement, imports) {
  for (const { expression: call } of ts.getDecorators(statement) ?? []) {
    if (
      ts.isCallExpression(call) &&
      isComponent(call.expression, imports) &&
      call.arguments.length
    ) {
      const [argument] = call.arguments;
      const metadata = unwrap(argument);
      if (ts.isObjectLiteralExpression(metadata)) {
        for (const property of metadata.properties.filter(isStylesProperty)) {
          yield* propertyLiterals(property);
        }
      }
    }
  }
};

const literalSpan = (literal, file, input) => {
  const [problem] = file.parseDiagnostics;
  if (problem) {
    const fileStart = 0;
    throw input.error(
      ts.flattenDiagnosticMessageText(problem.messageText, '\n'),
      problem.start ?? fileStart,
    );
  }
  return {
    end: literal.end - delimiterWidth,
    start: literal.getStart(file) + delimiterWidth,
    value: literal.text,
  };
};

export const styleLiterals = function* styleLiterals(source, input) {
  if (!source.includes('\\') && (!source.includes('styles') || !source.includes('@angular/core'))) {
    return;
  }
  const file = ts.createSourceFile(
    input.from,
    source,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  const imports = componentImports(file);
  if (imports.names.size || imports.namespaces.size) {
    for (const statement of file.statements.filter(ts.isClassDeclaration)) {
      for (const literal of componentLiterals(statement, imports)) {
        yield literalSpan(literal, file, input);
      }
    }
  }
};
