import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: ['p {}',
    'a { color: #aaa }',
    "/* \xZZ */ b { color: #bbbbbb }",
    `c { \u0063olor: #ccc }`,
  ],
})
export class Example {}
