const base = new URL("../sources/rozana/", import.meta.url);
export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/lib/")) return next(new URL(`${specifier.slice(6)}.js`, base).href, context);
  return next(specifier, context);
}
