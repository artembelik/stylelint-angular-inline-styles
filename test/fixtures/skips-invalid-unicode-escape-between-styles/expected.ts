import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: ['p {}',
    'a { color: #aaa }',
    `/* \u{110000} */ b { color: #bbbbbb }`,
    `c { \u0063olor: #ccc }`,
  ],
})
export class Example {}
