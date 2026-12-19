import { Component } from '@angular/core';

const inlineStyles = 'p { color: #aaaaaa; }';

@Component({
  selector: '',
  template: '',
  styles: [
    ':host { color: #ffffff; }',
    inlineStyles,
    'span { color: #bbbbbb; }',
  ],
})
export class Example {}
