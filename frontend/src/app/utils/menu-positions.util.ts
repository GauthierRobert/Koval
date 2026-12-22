import { ConnectedPosition } from '@angular/cdk/overlay';

/** Popup menus open under their button, right edges aligned, and flip above it near the bottom. */
export const MENU_BELOW_END: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 4 },
  { originX: 'end', originY: 'top', overlayX: 'end', overlayY: 'bottom', offsetY: -4 },
];
