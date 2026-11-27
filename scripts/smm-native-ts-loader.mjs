/** Optional test-only fallback for Node 22 when tsx is unavailable.
 * TypeScript app production continues to use Next.js/TS bundler resolution.
 */
import { registerHooks } from "node:module"
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context) }
    catch (err) {
      if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier) && err?.code === "ERR_MODULE_NOT_FOUND") {
        return nextResolve(`${specifier}.ts`, context)
      }
      throw err
    }
  },
})
