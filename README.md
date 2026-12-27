# 哔哩哔哩翻译 · Revenge Classic

长按 Discord 消息，点击 **翻译为中文（哔哩哔哩）**，使用哔哩哔哩 Index-Translate 翻译为简体中文。

## 导入

在 **Discord 应用内**进入 `设置 > Revenge > 插件 > +`，粘贴下面的插件目录链接并启用。不是在 Revenge Manager 内导入。

```text
https://benchu985.github.io/revenge-bili-translate/
```

首次翻译需要确认把这一条消息正文发送到哔哩哔哩。译文在本机弹窗显示，可以选择文字或点击“复制译文”。不会修改、发送或回复任何 Discord 消息。

译文阅读区域固定使用浅色文字与深色背景，不依赖 Discord 主题颜色代理；即使应用为浅色主题，该阅读区域也保持深色。

## 模型设置

启用插件后，在 `设置 > Revenge > 插件` 打开“哔哩哔哩翻译”的插件设置，选择：

- `Index-Translate-2B`
- `Index-Translate-9B`
- `Index-Translate-35B-A3B`（默认）

选择自动保存，从下一次翻译开始生效，重启后仍保留。正在进行的请求不会切换模型。旧版本用户无需重新配置，默认继续使用 35B。

## 兼容范围

- 面向 Revenge Manager 默认安装的 **Revenge Classic**，使用 Vendetta 插件兼容 API。
- 不适用于 Revenge Next / Valenced。
- 消息菜单依赖 Discord 内部 `MessageLongPressActionSheet` 与 `ActionSheetRow`。已进行模拟加载器和菜单测试，**未在 Android Discord 真机验证**。若按钮没有出现，请报告 Discord 版本、Revenge 版本及去除私聊内容的调试日志。

## 隐私与限制

- 只在手动点击后请求 `https://index-translate.bilibili.com/v1/chat/completions`；不会自动扫描或批量翻译消息。
- 默认使用 `Index-Translate-35B-A3B`，插件设置可切换 2B / 9B / 35B，无 API Key。
- 不发送 Discord 令牌、作者、频道或消息 ID。代码、链接、提及、自定义表情被替换为占位符，不发到翻译接口。
- 同时最多一个请求，30 秒超时，消息最多 6000 字符。关闭插件会取消请求。
- 免费接口可能限流、停用或返回错误；没有承诺可用性或译文准确性。
- 提示词要求只翻译待处理文本，但不能保证大模型完全抵抗原文中的指令。占位符丢失或回复格式错误时拒绝显示结果。
- 不记录原文和接口回复。首次同意保存在该插件自己的存储中；清除插件数据会重置。

## 本地开发

只用 Node.js 标准库，**无第三方依赖，不需要 npm install**。

```sh
npm run check
```

`src/translate.js` 负责请求、校验和保护原文中的格式；`src/plugin.js` 负责长按按钮、隐私确认与结果弹窗。`build.mjs` 把两个文件拼成 Vendetta 加载器要求的可求值表达式，并在 `docs/` 生成 `manifest.json`、`index.js` 及 SHA-256 更新哈希。GitHub Pages 从 `main` 分支的 `/docs` 发布；更改源码后需重新构建并提交产物。

## 参考

- [Revenge Classic 插件加载器](https://github.com/revenge-mod/revenge-bundle/blob/main/src/core/vendetta/plugins.ts)
- [Revenge Vendetta 兼容 API](https://github.com/revenge-mod/revenge-bundle/blob/main/src/core/vendetta/api.tsx)
- [Dislate Lite 的长按菜单实现](https://github.com/Rico040/bunny-plugins/blob/master/plugins/dislate/src/patches/ActionSheet.tsx)：参考扩展位置，本项目不使用其本地修改消息的方案。
- [哔哩哔哩官方调用脚本](https://github.com/bilibili/Index-Translate/blob/main/inference/llm/call_api.py)

本项目不是 Revenge、Discord 或哔哩哔哩的官方插件。
