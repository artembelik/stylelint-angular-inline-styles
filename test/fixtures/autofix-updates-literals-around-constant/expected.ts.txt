import { Component } from '@angular/core';

const inlineStyles = 'p { color: #aaaaaa; }';

@Component({
  selector: '',
  template: '',
  styles: [
    ':host { color: #fff; }',
    inlineStyles,
    'span { color: #bbb; }',
  ],
})
export class Example {}
