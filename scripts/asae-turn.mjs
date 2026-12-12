import { readFile, writeFile } from "node:fs/promises";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const output = process.argv[2];
if (!output || !output.toLowerCase().endsWith(".zip") || process.argv.length > 4 || (process.argv[3] && process.argv[3] !== "--v2")) {
  throw new Error("用法 node scripts/asae-turn.mjs 浅江常-转头45.zip [--v2]");
}
const original = new URL("../examples/komarig/asae.zip", import.meta.url);
const files = unzipSync(await readFile(original));
const manifest = JSON.parse(strFromU8(files["rig.model.json"]));
if (manifest.id !== "asae-front-03" || manifest.width !== 1260 || manifest.height !== 1680) {
  throw new Error("浅江常示例已变更，请复核转头校准。");
}
manifest.turnProfile = process.argv[3] === "--v2" ? "asae-45-v2" : "asae-45-v1";
files["rig.model.json"] = strToU8(JSON.stringify(manifest, null, 2));
try {
  await writeFile(output, zipSync(files, { level: 3 }), { flag: "wx" });
} catch (error) {
  if (error.code !== "EEXIST") throw error;
  console.error("输出文件已存在，请改用新文件名。");
  process.exitCode = 1;
}
