# Reproduction: `astro:build:generated` no longer fires for pure-SSR builds in Astro 6

## Summary

`@inox-tools/sitemap-ext`'s SSR sitemap callback (`sitemap(async ({ addToSitemap }) => { ... })`)
silently stops adding URLs to the sitemap after upgrading **Astro 5 -> Astro 6**, but **only
for pure-SSR (`output: "server"`) projects that have zero prerendered pages.**

This repro contains two projects with **byte-for-byte identical source and config**.
The only difference is the Astro major version. Astro 5 produces the dynamic URLs in the
sitemap; Astro 6 does not.

## Result

| Project | Astro | Output mode | Prerendered pages | Dynamic URLs in `sitemap-0.xml` |
| --- | --- | --- | --- | --- |
| `astro5/` | 5.14.3 | `server` | none | `/posts/post-1`, `/posts/post-2`, `/posts/post-3` |
| `astro6/` | 6.4.8 | `server` | none | **(none)** |

Both projects build successfully. The only behavioral difference is whether the SSR
route URLs appear in the generated sitemap.

## Root cause

`@inox-tools/sitemap-ext` (via `@inox-tools/aik-route-config`) collects SSR route configs
inside the `astro:build:generated` hook: at build time it imports each on-demand page chunk
so the hoisted `sitemap()` callback runs and calls `addToSitemap(...)`.

- **Astro 5**: `astro:build:generated` fires for `output: "server"` builds **even when there
  are zero prerendered pages.**
- **Astro 6**: `astro:build:generated` is emitted only from the static-generation phase
  (`generatePages` in `packages/astro/dist/core/build/generate.js`). A pure-SSR build
  (every page `prerender = false` or unset) skips that phase entirely, so the hook never
  fires, the callbacks never run, and the SSR URLs are absent from the sitemap.

I verified this empirically by placing `throw new Error("probe")` at the top of an
integration's `astro:build:generated` hook:
- Astro 5 (`output: "server"`, 0 prerendered pages): build crashes -> hook fires.
- Astro 6 (`output: "server"`, 0 prerendered pages): build completes -> hook does NOT fire.
- Astro 6 (`output: "server"`, >=1 prerendered page): build crashes -> hook fires again.

So the regression is specifically: **Astro 6 stops emitting `astro:build:generated` for
pure-SSR builds with no prerendered pages.**

## What this repro rules out

- It is NOT a `@inox-tools/sitemap-ext` / `aik-route-config` bug: same package, same callback
  pattern, same adapter (`@astrojs/node`). The only variable is Astro's major version.
- It is NOT caused by i18n, a specific adapter, content collections, or project size: the
  minimal repro has none of those.
- It is NOT fixed by `aik-route-config@1.0.1` (PR Fryuni/inox-tools#283). That release moved
  the SSR chunk import into `astro:build:generated`, which is exactly the hook Astro 6 stops
  emitting here.

## The two projects

```
astro5/   astro@5.14.3 + @astrojs/node@9  + @inox-tools/sitemap-ext@0.7.1
astro6/   astro@6.4.8  + @astrojs/node@10 + @inox-tools/sitemap-ext@0.9.1
```

Each contains:
- `src/pages/index.astro` - home page with `export const prerender = false;` (SSR)
- `src/pages/posts/[slug].astro` - dynamic SSR route using the documented pattern:

```astro
---
import sitemap from "sitemap-ext:config";

sitemap(async ({ addToSitemap }) => {
  addToSitemap([
    { slug: "post-1" },
    { slug: "post-2" },
    { slug: "post-3" },
  ]);
});

const { slug } = Astro.params;
---
<html><body><h1>Post: {slug}</h1></body></html>
```

- `astro.config.mjs`:

```js
import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import sitemap from "@inox-tools/sitemap-ext";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  site: "http://example.com",
  integrations: [sitemap({ includeByDefault: true })],
});
```

## How to run

```sh
cd astro5 && pnpm install && pnpm build && cat dist/client/sitemap-0.xml
cd ../astro6 && pnpm install && pnpm build && cat dist/client/sitemap-0.xml
```

## Environment

- Astro 5.14.3 / 6.4.8
- Node v24
- pnpm
- @astrojs/node 9.5.5 (astro5) / 10.1.4 (astro6)
- @inox-tools/sitemap-ext 0.7.1 (astro5) / 0.9.1 (astro6)

## Workaround

Adding `export const prerender = true;` to any single page in the project restores the
behavior on Astro 6 (the generate phase then runs and `astro:build:generated` fires again).
This is why many Astro 6 SSR projects are unaffected: they keep at least one prerendered page.
