# GameDeck · 游戏大厅

Windows 电视端游戏启动器，面向手柄优先的本地游戏浏览与启动。集中管理独立游戏、Flash 小游戏和快捷方式，支持分类标签、收藏、搜索、Ruffle、语言包插件、设备电量、游戏计时、倒计时、音乐播放器和绿色免安装运行。

- 当前版本：**1.5.0**
- 主要技术：**Electron 44 + React 19 + Vite 8 + Tailwind CSS 4 + OpenCC**
- 原生输入桥：**.NET Framework 4.8 + C# + XInput + SendInput**
- 目标平台：**Windows 10 / 11 x64**

## 许可证

GameDeck 原创源码、脚本、文档和项目自有资源采用
**GNU GPL version 3 only（`GPL-3.0-only`）**。

Electron、Ruffle、Nucleus、React 等第三方组件继续适用各自许可证。完整组件
清单、许可证材料、来源和对应源码入口随应用分发，可在“设置 → 系统与数据 →
开源协议许可”中通过系统浏览器离线查看。参见 [LICENSE](LICENSE) 和
[GPLv3 许可采用决策](docs/adr/0014-gamedeck-is-gpl-version-3-only.md)。

---

## 1. 快速开始

```powershell
cd D:\Work\Electron\GameDeck
npm install
npm start
```

`npm start` 会先检查并构建 C# 输入桥，然后启动 Electron。

首次运行需要选择游戏库根目录，推荐结构：

```text
游戏库根目录\
├─ 独立游戏\
├─ Flash游戏\
└─ 街机游戏\
```

游戏库会被递归扫描。扫描完成后立即进入大厅，EXE/LNK 图标在后台提取，未完成的游戏先显示名称首字。

### 环境要求

- Windows 10 / 11 x64
- Node.js 20 或更高版本
- npm
- XInput 手柄可选
- 源码开发需要 Visual Studio Build Tools + Roslyn C# 编译器
- 正式包已携带 C# 输入桥、图标提取器和原生系统桥，不要求目标机器安装编译工具
- 目录扫描、快捷方式、电池和计划任务通过原生 C# sidecar 调用 Windows API

---

## 2. 项目结构与职责

```text
GameDeck\
├─ main.js                     Electron 主进程、窗口、扫描、启动和会话生命周期
├─ preload.js                  受限 IPC 安全桥
├─ native\
│  ├─ GameDeck.InputBridge\    C# XInput 轮询、焦点判断和 SendInput
│  ├─ GameDeck.IconExtractor\  C# Shell 图标与透明 PNG 编码
│  └─ GameDeck.LibraryScanner\ C# 目录扫描、快捷方式、电池和计划任务
├─ scripts\
│  ├─ build-input-bridge.js    离线编译 C# 输入桥
│  ├─ build-icon-extractor.js  离线编译 C# 图标提取器
│  └─ build-library-scanner.js 离线编译 C# 原生系统桥
├─ lib\
│  ├─ scanner.js               游戏库递归扫描与缓存
│  ├─ arcade.js                MAME 包发现、机器元数据与 ROM 校验
│  ├─ launcher.js              EXE/LNK/SWF 启动
│  ├─ library-scanner.js       C# 目录扫描、快捷方式、电池和计划任务桥
│  ├─ data-layout.js           便携数据布局与版本迁移
│  ├─ config.js                state/config.json 持久化
│  ├─ icons.js                 v6 图标缓存与提取调度
│  ├─ resource-mode.js         自动/普通/低资源判定
│  ├─ language-plugins.js      语言包清单、ZIP 安装和 locale 校验
│  ├─ i18n.js                 主进程语言与系统对话框文本
│  ├─ windows-icon.js          C# Windows Shell 图标进程客户端
│  ├─ controller-mapping.js    键位模型、校验、导入合并和 Windows 键码
│  ├─ ruffle-preload.js        Ruffle 音量、重载、菜单和错误桥
│  ├─ music.js                 游戏库 music 目录扫描
│  ├─ battery.js               Windows 电池状态
│  └─ autostart.js             管理员开机自启动计划任务
├─ ui\src\                     React 源码
│  ├─ i18n.js                  三语言翻译与 DOM 语言层
│  ├─ plugins.jsx              语言包插件管理器
│  └─ ExternalTrayMenu.jsx     外部 Flash 游戏托盘 Web 菜单
├─ renderer\                   Vite 构建产物，Electron 实际加载
├─ resources\
│  ├─ flash\                   内置 Flash Player
│  ├─ ruffle\                  Ruffle 0.8.0 Web 运行时 + Ruffle Desktop 0.8.0
│  ├─ native\                  C# 输入桥与图标提取器
│  ├─ sounds\                  倒计时铃声
│  └─ icon.ico                 应用和托盘图标
├─ docs\CONTEXT.md             产品边界和长期设计约束
├─ docs\PLUGIN-SPEC.md         语言包插件 API v3 规范
├─ docs\STATUS.md              当前交接状态
├─ examples\plugins\           可直接打包测试的语言包示例
└─ data\                       运行数据，已忽略
```

架构边界：

- 文件系统、进程、窗口、托盘和配置由 Electron 主进程管理。
- Renderer 只显示状态，通过 preload API 调用主进程。
- Ruffle 继续使用 Electron `WebContentsView` 和页面内键盘事件。
- 外部 Flash 游戏由独立 C# 输入桥处理 XInput 和系统级键盘注入。
- `renderer\` 是生成物；修改 `ui\src\` 后必须重新构建。

## 插件

插件入口位于“设置 → 系统与数据 → 语言包插件”。插件系统只接受完整界面语言包，使用 ZIP 侧载，支持安装、更新、启用、停用和卸载。

- 语言包只能声明 `language.provide`，并提供覆盖当前核心文案键的 `locales/*.json`。
- 包内不允许 EXE、DLL、worker、页面、主题、游戏入口、图片工作流或网络声明。
- 插件不能启动程序、选择本机路径、写入游戏、读写封面或访问网络。
- 已有 v2 语言包继续兼容；非语言包和 v1 包会显示为不兼容，用户可将其卸载。游戏和用户封面不会被删除。

当前插件 API 为 **v3**。格式见 [docs/PLUGIN-SPEC.md](docs/PLUGIN-SPEC.md)。日语语言包示例位于 [examples/plugins/japanese-locale](examples/plugins/japanese-locale)。

---

## 3. 游戏扫描与启动

### 扫描规则

- 扫描三大类目录下的全部层级。
- `.exe`、`.swf`、`.lnk` 可识别为游戏。
- 指向目录的 LNK 继续递归扫描，并用快捷方式名称生成文件夹标签。
- 指向 SWF 的 LNK 识别为 SWF 游戏。
- 独立游戏和 Flash 游戏分类页支持从资源管理器拖入文件。独立游戏接受 EXE 或快捷方式；Flash 游戏还接受 SWF。
- 拖入 SWF/EXE 时会在分类目录创建快捷方式，拖入 LNK 时先验证目标类型再直接复制。同名文件不会被覆盖。
- 目录层级名称自动成为标签，使用真实路径去重以避免快捷方式循环。
- 删除或移动后的游戏直接从列表消失。
- 使用目录级增量扫描缓存，只刷新发生变化的目录。

### 启动方式

- **SWF + Ruffle**：默认方式，内嵌在 GameDeck 游戏页中。
- **SWF + Flash Player**：启动内置 Flash Player，并创建外部映射托盘。
- **Flash 分类 EXE**：直接启动，并创建外部映射托盘。
- **Flash 分类 LNK**：解析目标 EXE 后启动，并按目标进程配置映射。
- **普通 EXE/LNK**：直接启动，工作目录使用游戏所在目录或快捷方式记录目录。
- 自定义启动覆盖为 EXE 或 SWF 时，按实际启动方式判断是否启用外部映射。
- 游戏退出后自动恢复大厅。
- 低资源模式下，可跟踪的外部游戏存活超过 750 ms 后销毁大厅渲染进程；托盘可返回或退出 GameDeck，游戏退出后恢复来源分类、页码和卡片。普通模式仍只最小化大厅。

街机分类从 `街机游戏` 目录的直属子目录或目录快捷方式中发现 MAME 包。每个有效的 MAME 包必须包含 `mame.exe` 和 `roms`；旧版 MAMEUI 的 `mameui.exe` 仍兼容。可以放多个包，同一 ROM 集在不同包中会显示为独立卡片。

- 机器名称、年份和状态来自 MAME 的机器元数据，BIOS/设备条目不显示。
- ROM 集在后台通过 MAME 校验；不完整的 ROM 集自动隐藏，包状态明细可在街机空状态中查看。
- 启动时先加载独立游戏和 Flash，首页就绪后在后台读取街机包与 MAME 元数据；进入街机分类会复用进行中的任务。设置中的“重新扫描”仍会完整扫描全部分类。
- MAME 使用独立窗口启动，支持启动时询问、全屏和窗口三种显示方式，默认每次询问。
- 街机卡片的身份为 `arcade/<包入口名>/<romset>`，收藏、标签、封面和隐藏状态按包独立保存。

---

## 4. 首页与交互

- 首页分为独立游戏、Flash 游戏、街机游戏三个分类。
- 分类、搜索和筛选结果共用每页 24 个游戏的网格。
- 总页数超过 5 时只显示 5 个数字页码，其他页面通过“跳转”输入。
- 支持页码按钮、键盘/手柄 LB、RB 和网格边缘连续移动翻页。
- 标准宽屏 8 列，4K 宽屏 12 列。
- EXE/LNK 使用最高 256×256 的透明图标，SWF 使用首字渐变卡片。
- 超长名称只在真实截断时启动无缝电子横幅；失焦立即恢复省略显示。
- 搜索支持中文名、标签、英文名和拼音首字母。
- 首页“分类”筛选使用与“搜索游戏”一致的居中弹窗和手柄/键盘焦点逻辑；分类变化会实时更新首页结果。手柄 X 或键盘 Backspace 清空分类，筛选结果上方的收藏和分类小标签可单独获得手柄焦点并按 A 移除。侧边分类抽屉保留给右键游戏的分类设置。
- 收藏支持右键或手柄 X；首页收藏区可在设置中关闭。
- 当前游戏名显示在搜索/分类标题右侧，失焦后隐藏。

### 键盘

| 按键 | 功能 |
|---|---|
| 方向键 | 移动焦点 |
| Enter / Space | 确认 |
| Esc | 返回或关闭弹窗 |
| `/` | 搜索 |
| F11 | 全屏 / 窗口 |

### 大厅手柄

| 按键 | 功能 |
|---|---|
| 方向键 / 双摇杆 | 移动焦点 |
| A | 确认 |
| B | 返回 / 关闭 / 清除筛选 |
| X | 收藏；搜索键盘中退格 |
| Y | 搜索；搜索键盘中完成 |
| LB / RB | 上一页 / 下一页 |

连接手柄后进入手柄模式并显示底部键位提示。Ruffle 游戏页不显示大厅提示条。

---

## 5. 设置与首页侧卡

设置按以下分组：

- **游戏库**：选择目录、重新扫描、打开目录。
- **外观与窗口**：界面语言、资源模式、大光标、主题、全屏/窗口、电量显示、最小化按钮。资源模式支持自动、普通和低资源三档；自动模式在 6 GB 内存或 4 个逻辑处理器以内启用低资源。游戏风格大光标默认关闭，可随时开启并持久化；开启后大厅和 Ruffle 顶部栏仍可拖动。语言使用与侧卡功能一致的下拉菜单。
- **默认图标**：没有图标和封面时，浅色模式显示白底黑字，暗色模式显示与普通图标卡片一致的深色底和白字；“彩色默认图标”可以恢复原有的彩色渐变背景，默认关闭。
- **首页布局**：收藏区、时钟、侧卡模式、倒计时时长、电源按钮。
- **游戏播放**：Flash 启动方式、同屏预设、手柄映射。
- **隐藏内容**：恢复已隐藏游戏。
- **系统与数据**：管理员开机自启动、清除数据。

侧卡支持：

- 不显示
- 本次/当日游戏时间
- 5–120 分钟倒计时
- `music\` 目录音乐播放器

音乐支持 MP3、FLAC、WAV、OGG、M4A、AAC 和 Opus，包含播放、下一首、进度条和四种循环模式。

### 同屏预设

- 入口位于“设置 → 游戏播放 → 同屏预设”，支持游戏库“独立游戏”分类。
- 每款游戏当前保存一套预设；导入与游戏 EXE 匹配的 Nucleus `.js` handler。
- 可选择左右或上下分屏，并设置游戏卡片启动策略：
  - 每次启动时询问
  - 直接启动
  - 分屏启动
- 分屏启动需要两个 XInput 手柄；画面尺寸不足或 handler 缺失时会阻止启动并说明原因。
- Nucleus 运行组件随包分发，handler 由玩家自行下载导入。

---

## 6. 手柄映射

### 配置模型

- 设置 → 游戏播放 → 手柄映射。
- 配置数量不限，名称唯一，长度 1–24。
- 每套配置包含两个独立手柄槽位。
- 新配置默认两个槽位均为空。
- 编辑器仅使用鼠标；实体手柄按键只用于绑定。
- 多个手柄输入可绑定同一键，一个输入只能绑定一个键。
- 支持主键盘、小键盘、方向键、Shift/Ctrl/Alt 和 Space。
- Esc、F1–F12 不可映射；Caps Lock 仅作为布局占位。
- 摇杆死区 0.5，扳机阈值 0.35。
- 不支持组合键、连发和宏。

### JSON 导入导出

- 映射页提供“导出”“导入”。
- 文件为带 `format`、`version`、`appVersion` 和 `profiles` 的 UTF-8 JSON。
- 导入文件上限 2 MB，严格校验配置格式和键位。
- 采用无损合并：
  - 相同 ID 更新。
  - 完全相同跳过。
  - 同名但内容不同自动生成唯一名称。
  - 无效配置跳过并计数。

### Ruffle 映射

- Ruffle 顶部菜单顺序为：强制全屏 → 强制居中 → 沉浸模式 → 重新加载 → 手柄映射。
- “强制居中”按游戏保存，将 SWF 按原始宽高比放到可用区域中央，关闭后恢复默认布局。
- “沉浸模式”隐藏 Ruffle 顶栏并让游戏画面占满窗口；按 Esc 先退出沉浸模式，只有退出后仍是全屏时再次按 Esc 才返回大厅。
- 新增菜单功能默认插入沉浸模式与手柄映射之间。
- 映射按游戏记忆；切换配置立即生效，不重新载入 SWF。
- 超过 5 套配置时二级菜单独立滚动。
- 菜单打开、失焦、最小化、切换配置、手柄断开和退出时释放按键。

### 外部 Flash 映射

适用于 Flash 分类中的 EXE、解析后的 LNK 和内置 Flash Player。

```text
Electron 主进程
  ├─ 托盘、透明 Web 菜单和配置
  └─ stdin/stdout JSON
        │
GameDeck.InputBridge.exe
  ├─ 约 67 Hz XInput 轮询
  ├─ 目标 PID 前台判断
  ├─ SendInput 键盘注入
  └─ 焦点恢复与按键释放
```

- 只跟踪启动时得到的明确 PID。
- 只有目标进程窗口处于前台时才发送按键。
- 托盘仅在兼容游戏运行期间存在。
- 单击托盘恢复 GameDeck，右键打开与 Ruffle 风格一致的透明 Web 映射弹窗。
- 菜单和 Tooltip 显示配置名、“等待游戏窗口”或“映射不可用”。
- 菜单打开时释放按键，游戏重新获得前台后自动恢复。
- 同一时间只维护一个外部映射会话。
- 不支持提权游戏、UIPI 绕过、反作弊、驱动级输入或另起进程的包装器。

---

## 7. Ruffle 说明

- 内置 Ruffle 0.8.0；SWF 播放器也可选择随包分发的 Ruffle Desktop 0.8.0。
- 固定主 SWF 所在目录作为外载资源根目录，并回退到快捷方式工作目录。
- 使用 Canvas 设备字体和 Windows CJK 字体回退。
- 顶部栏包含电量、实时时钟、返回、可选最小化、全屏、退出和游戏菜单。
- 音量条和静音按钮仅支持鼠标，不进入键盘/手柄焦点。
- 普通模式的菜单是预加载的透明覆盖视图，避免全屏切换闪烁；低资源模式按需创建并在关闭时销毁。
- 低资源模式使用 Ruffle 的 `low` 画质，自动渲染器保持不变；最小化、隐藏或菜单覆盖时暂停游戏，恢复后继续。
- 页面主题跟随大厅主题。
- F11 切换窗口全屏。全屏时 Esc 返回大厅；窗口模式下 Esc 不会退出游戏，以避免误触。

---

## 8. 数据与缓存

```text
data\
├─ layout.json           数据布局版本和迁移记录
├─ state\                设置、标签、收藏、映射和游戏时间
├─ cache\                图标、游戏目录、街机和 MAME 可重建缓存
├─ plugins\              已安装语言包
├─ covers\               用户封面
├─ saves\ruffle-profile\ Ruffle 存档
└─ runtime\              Electron、MAME 探测和临时运行文件
```

数据保存在源码目录或 `GameDeck.exe` 同级，不依赖 `%APPDATA%`。

- 旧版平面数据会按 `layout.json` 自动迁移，成功后删除旧副本。
- 扫描目录和游戏配置分开保存，设置、游戏时间和收藏写入不会重写完整目录缓存。
- 图标缓存记录源路径、大小、mtime 和提取器版本。
- 清除数据会重置配置和图标，但不会删除游戏文件。
- Ruffle 存档不会被“清除数据”删除。
- Flash Player 与 Ruffle 存档互不通用。
- 游戏时间使用 `runtimeVersion: 2`。

兼容敏感区域：

- 扫描缓存 schema
- 计时器 schema
- 快捷方式分类
- 递归游戏 ID
- Ruffle 会话菜单顺序
- 映射输入 ID 与 Windows 键码

---

## 9. 构建与打包

```powershell
npm run build:native   # C# 输入桥
npm run build:css      # Tailwind
npm run build:ui       # React / Vite
npm run build          # 完整目录版
```

单独打包：

```powershell
npm run dist           # dist\win-unpacked
npm run portable       # 单文件 portable
```

输出：

- `dist\win-unpacked\GameDeck.exe`：推荐日常使用
- `dist\win-unpacked\resources\native\GameDeck.InputBridge.exe`
- `dist\win-unpacked\resources\native\GameDeck.IconExtractor.exe`
- `dist\win-unpacked\resources\icon.ico`
- portable 单文件版本

`npm start`、`npm run selftest`、`npm run build`、`npm run dist` 和 `npm run portable` 都会自动检查并构建全部 C# 原生程序。

开发约束：

- 修改 `ui\src\` 后运行 `build:ui`。
- 修改 `main.js`、`preload.js` 或 `lib\` 后重启应用。
- 修改任一 C# 原生程序后运行 `build:native`，它会重新编译全部原生工具。
- 程序运行链禁止 PowerShell 和 BAT/CMD；生产实现使用 C#、Node.js 或其他正式编程语言。开发测试脚本不得打包或由应用调用。
- XInput 的左/右摇杆 `Y>0` 表示向上；浏览器 Gamepad API 的 `Y<0` 表示向上。两条输入路径不可直接共用 Y 轴判断。
- 仓库文本统一 LF，`.gitattributes` 使用 `text=auto eol=lf`。
- 不提交 `data\`、`dist\` 和 `node_modules\`。

---

## 10. 自测与回归

```powershell
npm run selftest
```

自测覆盖：

- 首页、Flash 分类、标签、设置和映射页截图。
- 侧卡、倒计时、音乐和 Ruffle。
- 街机分类、MAME 包状态、ROM 校验结果和 MAME 显示方式询问框。
- Flash 外部 EXE 的托盘会话。
- C# 输入桥 keyDown/keyUp。
- 暂停后恢复。
- 游戏退出后会话和托盘清理。

可设置：

- `GAMEDECK_DATA`：独立数据目录
- `GAMEDECK_LIBRARY`：测试游戏库
- `GAMEDECK_SHOTS`：截图输出目录
- `GAMEDECK_RUFFLE_TEST`：启动指定 SWF 做 Ruffle 测试
- `GAMEDECK_LOW_RESOURCE_TEST`：在外部游戏或 Ruffle 测试中强制低资源模式
- `GAMEDECK_RESOURCE_ONLY_TEST`：只运行低资源 Ruffle 生命周期快速测试
- `GAMEDECK_EXTERNAL_ONLY_TEST`：只运行低资源外部游戏挂起/恢复快速测试
- `GAMEDECK_EXTERNAL_MAPPING_TEST`：启用外部映射测试流程
- `GAMEDECK_EXTERNAL_TEST_RESULT`：测试游戏按键日志路径

---

## 11. 常见问题

- **Flash 游戏启动失败**：确认 `resources\flash\Flash Player.exe` 存在。
- **图标仍显示通用图标**：删除 `data\icons` 后重新启动；没有可读取图标资源时可手动设置封面。
- **手柄无法识别**：确认手柄处于 XInput 模式，老式 DirectInput 手柄暂不支持。
- **外部 Flash 映射没有反应**：确认游戏来自 Flash 分类、不是提权进程，并且游戏窗口处于前台；包装器另起不同 EXE 时不在支持范围。
- **托盘显示“映射不可用”**：检查 `resources\native\GameDeck.InputBridge.exe`，或重新执行 `npm run build:native`。
- **开机自启动失败**：需要管理员权限和 UAC 确认，计划任务名称为 `GameDeck`。
- **清除数据后游戏还在**：清除的是启动器数据，不会删除游戏文件。

---

## 12. 已知限制

- 街机首版支持普通 ZIP ROM 集；CHD、软件列表和多磁盘切换尚未实现。
- 手柄以 XInput 为主，不支持 DirectInput 老手柄。
- 映射不支持组合键、连发、宏或运行时变速。
- 外部映射不支持提权、反作弊、UIPI 绕过和驱动级拦截。
- 外部映射只跟踪启动返回的明确 PID。
- 封面只支持本地图片，不联网抓取。
- 拼音首字母基于系统中文排序推导，多音字取主读音。
- 繁体界面使用 OpenCC `cn → twp` 离线转换；游戏名、标签、映射名和本地路径保持原文。
- 当前以绿色目录版为主，未制作安装器。

---

## 13. 技术交接

### 当前状态

- 状态整理日期：**2026-12-06**
- `renderer\` 已从最新 `ui\src\` 构建。
- C# 输入桥已替换原 PowerShell 输入热路径。
- Windows EXE/LNK 图标提取已由 PowerShell 内嵌脚本迁移为独立 C# `GameDeck.IconExtractor.exe`，继续输出 256×256 RGBA PNG。
- 目录版已成功生成并验证资源和原生 EXE 路径。
- MAME 0.289 与 MAMEUI 0.277 的机器元数据读取、`3countb` ROM 校验和街机包快捷方式解析已通过本地验证。

### 已验证

- 游戏库扫描、快捷方式、分类、收藏、搜索、筛选和分页。
- 设置分组、手柄焦点顺序、侧卡和隐藏内容恢复。
- 图标提取、透明通道、v6 缓存和按图标即时推送。
- Ruffle 0.8.0、外载资源、窗口控制、手柄映射和重载。
- 映射配置保存、JSON 导入导出和冲突合并。
- 简体中文、繁体中文、英文切换，以及语言配置持久化。
- C# XInput 输入桥开发版与打包版启动。
- 测试 Flash EXE 收到 keyDown/keyUp。
- 托盘随外部游戏退出销毁，映射会话和按键正确清理。
- 打包版定时自动启动、清除数据后的缓存重试和 SWF 快捷方式启动。
- 超大游戏库扫描和长时间音乐播放。
- 两个真实手柄在两个映射槽位中的输入。
- 旧收藏和标签在递归目录 ID 规则下的兼容性。

### 仍需实机验证

- 不同品牌 XInput 手柄兼容性。
- 真实 Flash EXE/Flash Player 游戏兼容性。
- 管理员权限游戏、独占输入和反作弊场景。
- 多台笔记本/掌机的电量和充电状态。
- Ruffle 长时间回归。

### 关键文件

- `main.js`：窗口、托盘、外部映射会话、Ruffle 和 IPC。
- `native\GameDeck.InputBridge\Program.cs`：XInput、SendInput 和前台窗口判断。
- `native\GameDeck.IconExtractor\Program.cs`：Shell 图标提取、HICON 转换和透明 PNG 输出。
- `scripts\build-input-bridge.js` / `build-icon-extractor.js`：C# 编译流程。
- `lib\controller-mapping.js`：映射模型、输入 ID、Windows VK 和导入合并。
- `lib\arcade.js`：MAME 包发现、元数据缓存、ROM 校验和街机游戏模型。
- `ui\src\i18n.js` / `lib\i18n.js`：三语言翻译、OpenCC 简繁转换和主进程文本。
- `lib\icons.js` / `lib\windows-icon.js`：图标缓存及 C# 图标进程客户端。
- `ui\src\controllerMapping.jsx`：映射列表、编辑器、导入导出。
- `ui\src\RuffleMenu.jsx`：Ruffle 游戏菜单。
- `ui\src\components.jsx`：大厅、设置、分页和游戏卡片。
- `renderer\assets\app.js`：生成文件，不直接编辑。

### 接手步骤

```powershell
cd D:\Work\Electron\GameDeck
npm install
npm run build:native
npm run build:css
npm run build:ui
npm run selftest
npm run dist
```

主进程、preload、C# 桥或 UI 构建更新后，必须关闭并重启运行中的 GameDeck。

### 配置兼容

- 新配置默认 `showLargeCursor=false`、`cursorSize=48`、`showBattery=true`、`showMinimizeButton=true`、`flashLauncher=ruffle`。
- 新配置默认 `resourceMode=auto`；用户显式选择 `normal` 或 `low` 后不再被自动判定覆盖。
- 新配置默认 `language=zh-CN`，支持 `zh-CN`、`zh-TW`、`en`。
- 已有配置中的显式值优先。
- 手柄配置保存在 `controllerProfiles`。
- 每游戏映射保存在 `games[id].controllerProfileId`。
- 清除数据会移除映射，但保留游戏文件和 Ruffle 存档。
