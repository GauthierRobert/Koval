/**
 * The bench's loading screen while the WebGL prototype prepares a ride (`prepare`): paper, a
 * title, and a pencil line drawn across as the work goes. Plain DOM over the canvas; the real
 * game would show its own (with its words in the game's i18n files).
 */
export interface LoadingScreen {
  progress: (done: number, label: string) => void;
  close: () => void;
}

export function showLoading(parent: HTMLElement): LoadingScreen {
  const root = document.createElement('div');
  root.style.cssText = [
    'position:fixed',
    'inset:0',
    'z-index:10',
    'display:grid',
    'place-content:center',
    'gap:18px',
    'background:#f3ecdd',
    'color:#2a2622',
    'font:500 20px/1.3 Georgia,serif',
    'text-align:center',
  ].join(';');
  root.innerHTML = `
    <div style="font-size:30px;letter-spacing:.02em">Ride with grandma</div>
    <svg viewBox="0 0 320 24" width="min(70vw,420px)" height="34" aria-hidden="true">
      <path d="M4 14 C 60 10, 120 17, 180 12 S 280 15, 316 12" fill="none"
        stroke="#2a2622" stroke-opacity=".14" stroke-width="3" stroke-linecap="round"/>
      <path class="line" d="M4 14 C 60 10, 120 17, 180 12 S 280 15, 316 12" fill="none"
        stroke="#2a2622" stroke-width="3" stroke-linecap="round" pathLength="100"
        stroke-dasharray="100" stroke-dashoffset="100"
        style="transition:stroke-dashoffset .35s ease-out"/>
    </svg>
    <div class="label" style="font-size:16px;opacity:.75" role="status" aria-live="polite"></div>`;
  parent.append(root);
  const line = root.querySelector<SVGPathElement>('.line')!;
  const label = root.querySelector<HTMLElement>('.label')!;
  return {
    progress: (done, text) => {
      line.style.strokeDashoffset = String(100 - Math.round(done * 100));
      label.textContent = text;
    },
    close: () => root.remove(),
  };
}
