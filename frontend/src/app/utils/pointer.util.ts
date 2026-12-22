/** The main pointer is a finger: hints say "tap" instead of "point at". */
export function isTouchScreen(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}
