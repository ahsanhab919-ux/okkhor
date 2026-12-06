/**
 * Next.js server bootstrap — a thin runtime dispatcher.
 *
 * Next.js compiles this hook for **both** the Node.js and the edge runtime. The background work it
 * starts (recurring jobs, the scheduler leader lock, the outbox relay) is Node-only: its graph
 * reaches `pg` and `redis`, which pull bare Node builtins (`fs`, `net`, `stream`) the edge bundle
 * cannot resolve.
 *
 * The **literal** `process.env.NEXT_RUNTIME === "nodejs"` guard is what keeps that graph out of the
 * edge compilation. Next.js substitutes `NEXT_RUNTIME` per compilation, so the edge build folds this
 * branch to `false` and drops the dynamic import before webpack ever tries to resolve it. The
 * condition must stay a direct literal comparison on `process.env.NEXT_RUNTIME` — assigning it to a
 * variable first defeats the constant folding and the edge build fails at module resolution. Keep
 * the real work in `instrumentation.node.ts`.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { registerNode } = await import("./instrumentation.node");

    await registerNode();
  }
}
