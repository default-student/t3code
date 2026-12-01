#!/usr/bin/env node
// Rewrites apps/web/src/routeTree.gen.ts the way the TanStack Router Vite plugin does,
// so a merge can take upstream's file and add the fork's routes back without a build.
import * as NodeModule from "node:module";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

const webRoot = NodePath.resolve(import.meta.dirname, "../../apps/web");
const requireFromWeb = NodeModule.createRequire(NodePath.join(webRoot, "package.json"));
const requireFromPlugin = NodeModule.createRequire(
  requireFromWeb.resolve("@tanstack/router-plugin/vite"),
);
const generatorPath = requireFromPlugin.resolve("@tanstack/router-generator");
const { Generator, getConfig } = await import(NodeURL.pathToFileURL(generatorPath).href);
const config = getConfig({ autoCodeSplitting: true }, webRoot);
await new Generator({ config, root: webRoot }).run();
console.log("routeTree.gen.ts regenerated");
