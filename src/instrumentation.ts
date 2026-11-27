/**
 * Edge-safe instrumentation hook.
 *
 * Production runs through the custom Node server (`server.ts`), which owns
 * startup of Node-only background workers after environment loading and
 * Next preparation. Keep this module free of Node-only imports so middleware
 * and Edge bundles cannot traverse cron, queue, or authentication modules.
 */
export async function register() {}
