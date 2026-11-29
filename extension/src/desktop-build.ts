// True only in the desktop owner build (build.mjs defines DESKTOP_OWNER when BLEIB_DESKTOP_OWNER is set). esbuild
// folds it, so the store bundles drop the desktop-only lines and branches it guards (promise audit P49).
export const desktopBuild: boolean = typeof DESKTOP_OWNER !== 'undefined' && DESKTOP_OWNER;
