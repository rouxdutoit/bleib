declare module '*.css' {
  const css: string;
  export default css;
}
declare module '*.svg' {
  const svg: string;
  export default svg;
}
declare const FIXTURE_ORIGIN: string;
// Defined only by build.mjs; read it through desktop-build.ts.
declare const DESKTOP_OWNER: boolean | undefined;
declare module '*.woff2' {
  const font: Uint8Array<ArrayBuffer>;
  export default font;
}
