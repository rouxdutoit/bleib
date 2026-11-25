declare module '*.css' {
  const css: string;
  export default css;
}
declare const FIXTURE_ORIGIN: string;
declare module '*.woff2' {
  const font: Uint8Array<ArrayBuffer>;
  export default font;
}
