import { Component } from '@angular/core';

@Component({
  selector: '',
  template: '',
  styles: `
    :host {
      /* stylelint-disable-next-line color-hex-length -- Matches the design token. */
      color: #ffffff;
      /* stylelint-disable-next-line color-hex-length -- Matches the design token. */
      background-color: #fff;
      /* stylelint-disable-next-line declaration-no-important -- Overrides a theme. */
      opacity: 1 !important;
      /* stylelint-disable-next-line color-hex-length */
      border-color: #ffffff;
      /* stylelint-disable-next-line -- Matches the design token. */
      outline-color: #ffffff;
    }
  `,
})
export class Example {}
