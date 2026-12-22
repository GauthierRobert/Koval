/** WebGPU without a graphics card: headless Chromium has it on SwiftShader (the CPU). */
export const WEBGPU_ON_CPU = [
  '--enable-unsafe-webgpu',
  '--enable-unsafe-swiftshader',
  '--use-webgpu-adapter=swiftshader',
  '--enable-features=Vulkan',
];

/**
 * The same, with a canvas that really shows the picture. On Linux the page itself has to be drawn
 * by that same SwiftShader: without it Chromium finds no surface the page and WebGPU can share,
 * and the game's device is lost ("A valid external Instance reference no longer exists").
 */
export const WEBGPU_SHOWN =
  process.platform === 'linux'
    ? [...WEBGPU_ON_CPU, '--use-angle=swiftshader', '--use-vulkan=swiftshader']
    : WEBGPU_ON_CPU;
