export const component = (styles: string, newline = '\n') =>
  [
    "import { Component } from '@angular/core';",
    '',
    '@Component({',
    "  selector: '',",
    "  template: '',",
    `  styles: ${styles},`,
    '})',
    'export class Example {}',
    '',
  ].join(newline);

export const componentWithStyleArray = (literal: string) =>
  component(`['p {}', ${literal}]`, '\r\n');
