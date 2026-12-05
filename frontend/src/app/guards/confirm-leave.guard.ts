import { CanDeactivateFn } from '@angular/router';

/** A page with unsaved work implements this to be asked before the router leaves it. */
export interface ConfirmLeave {
  confirmLeave(): boolean | Promise<boolean>;
}

/** Lets a page with unsaved changes (e.g. the workout builder) confirm before navigating away. */
export const confirmLeaveGuard: CanDeactivateFn<ConfirmLeave> = (component) =>
  component?.confirmLeave ? component.confirmLeave() : true;
