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

export const componentWithMedia = (quote: string, beforeMedia = '') =>
  component(
    `${quote}a { color: red; }\\n\\nb { color: blue; }${beforeMedia}@media print { p { color: black; } }${quote}`,
  );
