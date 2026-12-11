/** SVG files are imported as text (`loader` in angular.json): the sketch game's drawings. */
declare module '*.svg' {
  const text: string;
  export default text;
}
