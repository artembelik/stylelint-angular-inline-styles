import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: `
    :host {
      /* stylelint-disable */
      color: #aaaaaa !important;
      /* stylelint-enable */
      outline-color: #bbb;
      /* stylelint-disable-next-line color-hex-length */
      color: #cccccc !important;
      border-color: #ddd;
    }
  `,
})
export class Example {}
