import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: `
    :host {
      /* stylelint-disable */
      color: #aaaaaa !important;
      /* stylelint-enable */
      outline-color: #bbbbbb;
      /* stylelint-disable-next-line color-hex-length */
      color: #cccccc !important;
      border-color: #dddddd;
    }
  `,
})
export class Example {}
