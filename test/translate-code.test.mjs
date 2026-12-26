import assert from "node:assert/strict";
import test from "node:test";
import { translate } from "../src/translate.js";

test("保护多反引号代码中的单反引号，秘密不进入请求体", async () => {
    for (const code of ['``a`PRIVATE_SECRET`b``', '```js\nconst secret = `PRIVATE_SECRET`;\n```']) {
        const input = `Hello ${code}`;
        const result = await translate(input, { fetchImpl: async (_, options) => {
            assert(!options.body.includes("PRIVATE_SECRET"));
            return { ok: true, json: async () => ({ choices: [{ message: { content: '{"text":"你好 [[BILI_KEEP_0]]"}' } }] }) };
        } });
        assert.equal(result, `你好 ${code}`);
    }
});
