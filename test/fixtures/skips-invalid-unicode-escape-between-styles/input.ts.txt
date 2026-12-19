import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: ['p {}',
    'a { color: #aaaaaa }',
    `/* \u{110000} */ b { color: #bbbbbb }`,
    `c { \u0063olor: #cccccc }`,
  ],
})
export class Example {}
