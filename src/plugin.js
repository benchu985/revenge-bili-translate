import { MODEL, MODELS, translate } from "./translate.js";

const { metro, patcher, ui, plugin, logger, utils } = vendetta;
const { React, ReactNative, clipboard } = metro.common;
const { showConfirmationAlert } = ui.alerts;
const { showToast } = ui.toasts;
let enabled = false;
let unpatch;
let activeRequest;

function notify(message) {
    showToast(message);
}

function selectedModel() {
    return MODELS.includes(plugin.storage.model) ? plugin.storage.model : MODEL;
}

function Settings() {
    const [selected, setSelected] = React.useState(selectedModel);
    const { FormRadioRow } = ui.components.Forms;
    return React.createElement(ReactNative.ScrollView, null,
        ...MODELS.map(model => React.createElement(FormRadioRow, {
            key: model,
            label: model,
            selected: selected === model,
            onPress: () => {
                plugin.storage.model = model;
                setSelected(model);
            }
        })));
}

function showResult(text) {
    showConfirmationAlert({
        title: "哔哩哔哩翻译 · 简体中文",
        content: React.createElement(ReactNative.ScrollView, {
            style: { maxHeight: 360, backgroundColor: "#202225", borderRadius: 8 },
            contentContainerStyle: { padding: 12 }
        }, React.createElement(ReactNative.Text, {
            selectable: true,
            style: { color: "#f2f3f5", fontSize: 16, lineHeight: 24 }
        }, text)),
        confirmText: "复制译文",
        cancelText: "关闭",
        onConfirm: () => {
            clipboard.setString(text);
            notify("译文已复制。");
        }
    });
}

async function requestTranslation(message) {
    if (!enabled) return;
    if (activeRequest) return notify("正在翻译，请稍候。");
    const controller = new AbortController();
    activeRequest = controller;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 30000);
    notify("正在使用哔哩哔哩翻译……");
    try {
        const result = await translate(message.content, { model: selectedModel(), signal: controller.signal });
        if (enabled && !controller.signal.aborted) showResult(result);
    } catch (error) {
        if (enabled) {
            const reason = timedOut ? "翻译超时，请稍后重试。" : error.message || "翻译失败，请检查网络。";
            notify(reason);
            // 不记录消息原文或接口回复，避免私聊内容进入调试日志。
            logger.error(`[哔哩哔哩翻译] ${reason}`);
        }
    } finally {
        clearTimeout(timer);
        if (activeRequest === controller) activeRequest = undefined;
    }
}

function onTranslate(message, sheet) {
    sheet.hideActionSheet();
    if (!plugin.storage.privacyAccepted) {
        showConfirmationAlert({
            title: "发送文字到哔哩哔哩？",
            content: "仅发送你点击翻译的这一条消息正文，不发送账号令牌、作者或频道信息。译文只在本机弹窗显示，不修改或发送 Discord 消息。免费服务可能限流或不可用。",
            confirmText: "同意并翻译",
            cancelText: "取消",
            onConfirm: () => {
                if (!enabled) return;
                plugin.storage.privacyAccepted = true;
                void requestTranslation(message);
            }
        });
    } else {
        void requestTranslation(message);
    }
}

function start() {
    const sheet = metro.findByProps("openLazy", "hideActionSheet");
    const Row = metro.findByProps("ActionSheetRow")?.ActionSheetRow;
    if (!sheet || !Row) throw new Error("找不到消息菜单组件，此 Discord 版本暂不兼容。");
    enabled = true;
    unpatch = patcher.before("openLazy", sheet, args => {
        const [component, key, props] = args;
        const message = props?.message;
        if (key !== "MessageLongPressActionSheet" || typeof message?.content !== "string" || !message.content.trim()) return;
        // 每次只包装本次菜单的模块，不反复修改共享组件或残留渲染补丁。
        args[0] = Promise.resolve(component).then(instance => {
            if (!enabled || typeof instance?.default !== "function") return instance;
            const original = instance.default;
            return {
                ...instance,
                default: function (...params) {
                    const tree = original.apply(this, params);
                    if (!enabled) return tree;
                    const rows = utils.findInReactTree(tree, value => Array.isArray(value) && value.some(child =>
                        child?.type === Row || child?.type?.name === "ActionSheetRow" || child?.type?.displayName === "ActionSheetRow"));
                    if (!rows || Object.isFrozen(rows)) {
                        logger.warn("[哔哩哔哩翻译] 找不到可扩展的消息菜单，请提供 Discord 版本。");
                        return tree;
                    }
                    if (!rows.some(child => child?.key === "bili-translate")) {
                        rows.unshift(React.createElement(Row, {
                            key: "bili-translate",
                            label: "翻译为中文（哔哩哔哩）",
                            onPress: () => onTranslate(message, sheet)
                        }));
                    }
                    return tree;
                }
            };
        });
    });
}

export default {
    settings: Settings,
    onLoad: start,
    onUnload() {
        enabled = false;
        unpatch?.();
        unpatch = undefined;
        activeRequest?.abort();
        activeRequest = undefined;
    }
};
