/** Camera presets. Kept free of Three.js so the UI can import it without loading the 3D chunk. */
export type CameraMode = 'chase' | 'side' | 'moto' | 'drone' | 'front' | 'cinematic';
export const CAMERA_MODES: readonly CameraMode[] = [
  'chase',
  'side',
  'moto',
  'drone',
  'front',
  'cinematic',
];
