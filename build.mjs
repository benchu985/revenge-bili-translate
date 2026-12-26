import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";

const api = (await readFile("src/translate.js", "utf8")).replace(/^export /gm, "");
const source = await readFile("src/plugin.js", "utf8");
assert(source.startsWith('import { translate } from "./translate.js";\n'));
assert(source.includes("export default {"));
const plugin = source.replace('import { translate } from "./translate.js";\n', "").replace("export default {", "return {");
// 两个原生 JS 文件，无第三方依赖；输出是 Vendetta 加载器需要的可求值表达式。
const bundle = `(() => {\n${api}\n${plugin}\n})()`;
assert(!/^(?:import|export) /m.test(bundle));
const manifest = {
    name: "哔哩哔哩翻译",
    description: "长按消息翻译为简体中文。使用 Index-Translate，仅在本机弹窗显示译文。",
    authors: [{ name: "benchu985" }],
    main: "index.js",
    vendetta: { icon: "ic_locale_24px" },
    hash: createHash("sha256").update(bundle).digest("hex")
};
await mkdir("docs", { recursive: true });
await writeFile("docs/index.js", bundle);
await writeFile("docs/manifest.json", JSON.stringify(manifest, null, 2) + "\n");
await writeFile("docs/.nojekyll", "");
console.log(`Built ${Buffer.byteLength(bundle)} bytes (${manifest.hash.slice(0, 12)})`);
