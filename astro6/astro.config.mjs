import { defineConfig } from "astro/config";
import node from "@astrojs/node";
import sitemap from "@inox-tools/sitemap-ext";

export default defineConfig({
  output: "server",
  adapter: node({ mode: "standalone" }),
  site: "http://example.com",
  integrations: [sitemap({ includeByDefault: true })],
});
