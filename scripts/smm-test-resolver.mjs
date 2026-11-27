/** Node 22 test-only ESM resolver. Resolves extensionless TS *relative* imports
 * used by pure modules; does not alter Next.js, package imports or production code.
 */
export async function resolve(specifier, context, nextResolve) {
  if (context.parentURL?.endsWith(".ts") && /^\.{1,2}\//.test(specifier) &&
      !/\.[a-z0-9]+(?:[?#]|$)/i.test(specifier)) {
    return nextResolve(`${specifier}.ts`, context)
  }
  return nextResolve(specifier, context)
}
