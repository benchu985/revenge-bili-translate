import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const bundle = await readFile(new URL("../docs/index.js", import.meta.url), "utf8");
const settle = () => new Promise(resolve => setImmediate(resolve));

function runtime(fetchImpl = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: '{"text":"你好"}' } }] }) }), storage = {}) {
    let hook;
    let removed = 0;
    let requests = 0;
    const alerts = [], toasts = [], copied = [], warnings = [], timers = new Map();
    const semanticText = { semantic: "TEXT_NORMAL" };
    let themeColor = "#f2f3f5";
    let selectedState;
    function FormRadioRow() {}
    function Row() {}
    const sheet = { openLazy() {}, hideActionSheet() {} };
    const findInReactTree = (tree, filter) => {
        if (filter(tree)) return tree;
        if (!tree || typeof tree !== "object") return;
        const children = Array.isArray(tree) ? tree : Object.values(tree);
        for (const value of children) {
            const result = findInReactTree(value, filter);
            if (result) return result;
        }
    };
    const plugin = vm.runInNewContext(`vendetta => {return ${bundle}\n}`, {
        AbortController,
        fetch: (...args) => { requests++; return fetchImpl(...args); },
        setTimeout: callback => { const id = Symbol(); timers.set(id, callback); return id; },
        clearTimeout: id => timers.delete(id)
    })({
        metro: {
            findByProps: prop => prop === "openLazy" ? sheet : { ActionSheetRow: Row },
            common: {
                React: {
                    createElement: (type, props, ...children) => ({ type, props: { ...props, children }, key: props?.key ?? null }),
                    useState: initial => {
                        selectedState ??= typeof initial === "function" ? initial() : initial;
                        return [selectedState, value => { selectedState = value; }];
                    }
                },
                ReactNative: { ScrollView() {}, Text() {} },
                stylesheet: { createThemedStyleSheet: sheet => {
                    assert.equal(sheet.translation.color, semanticText);
                    return { translation: {
                        get color() { return themeColor; },
                        fontSize: sheet.translation.fontSize
                    } };
                } },
                clipboard: { setString: text => copied.push(text) }
            }
        },
        patcher: { before: (name, object, callback) => {
            assert.equal(name, "openLazy"); assert.equal(object, sheet);
            hook = callback;
            return () => { hook = undefined; removed++; };
        } },
        utils: { findInReactTree },
        ui: {
            components: { Forms: { FormRadioRow } },
            alerts: { showConfirmationAlert: options => alerts.push(options) },
            toasts: { showToast: text => toasts.push(text) },
            semanticColors: { TEXT_NORMAL: semanticText }
        },
        plugin: { storage },
        logger: { error: text => warnings.push(text), warn: text => warnings.push(text) }
    });
    async function menu(content = "Hello", key = "MessageLongPressActionSheet") {
        const tree = { props: { children: [{ type: Row, props: { label: "复制" } }] } };
        const original = () => tree;
        const instance = { default: original };
        const promise = Promise.resolve(instance);
        const args = [promise, key, { message: { content, id: "1", channel_id: "2" } }];
        hook(args);
        const wrapped = await args[0];
        assert.equal(instance.default, original, "不能修改共享菜单模块");
        return { tree: wrapped.default(), wrapped, original, args, promise };
    }
    return { plugin, menu, alerts, toasts, copied, storage, warnings, timers,
        setThemeColor(color) { themeColor = color; },
        get removed() { return removed; }, get requests() { return requests; } };
}

test("构建产物符合真实加载器的表达式格式，哈希一致", async () => {
    const manifest = JSON.parse(await readFile(new URL("../docs/manifest.json", import.meta.url), "utf8"));
    assert.equal(manifest.main, "index.js");
    assert.equal(manifest.hash, createHash("sha256").update(bundle).digest("hex"));
    assert(!/^(?:import|export) /m.test(bundle));
    const rt = runtime();
    assert.equal(typeof rt.plugin.onLoad, "function");
    assert.equal(typeof rt.plugin.onUnload, "function");
    assert.equal(typeof rt.plugin.settings, "function");
    assert.equal(rt.requests, 0);
});

test("设置页默认 35B，选择三个模型分别生效并保留到重新加载", async () => {
    const payloads = [];
    const rt = runtime(async (_, options) => {
        payloads.push(JSON.parse(options.body));
        return { ok: true, json: async () => ({ choices: [{ message: { content: '{"text":"你好"}' } }] }) };
    });
    rt.storage.privacyAccepted = true;
    rt.plugin.onLoad();
    const models = ["Index-Translate-2B", "Index-Translate-9B", "Index-Translate-35B-A3B"];
    let settings = rt.plugin.settings();
    assert.equal(settings.props.children.length, 3);
    assert.equal(settings.props.children[2].props.selected, true);
    assert.equal(rt.requests, 0, "查看设置不能发送请求");
    for (let i = 0; i < models.length; i++) {
        settings.props.children[i].props.onPress();
        settings = rt.plugin.settings();
        assert.equal(rt.storage.model, models[i]);
        assert.equal(settings.props.children[i].props.selected, true);
        assert.equal(settings.props.children.filter(row => row.props.selected).length, 1);
        const { tree } = await rt.menu();
        tree.props.children[0].props.onPress();
        await settle();
        assert.equal(payloads.at(-1).model, models[i]);
    }
    settings.props.children[1].props.onPress();
    rt.plugin.onUnload();
    const reloaded = runtime(undefined, rt.storage);
    assert.equal(reloaded.plugin.settings().props.children[1].props.selected, true);
    assert.equal(reloaded.requests, 0);
});

test("旧存储中无效的模型回退 35B，保留隐私授权", async () => {
    let model;
    const rt = runtime(async (_, options) => {
        model = JSON.parse(options.body).model;
        return { ok: true, json: async () => ({ choices: [{ message: { content: '{"text":"你好"}' } }] }) };
    }, { model: "removed-model", privacyAccepted: true });
    assert.equal(rt.plugin.settings().props.children[2].props.selected, true);
    rt.plugin.onLoad();
    const { tree } = await rt.menu();
    tree.props.children[0].props.onPress();
    await settle();
    assert.equal(model, "Index-Translate-35B-A3B");
    assert.equal(rt.alerts.length, 1);
    assert.equal(rt.storage.privacyAccepted, true);
    rt.plugin.onUnload();
});

test("长按菜单加入中文按钮，只有同意后才联网，并可复制译文", async () => {
    const rt = runtime();
    rt.plugin.onLoad();
    const { tree } = await rt.menu();
    const rows = tree.props.children;
    assert.equal(rows.length, 2);
    assert.equal(rows[0].props.label, "翻译为中文（哔哩哔哩）");
    rows[0].props.onPress();
    assert.equal(rt.requests, 0);
    assert.equal(rt.alerts[0].title, "发送文字到哔哩哔哩？");
    assert.equal(rt.storage.privacyAccepted, undefined);
    rt.alerts[0].onConfirm();
    await settle();
    assert.equal(rt.requests, 1);
    assert.equal(rt.storage.privacyAccepted, true);
    assert.equal(rt.alerts[1].title, "哔哩哔哩翻译 · 简体中文");
    assert.equal(rt.alerts[1].content.props.children[0].props.children[0], "你好");
    const textProps = rt.alerts[1].content.props.children[0].props;
    assert.equal(textProps.selectable, true);
    assert.equal(textProps.style.color, "#f2f3f5", "深色主题应解析为浅色文字，不传递语义标记");
    rt.setThemeColor("#313338");
    assert.equal(textProps.style.color, "#313338", "切换浅色主题后应解析为深色文字");
    rt.alerts[1].onConfirm();
    assert.deepEqual(rt.copied, ["你好"]);
    assert.equal(rt.timers.size, 0);
    rt.plugin.onUnload();
    assert.equal(rt.removed, 1);
});

test("忽略空消息和其他菜单，重复渲染不产生重复按钮", async () => {
    const rt = runtime();
    rt.plugin.onLoad();
    for (const [content, key] of [[" ", "MessageLongPressActionSheet"], ["Hello", "OtherSheet"]]) {
        const result = await rt.menu(content, key);
        assert.equal(result.args[0], result.promise);
        assert.equal(result.tree.props.children.length, 1);
    }
    const result = await rt.menu();
    assert.equal(result.wrapped.default().props.children.length, 2);
    assert.equal(rt.requests, 0);
    rt.plugin.onUnload();
});

test("只允许一条在途请求，卸载时取消并不弹出结果", async () => {
    let signal;
    const rt = runtime(async (_, options) => {
        signal = options.signal;
        return new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
    });
    rt.storage.privacyAccepted = true;
    rt.plugin.onLoad();
    const { tree } = await rt.menu();
    tree.props.children[0].props.onPress();
    tree.props.children[0].props.onPress();
    assert.equal(rt.requests, 1);
    assert(rt.toasts.includes("正在翻译，请稍候。"));
    rt.plugin.onUnload();
    assert.equal(signal.aborted, true);
    await settle();
    assert.equal(rt.alerts.length, 0);
    assert.equal(rt.warnings.length, 0);
    assert.equal(rt.timers.size, 0);
});

test("超时会取消请求并显示中文错误", async () => {
    const rt = runtime(async (_, { signal }) => new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }));
    rt.storage.privacyAccepted = true;
    rt.plugin.onLoad();
    const { tree } = await rt.menu();
    tree.props.children[0].props.onPress();
    for (const timeout of rt.timers.values()) timeout();
    await settle();
    assert(rt.toasts.includes("翻译超时，请稍后重试。"));
    assert.equal(rt.timers.size, 0);
    rt.plugin.onUnload();
});
