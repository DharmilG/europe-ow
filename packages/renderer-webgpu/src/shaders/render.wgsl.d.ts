// Wildcard module declaration for WGSL shader sources.
// esbuild bundles `*.wgsl` imports as text (loader in apps/web/build.mjs);
// this declaration gives TS the same view. Do not add runtime code here.
declare module '*.wgsl' {
  const source: string;
  export default source;
}
