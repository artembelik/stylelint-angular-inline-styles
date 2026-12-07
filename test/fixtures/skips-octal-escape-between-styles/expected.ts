import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: ['p {}',
    'a { color: #aaa }',
    `/* \01 */ b { color: #bbbbbb }`,
    `c { \u0063olor: #ccc }`,
  ],
})
export class Example {}
