import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: ['a{color:#aaaaaa}' /* missing comma */ 'b{color:#bbbbbb}', 'c{color:#cccccc}'],
})
export class Example {}

@Component({
  selector: '',
  template: '',
  styles: 'd { color: #dddddd }',
})
export class SecondExample {}
