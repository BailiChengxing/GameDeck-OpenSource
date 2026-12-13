# 日本語インターフェース

GameDeck 的日语界面语言包，按照 Plugin API v3 的语言包规范实现。

- 插件 ID：`com.gamedeck.example.japanese`
- 语言代码：`ja`
- 语言名称：`日本語`
- 权限：仅 `language.provide`
- 可执行文件、网络、文件或进程能力：无

## 语言包不是插件适配层

语言包翻译的是 GameDeck 的全局核心界面文本。用户游戏名、标签、路径和手柄
配置名称不会被语言包改写。

`locales/ja.json` 的 `core` 覆盖当前 `lib/plugin-core-keys.json` 的全部键。

## 安装

在 GameDeck 中打开“设置 → 系统与数据 → 语言包插件”，安装
`japanese-locale.zip`。启用后，在“设置 → 外观与窗口 → 界面语言”中选择
“日本語”。

## 维护

GameDeck 新增核心界面文案后：

```powershell
npm run plugins:core-keys
npm run build:japanese-locale
npm test
```

构建脚本会按新的核心键清单排序、检查缺失项并重新生成
`examples/plugins/japanese-locale.zip`。
