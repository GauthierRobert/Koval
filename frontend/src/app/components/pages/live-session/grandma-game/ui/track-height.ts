/**
 * Keeps `target`'s height in the CSS variable `name` on `host`, and returns how to stop. On
 * phones the bottom dock takes a large, changing share of the screen, and the banners (toast,
 * attack, junction) sit just above it.
 */
export function trackHeight(
  target: HTMLElement | undefined,
  host: HTMLElement,
  name: string,
): () => void {
  if (!target || typeof ResizeObserver === 'undefined') return () => undefined;
  const observer = new ResizeObserver(([entry]) => {
    const height = Math.round(entry.target.getBoundingClientRect().height);
    host.style.setProperty(name, `${height}px`);
  });
  observer.observe(target);
  return () => observer.disconnect();
}
