/** How a ride is shown: on the grandma game or on the data screen. */
export type RideView = 'game' | 'data';

const VIEW_KEY = 'koval.liveSession.view';

/** The view picked on the last ride (the game by default). */
export function storedView(): RideView {
  return localStorage.getItem(VIEW_KEY) === 'data' ? 'data' : 'game';
}

export function storeView(view: RideView): void {
  localStorage.setItem(VIEW_KEY, view);
}
