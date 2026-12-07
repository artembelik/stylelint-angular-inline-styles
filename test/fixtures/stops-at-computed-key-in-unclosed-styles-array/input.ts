import { Component } from '@angular/core';

@Component({
  selector: '',
  styles: ['a { color: #aaaaaa }',
  ['template']: 'b { color: #bbbbbb }',
  other: 'c { color: #cccccc }',
})
export class Example {}

@Component({
  selector: '',
  template: '',
  styles: 'd { color: #dddddd }',
})
export class SecondExample {}
