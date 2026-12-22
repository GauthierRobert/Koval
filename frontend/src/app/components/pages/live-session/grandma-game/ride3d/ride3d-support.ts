import { isMobile } from '../sketch/sketch-quality';

/** Graphics drawn by the processor: far too slow for a 3D landscape. */
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;

/**
 * Whether this browser can carry the 3D ride: WebGL 2 on a real graphics card, on a computer.
 * Phones keep the lighter painting. `?picture=3d` or `?picture=painting` in the address
 * decides instead.
 */
export function canRide3d(search = location.search): boolean {
  const asked = new URLSearchParams(search).get('picture');
  if (asked) return asked === '3d';
  return !isMobile() && typeof DecompressionStream !== 'undefined' && hasGraphicsCard();
}

function hasGraphicsCard(): boolean {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !SOFTWARE.test(name);
}
