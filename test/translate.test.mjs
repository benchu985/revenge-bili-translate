import assert from "node:assert/strict";
import test from "node:test";
import { API_URL, MODEL, MODELS, translate } from "../src/translate.js";

const response = (text, extra = {}) => ({ ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify({ text }) }, ...extra }] }) });

test("发送官方格式，不发送账号信息，并还原受保护内容", async () => {
    const original = 'Hello <@123> <@&456> <:cat:789> https://example.org/a `x()`\n```js\nlet x=1\n```';
    const result = await translate(original, { fetchImpl: async (url, options) => {
        assert.equal(url, API_URL);
        assert.equal(options.method, "POST");
        assert.equal(options.headers.Authorization, undefined);
        assert.equal(options.headers["User-Agent"], "Index-Translate-Client/1.0");
        const payload = JSON.parse(options.body);
        assert.equal(payload.model, MODEL);
        assert.equal(payload.chat_template_kwargs.enable_thinking, false);
        assert.equal(payload.stream, false);
        const source = JSON.parse(payload.messages[0].content.split("【源文】\n")[1].split("\n\n【约束要求】")[0]);
        assert(!source.text.includes("https://example.org"));
        assert(!source.text.includes("<@123>"));
        return response(source.text.replace("Hello", "你好"));
    } });
    assert.equal(result, original.replace("Hello", "你好"));
});

test("接受三个模型并把选择传给接口，拒绝未知模型", async () => {
    for (const model of MODELS) {
        assert.equal(await translate("Hello", { model, fetchImpl: async (_, options) => {
            assert.equal(JSON.parse(options.body).model, model);
            return response("你好");
        } }), "你好");
    }
    await assert.rejects(translate("Hello", { model: "unsupported", fetchImpl: () => assert.fail("不应发送请求") }), /支持的翻译模型/);
});

test("占位符冲突时改用另一个前缀", async () => {
    assert.equal(await translate("BILI_KEEP `x`", { fetchImpl: async (_, options) => {
        const prompt = JSON.parse(options.body).messages[0].content;
        assert(prompt.includes("[[BILI_KEEP__0]]"));
        return response("BILI_KEEP [[BILI_KEEP__0]]");
    } }), "BILI_KEEP `x`");
});

test("拒绝空消息和过长消息，不发网络请求", async () => {
    const fetchImpl = () => { assert.fail("不应发送请求"); };
    await assert.rejects(translate(" ", { fetchImpl }), /没有可翻译/);
    await assert.rejects(translate("x".repeat(6001), { fetchImpl }), /6000/);
});

test("提示限流、HTTP 错误和非法响应", async () => {
    await assert.rejects(translate("Hello", { fetchImpl: async () => ({ ok: false, status: 429 }) }), /限流/);
    await assert.rejects(translate("Hello", { fetchImpl: async () => ({ ok: false, status: 503 }) }), /HTTP 503/);
    await assert.rejects(translate("Hello", { fetchImpl: async () => ({ ok: true, json: async () => { throw new SyntaxError("private response text"); } }) }), /有效 JSON/);
    await assert.rejects(translate("Hello", { fetchImpl: async () => ({ ok: true, json: async () => ({}) }) }), /有效译文/);
    await assert.rejects(translate("Hello", { fetchImpl: async () => response("你好", { finish_reason: "length" }) }), /截断/);
    await assert.rejects(translate("Hello", { fetchImpl: async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "你好" } }] }) }) }), /格式不正确/);
    await assert.rejects(translate("Hello", { fetchImpl: async () => response("") }), /有效译文/);
});

test("占位符丢失或重复时不返回损坏的消息", async () => {
    for (const text of ["你好", "[[BILI_KEEP_0]] [[BILI_KEEP_0]]"]) {
        await assert.rejects(translate("Hello <@123>", { fetchImpl: async () => response(text) }), /未被正确保留/);
    }
});

test("支持带 JSON 围栏的回复并传递取消信号", async () => {
    const controller = new AbortController();
    const result = await translate("Hello", { signal: controller.signal, fetchImpl: async (_, options) => {
        assert.equal(options.signal, controller.signal);
        return { ok: true, json: async () => ({ choices: [{ message: { content: '<think>internal</think>\n```json\n{"text":"你好"}\n```' } }] }) };
    } });
    assert.equal(result, "你好");
});
