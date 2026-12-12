import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const { outputFiles } = await build({
  absWorkingDir: root, entryPoints: ["examples/anatomy/preview.tsx"],
  bundle: true, write: false, outdir: "anatomy-preview", minify: true, format: "iife", platform: "browser",
  target: "es2022", define: { "process.env.NODE_ENV": '"production"', "import.meta.env.MODE": '"production"', "import.meta.hot":"undefined" },
});
const js = outputFiles.find(f => f.path.endsWith(".js")).text.replaceAll("</script","<\\/script");
const css = outputFiles.find(f => f.path.endsWith(".css")).text;
const html = '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>叙册 · 闻汐的分层人体图谱</title><style>' +
  css + '</style></head><body><div id="root"></div><script>' + js + '</script></body></html>';
await mkdir(join(root,"dist"),{recursive:true});
await writeFile(join(root, "dist/anatomy.html"), html);
