import { useLayoutEffect } from 'react';
import { Converter } from 'opencc-js';

export const SUPPORTED_LANGUAGES = ['zh-CN', 'zh-TW', 'en'];

export const LANGUAGE_OPTIONS = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'zh-TW', label: '繁体中文' },
  { value: 'en', label: 'English' },
];

const EN = {
  '游戏大厅': 'GameDeck',
  '电视端游戏启动器': 'TV game launcher',
  '游戏库': 'Game library',
  '独立游戏': 'Indie Games',
  'Flash游戏': 'Flash Games',
  '街机游戏': 'Arcade Games',
  '单机 · 大型 · 独立': 'Standalone · Premium · Indie',
  'SWF · 童年 · 00后': 'SWF · Retro · Classic',
  '模拟器 · 街机 · 经典': 'Emulator · Arcade · Classic',
  '当前选中': 'Selected',
  '手柄': 'Controller',
  '手柄键位提示': 'Controller hints',
  '游戏分页': 'Game pagination',
  '上一页': 'Previous page',
  '下一页': 'Next page',
  '输入页码跳转': 'Go to page',
  '跳转': 'Go',
  '切换主题': 'Switch theme',
  '设置': 'Settings',
  '最小化': 'Minimize',
  '全屏 / 窗口': 'Fullscreen / window',
  '退出游戏大厅': 'Exit GameDeck',
  '退出 GameDeck': 'Quit GameDeck',
  'GameDeck 正在等待游戏退出': 'GameDeck is waiting for the game to exit',
  '欢迎来到游戏大厅': 'Welcome to GameDeck',
  '手柄映射、游戏分屏与街机键位修改，让大屏游戏更尽兴':
    'Controller mapping, split-screen play, and arcade remapping make big-screen gaming better.',
  '连接手柄，保存双人或单人键位配置':
    'Connect controllers and save one- or two-player mappings.',
  '游戏分屏': 'Split-screen games',
  '两个手柄分别控制两个游戏实例，分屏畅玩':
    'Two controllers control two game instances in split-screen.',
  '街机键位修改': 'Arcade remapping',
  '为 MAME 游戏调整键位并管理输入方案':
    'Remap MAME games and manage arcade input profiles.',
  '所选目录中已存在「GameDeck游戏库」，请使用“选择已存在游戏库”':
    'The selected folder already contains GameDeck游戏库. Use "Choose existing game library" instead.',
  '新建游戏库': 'Create game library',
  '选择已存在游戏库': 'Choose existing game library',
  '正在新建游戏库': 'Creating game library',
  '请选择新游戏库所在文件夹…': 'Choose where to create the game library…',
  '指定一个游戏库文件夹，每次启动都会自动扫描，新的游戏会自动出现在仓库里':
    'Choose a game library folder. It is scanned on every launch and new games appear automatically.',
  '把快捷方式、exe、swf 放进对应文件夹': 'Put shortcuts, EXE, and SWF files in the matching folders.',
  'SWF 会用内置播放器启动': 'SWF games use the bundled player.',
  '释放以添加游戏': 'Drop to add games',
  '正在添加游戏…': 'Adding games…',
  '没有读取到拖入的文件': 'No dropped files were readable.',
  '没有添加游戏，请检查文件类型或是否已存在。':
    'No games were added. Check the file types or whether they already exist.',
  '快捷方式目标不存在': 'The shortcut target does not exist.',
  '快捷方式目标类型不支持': 'The shortcut target type is not supported.',
  '该页面不支持这个文件类型': 'This page does not support this file type.',
  '选择游戏库文件夹': 'Choose game library folder',
  '正在导入游戏库': 'Importing game library',
  '正在读取游戏库内容…': 'Reading game library…',
  '等待选择文件夹': 'Waiting for folder selection',
  '正在准备扫描': 'Preparing scan',
  '搜索游戏': 'Search games',
  '分类': 'Categories',
  '电源': 'Power',
  '收藏': 'Favorites',
  '清除筛选': 'Clear filters',
  '搜索结果': 'Search results',
  '只看收藏': 'Favorites only',
  '按分类筛选': 'Filtered by category',
  '没有匹配的游戏': 'No matching games',
  '换个关键词，或者清除筛选。': 'Try another keyword or clear the filters.',
  '我的收藏': 'My favorites',
  '右键游戏可以收藏或取消收藏': 'Right-click a game to add or remove it from favorites.',
  '个游戏': 'games',
  '返回大厅': 'Back to library',
  '这个分类还是空的': 'This category is empty',
  '把游戏放进对应的文件夹后点「重新扫描」。':
    'Add games to the matching folder, then select Rescan.',
  '重新扫描': 'Rescan',
  '设置标签': 'Set tags',
  '分类筛选': 'Filter by tag',
  '选择分类筛选首页游戏': 'Select categories to filter home games',
  '可多选，多个分类取交集': 'Select multiple; results must match every category',
  '清空分类': 'Clear categories',
  '清空分类，手柄 X': 'Clear categories, controller X',
  '还没有自定义分类，右键游戏可以设置分类。':
    'No custom categories yet. Right-click a game to set categories.',
  '选择游戏': 'Choose game',
  '多选时取交集，只显示同时符合的游戏':
    'Multiple selections show only games that match every tag.',
  '关闭': 'Close',
  '自定义标签': 'Custom tags',
  '重命名': 'Rename',
  '删除': 'Delete',
  '还没有标签。在下面新建一个吧。': 'No tags yet. Create one below.',
  '新建标签': 'New tag',
  '比如：双人、怀旧、解谜…': 'For example: co-op, retro, puzzle…',
  '添加': 'Add',
  '清除全部筛选': 'Clear all filters',
  '完成': 'Done',
  '开启': 'On',
  '游戏库文件夹': 'Game library folder',
  '尚未设置': 'Not configured',
  '选择文件夹': 'Choose folder',
  '打开目录': 'Open folder',
  '外观与窗口': 'Appearance and window',
  '界面语言': 'Language',
  '资源模式': 'Resource mode',
  '自动': 'Auto',
  '普通': 'Normal',
  '低资源': 'Low resource',
  '简体中文 / 繁体中文 / English': 'Simplified · Traditional · English',
  '简体中文': '简体中文',
  '繁体中文': '繁體中文',
  '显示大光标': 'Show large cursor',
  '使用圆润的游戏风格指针':
    'Use a rounded, game-style pointer throughout the GameDeck interface.',
  '封面完全填充': 'Fill covers completely',
  '开启后自动图标和手动封面铺满整个卡片':
    'Automatic icons and custom covers fill the entire game card.',
  '彩色默认图标': 'Colorful default icons',
  '没有图标时使用彩色背景；关闭时浅色为白底黑字，暗色为黑底白字':
    'Use a colorful fallback background when no icon is available; turn this off for black text on white in light mode and white text on black in dark mode.',
  '主题': 'Theme',
  '跟随系统 / 浅色 / 深色': 'System / Light / Dark',
  '跟随': 'System',
  '浅色': 'Light',
  '深色': 'Dark',
  '全屏模式': 'Display mode',
  '按 F11 或这里切换全屏 / 窗口': 'Press F11 or use this setting to switch fullscreen/window.',
  '全屏': 'Fullscreen',
  '窗口': 'Window',
  '显示设备电量': 'Show battery status',
  '首页和 Ruffle 顶栏显示笔记本等设备的电量':
    'Show battery status in the GameDeck and Ruffle top bars.',
  '显示': 'Show',
  '隐藏': 'Hide',
  '显示最小化按钮': 'Show minimize button',
  '在大厅和 Ruffle 顶栏显示最小化按钮':
    'Show the minimize button in the GameDeck and Ruffle top bars.',
  '首页布局': 'Home layout',
  '首页显示我的收藏': 'Show favorites on home',
  '关闭后仍可使用「收藏」筛选': 'Favorites remain available from the filter.',
  '首页显示时钟': 'Show clock on home',
  '开启后启动 5 秒切换为当前时间':
    'After launch, the greeting switches to the current time after 5 seconds.',
  '侧边卡片功能': 'Home side card',
  '选择首页右侧卡片显示的内容': 'Choose what appears in the right-side card.',
  '不显示': 'None',
  '游戏时间': 'Game time',
  '倒计时': 'Countdown',
  '音乐播放器': 'Music player',
  '倒计时默认时长': 'Default countdown duration',
  '分钟': 'minutes',
  '5–120 分钟，每档 5 分钟': '5–120 minutes in 5-minute steps.',
  '倒计时铃声': 'Countdown ringtone',
  '默认铃声': 'Default ringtone',
  '· 支持 MP3、WAV、FLAC、OGG、M4A、AAC、OPUS':
    '· Supports MP3, WAV, FLAC, OGG, M4A, AAC, and OPUS',
  '选择音乐': 'Choose music',
  '恢复默认': 'Use default',
  '自动播放': 'Autoplay',
  '启动 GameDeck 后自动播放；游戏退出返回大厅后继续播放':
    'Play automatically when GameDeck starts and resume after a game exits.',
  '自动暂停': 'Auto-pause',
  '启动游戏时暂停音乐；关闭后启动游戏仍会继续播放':
    'Pause music when a game launches. When off, music keeps playing.',
  '音乐音量': 'Music volume',
  '0–100%，拖动或使用方向键调节':
    '0–100%; drag the slider or use the arrow keys.',
  '打开音乐文件夹': 'Open music folder',
  '打开游戏库根目录下的 music 文件夹；不存在时自动创建':
    'Open the music folder under the game-library root, creating it when missing.',
  '打开文件夹': 'Open folder',
  '打开音乐文件夹失败': 'Failed to open the music folder',
  '显示电源菜单按钮': 'Show power menu button',
  '在首页分类右侧显示电源图标': 'Show the power icon next to the home categories.',
  '游戏播放': 'Game playback',
  'SWF 播放器': 'SWF player',
  '只影响 SWF 游戏；内置为页面播放器，Ruffle 使用随包分发的 ruffle.exe':
    'Affects SWF games only. Built-in is the in-page player; Ruffle uses the bundled ruffle.exe.',
  '内置': 'Built-in',
  'MAME 显示方式': 'MAME display mode',
  '全屏、窗口，或每次启动街机游戏时询问':
    'Use fullscreen, windowed mode, or ask on every arcade launch.',
  '每次询问': 'Ask every time',
  '资源缺失': 'resource missing',
  '正常': 'Available',
  '缺失': 'Missing',
  '手柄映射': 'Controller mapping',
  '为swf游戏/exe游戏保存手柄键位配置，最多两个手柄；保存后可在游戏菜单/系统托盘选择配置':
    'Save keyboard mappings for SWF and external EXE games, with up to two controllers.',
  '管理配置': 'Manage profiles',
  '分屏预设': 'Split-screen presets',
  '为独立游戏配置handler、双人分屏方向与启动策略':
    'Configure handlers, two-player layouts, and launch behavior for indie games.',
  '管理预设': 'Manage presets',
  '为独立游戏配置handler、双人分屏方向与启动策略。':
    'Configure handlers and launch presets for indie games.',
  '分屏运行组件正常': 'Split-screen runtime available',
  '分屏运行组件缺失': 'Split-screen runtime missing',
  '搜索独立游戏': 'Search indie games',
  '没有匹配的独立游戏': 'No matching indie games',
  '游戏必须位于游戏库的“独立游戏”分类下。':
    'The game must be in the Indie Games category.',
  '选择一个独立游戏': 'Choose an indie game',
  '每款游戏只能保存一套分屏预设。':
    'Each game can store one split-screen preset.',
  '未配置': 'Not configured',
  'handler缺失': 'Handler missing',
  '导入handler': 'Import handler',
  '更换handler': 'Replace handler',
  '查看handler': 'View handler',
  '无法打开分屏handler。': 'Unable to open the split-screen handler.',
  '尚未选择 Nucleus handler': 'No Nucleus handler selected',
  '只接受与游戏 EXE 匹配的单个 .js 文件，原文件不会被复制。':
    'Accepts one .js file matching the game EXE. The original file is not copied.',
  '分屏方向': 'Split layout',
  '左右分屏': 'Side by side',
  '上下分屏': 'Stacked',
  '玩家 1 在左，玩家 2 在右': 'Player 1 left, player 2 right',
  '玩家 1 在上，玩家 2 在下': 'Player 1 top, player 2 bottom',
  '游戏卡片启动策略': 'Game card launch behavior',
  '每次启动时询问': 'Ask every launch',
  '直接启动': 'Launch normally',
  '分屏启动': 'Launch split-screen',
  '“直接启动”打开一个普通游戏实例；“分屏启动”启动两个实例；“每次启动时询问”每次显示选择弹窗。':
    'Normal launch opens one game; split-screen launch opens two; Ask shows a choice every time.',
  '玩家 1': 'Player 1',
  '玩家 2': 'Player 2',
  'Terraria 无边框窗口': 'Terraria borderless window',
  '写入 handler 的 Borderless 选项，推荐开启。':
    'Writes the handler Borderless option. Recommended.',
  '保存预设': 'Save preset',
  '保存成功': 'Saved successfully',
  '删除预设': 'Delete preset',
  '已引用原目录中的分屏handler。': 'Linked the split-screen handler from its original folder.',
  '已改用新目录中的分屏handler。': 'Switched to the split-screen handler in the new folder.',
  '请先导入有效的分屏handler。': 'Import a valid split-screen handler first.',
  '分屏预设已保存。': 'Split-screen preset saved.',
  '保存分屏预设失败。': 'Failed to save the split-screen preset.',
  '删除分屏预设？': 'Delete split-screen preset?',
  '更换分屏handler？': 'Replace the split-screen handler?',
  '确认更换': 'Replace',
  '选择游戏启动方式': 'Choose how to launch the game',
  '按 B / Esc 取消启动': 'Press B / Esc to cancel',
  '正在启动分屏游戏': 'Starting split-screen game',
  '正在创建实例、分配手柄并安排窗口…':
    'Creating instances, assigning controllers, and arranging windows…',
  '两个游戏窗口已就绪。': 'Both game windows are ready.',
  '取消启动': 'Cancel launch',
  '分屏启动失败': 'Split-screen launch failed',
  '分屏游戏已启动': 'Split-screen game started',
  '分屏游戏已退出，欢迎回来': 'Split-screen game exited',
  '已取消分屏启动': 'Split-screen launch cancelled',
  '街机键位': 'Arcade input mapping',
  '为 MAME 街机游戏配置键盘与双手柄输入，支持全部游戏输入字段':
    'Configure keyboard and dual-controller input for MAME arcade games.',
  '管理方案': 'Manage profiles',
  '新建方案': 'New profile',
  '管理街机游戏的键位方案；为游戏选择方案或编辑现有方案。':
    'Manage arcade input profiles, assign a profile to a game, or edit an existing profile.',
  '返回设置': 'Back to settings',
  '打开街机游戏，配置 MAME 的全部输入字段；键盘与手柄可同时生效。':
    'Open an arcade game to configure its MAME input fields. Keyboard and controller input can be active together.',
  '街机键位方案': 'Arcade input profiles',
  '导出全部': 'Export all',
  '配置': 'Configure',
  '还没有可配置的街机游戏': 'No arcade games available',
  '请先打开街机分类，完成 MAME 包扫描。':
    'Open the Arcade Games category and finish the MAME package scan first.',
  '游戏列表': 'Game list',
  'MAME 完整字段': 'Complete MAME fields',
  '标准字段回退': 'Standard field fallback',
  '重新读取': 'Refresh',
  '读取中…': 'Loading…',
  '此游戏使用的方案': 'Profile used by this game',
  '不使用 GameDeck 方案': 'No GameDeck profile',
  '方案缺失，回退默认': 'Profile missing; using default',
  '默认方案': 'Default profile',
  '使用默认': 'Use default',
  '不使用方案': 'Do not use a profile',
  '新建游戏方案': 'New game profile',
  '用于此游戏': 'Use for this game',
  '正在使用': 'In use',
  '编辑': 'Edit',
  '导出': 'Export',
  '删除街机键位方案？': 'Delete arcade input profile?',
  '重命名街机键位方案': 'Rename arcade input profile',
  '编辑街机键位方案': 'Edit arcade input profile',
  '新建街机键位方案': 'New arcade input profile',
  '方案名称': 'Profile name',
  '保存': 'Save',
  '保存中…': 'Saving…',
  '搜索输入名称、类型或片段': 'Search input name, type, or binding',
  '仅看未覆盖': 'Unmapped only',
  '没有匹配的输入字段': 'No matching input fields',
  '恢复继承': 'Restore inherited',
  '禁用此输入': 'Disable input',
  '反向': 'Reverse',
  '键盘增量': 'Keyboard increment',
  '键盘减量': 'Keyboard decrement',
  '手柄轴': 'Controller axis',
  '选择键盘增量键': 'Choose increment key',
  '选择键盘减量键': 'Choose decrement key',
  '选择键盘键': 'Choose keyboard key',
  '手柄输入': 'Controller input',
  '选择一个输入字段': 'Choose an input field',
  '正在编辑默认方案；保存后应用到未单独指定方案的游戏。':
    'Editing the default profile. It applies to games without another profile.',
  '正在编辑游戏方案；保存后自动绑定到当前游戏。':
    'Editing a game profile. Saving binds it to the current game.',
  '有未保存的更改': 'Unsaved changes',
  '已保存': 'Saved',
  '放弃未保存的更改？': 'Discard unsaved changes?',
  '当前街机键位方案的修改尚未保存。':
    'Changes to this arcade input profile have not been saved.',
  '放弃': 'Discard',
  '游戏覆盖': 'Game override',
  '方案覆盖': 'Profile override',
  '通用规则': 'Common rule',
  'MAME 默认': 'MAME default',
  '继承 MAME': 'Inherit MAME',
  '已禁用': 'Disabled',
  '未绑定': 'Unbound',
  '增量': 'Increment',
  '减量': 'Decrement',
  '隐藏内容': 'Hidden content',
  '恢复': 'Restore',
  '没有隐藏的游戏': 'No hidden games',
  '辅助工具': 'Utility tools',
  'GameDeck 辅助工具': 'GameDeck utility tools',
  '获取封面和分屏预设handler':
    'Get cover art and split-screen preset handlers',
  '打开工具': 'Open tool',
  '打开辅助工具': 'Open utility tools',
  '辅助工具文件缺失': 'Utility tool file is missing',
  '已有辅助工具正在运行，请先关闭它':
    'GameDeckTools is already running. Close it before starting a managed session.',
  '打开辅助工具失败': 'Failed to open utility tools',
  '系统与数据': 'System and data',
  '开源协议许可': 'Open-source licenses',
  '查看 GameDeck 与第三方组件的许可证、来源和对应源码信息':
    'View licenses, sources, and corresponding source information for GameDeck and third-party components.',
  '查看许可': 'View licenses',
  '无法打开开源许可页': 'Failed to open the offline license page',
  '开机自启动（管理员）': 'Start with Windows (administrator)',
  '通过计划任务以最高权限启动，需要 UAC 确认':
    'Uses a scheduled task with elevated privileges. UAC confirmation is required.',
  '处理中…': 'Working…',
  '开机自启动': 'Start with Windows',
  '清除全部数据': 'Clear all data',
  '清除设置、标签、收藏、封面和图标缓存；保留游戏文件和 Ruffle 存档':
    'Clear settings, tags, favorites, covers, and icon cache. Games and Ruffle saves are kept.',
  '清除数据': 'Clear data',
  '启动游戏': 'Launch game',
  '删除无效快捷方式': 'Delete invalid shortcut',
  '删除无效快捷方式？': 'Delete invalid shortcut?',
  '快捷方式目标不存在或无法识别。只会删除这个 .lnk 文件。':
    'The shortcut target is missing or unsupported. Only this .lnk file will be deleted.',
  '已删除无效快捷方式': 'Invalid shortcut deleted',
  '取消收藏': 'Remove favorite',
  '加入收藏': 'Add favorite',
  '更换封面': 'Change cover',
  '移除封面': 'Remove cover',
  '指定启动文件': 'Choose launch file',
  '恢复默认启动': 'Use default launch',
  '打开所在文件夹': 'Open containing folder',
  '打开 ROM 所在文件夹': 'Open ROM folder',
  '从列表隐藏': 'Hide from list',
  '确定': 'OK',
  '取消': 'Cancel',
  '跳转页码': 'Go to page',
  '目标页码': 'Target page',
  '页': 'Page',
  '清空': 'Clear',
  '前往第': 'Go to page',
  '选择 Flash 播放器': 'Choose Flash player',
  '选择 SWF 播放器': 'Choose SWF player',
  '选择 MAME 显示方式': 'Choose MAME display mode',
  '按 B / Esc 取消启动': 'Press B / Esc to cancel',
  '查看 MAME 包': 'View MAME packages',
  '打开街机目录': 'Open arcade folder',
  'MAME 包状态': 'MAME package status',
  '未找到「街机游戏」目录': 'Arcade Games folder was not found',
  '还没有发现 MAME 包': 'No MAME packages found yet',
  '所有 MAME 包当前都不可用': 'No MAME package is currently usable',
  '请检查包入口和街机目录结构': 'Check the package entries and arcade folder structure.',
  '没有可用的街机游戏': 'No arcade games available',
  '正在扫描街机游戏…': 'Scanning arcade games…',
  '正在读取 MAME 包并校验 ROM 集。':
    'Reading MAME packages and verifying ROM sets.',
  '请把 mameui64_plus 文件夹或其目录快捷方式放进「街机游戏」目录。':
    'Put the mameui64_plus folder or a directory shortcut into the Arcade Games folder.',
  '请把 mame 文件夹或其目录快捷方式放进「街机游戏」目录。':
    'Put the mame folder or a directory shortcut into the Arcade Games folder.',
  '请把 MAMEUI 文件夹或它的目录快捷方式放进「街机游戏」目录。':
    'Put a MAMEUI folder or its directory shortcut into the Arcade Games folder.',
  '请把 MAME 文件夹或它的目录快捷方式放进「街机游戏」目录。':
    'Put a MAME folder or its directory shortcut into the Arcade Games folder.',
  '可用': 'Available',
  '使用上次目录': 'Using previous catalog',
  '缺少 mameui.exe': 'mameui.exe is missing',
  '缺少 mame.exe 或 mameui.exe': 'mame.exe or mameui.exe is missing',
  '缺少 roms 目录': 'roms folder is missing',
  '快捷方式无法解析': 'Shortcut cannot be resolved',
  '无法读取 MAME 元数据': 'Cannot read MAME metadata',
  '不可用': 'Unavailable',
  '尚未找到「街机游戏」目录': 'Arcade Games folder not found',
  ' 个 MAME 包正在使用上次成功目录':
    ' MAME packages are using their last successful catalog',
  '输入游戏名或拼音首字母': 'Enter a game name or pinyin initials',
  '输入游戏名 / 拼音首字母…': 'Game name / pinyin initials…',
  '个匹配': 'matches',
  '退格': 'Backspace',
  '外部 Flash 游戏': 'External Flash game',
  '外部 Flash 游戏菜单': 'External Flash game menu',
  '不使用映射': 'No mapping',
  '还没有保存的手柄映射配置': 'No saved controller mappings',
  '返回 GameDeck': 'Return to GameDeck',
  '游戏菜单': 'Game menu',
  '强制全屏': 'Force fullscreen',
  '强制居中': 'Force center',
  '沉浸模式': 'Immersive mode',
  '重新加载': 'Reload',
  '手柄映射配置': 'Controller mapping profiles',
  '返回游戏大厅': 'Back to game library',
  '返回': 'Back',
  '移动': 'Move',
  '确认': 'Confirm',
  '输入': 'Input',
  '选择': 'Select',
  '搜索': 'Search',
  '调节滑条': 'Adjust slider',
  '翻页': 'Change page',
  '游戏音量': 'Game volume',
  '取消静音': 'Unmute',
  '静音': 'Mute',
  '退出程序': 'Exit app',
  '保存多套键位配置，在 Ruffle 游戏菜单里按游戏选择。':
    'Save multiple profiles and choose one per game from the Ruffle menu.',
  '返回设置': 'Back to settings',
  '导出': 'Export',
  '导入': 'Import',
  '新建配置': 'New profile',
  '编辑': 'Edit',
  '还没有保存的手柄映射配置': 'No saved controller mappings',
  '可以新建配置，或从 JSON 文件导入之前保存的配置。':
    'Create a profile or import a previously exported JSON file.',
  '编辑手柄映射': 'Edit controller mapping',
  '新建手柄映射': 'New controller mapping',
  '配置名称': 'Profile name',
  '保存中…': 'Saving…',
  '保存': 'Save',
  '目标键': 'Target key',
  '现在按手柄按键即可绑定': 'Press a controller input to bind it.',
  '取消选择': 'Clear selection',
  '清除此键': 'Clear this key',
  '点击键盘上的键作为目标，再按手柄按键完成绑定':
    'Select a keyboard key, then press a controller input to bind it.',
  'Caps Lock 不可映射': 'Caps Lock cannot be mapped',
  '小键盘': 'Numpad',
  '方向键': 'Arrow keys',
  '点击键盘键，再按手柄按键；未连接的手柄槽位可点击左侧输入面板。':
    'Select a keyboard key, then press a controller input. Offline slots can use the palette on the left.',
  '最近输入': 'Last input',
  '放弃未保存的更改？': 'Discard unsaved changes?',
  '当前手柄映射的修改尚未保存。': 'The current controller mapping has not been saved.',
  '放弃': 'Discard',
  '按键': 'Buttons',
  '十字键': 'D-pad',
  '左摇杆': 'Left stick',
  '右摇杆': 'Right stick',
  '已连接': 'Connected',
  '未连接': 'Not connected',
  '使用鼠标面板': 'Use mouse palette',
  '未绑定': 'Unbound',
  '清除': 'Clear',
  '本次游戏时间': 'Session time',
  '当日游戏时间': 'Today',
  '时间到': 'Time is up',
  '暂停': 'Pause',
  '开始': 'Start',
  '重置': 'Reset',
  '首': 'tracks',
  '正在扫描音乐…': 'Scanning music…',
  '播放进度，仅支持鼠标操作': 'Playback progress; mouse only',
  '播放': 'Play',
  '下一首': 'Next track',
  '列表循环': 'Repeat all',
  '单曲循环': 'Repeat one',
  '随机播放': 'Shuffle',
  '不循环': 'No repeat',
  '操作失败': 'Operation failed',
  '夜深了，还来一局？': 'Late night. One more game?',
  '早上好，来一局？': 'Good morning. Ready to play?',
  '上午好，玩点什么？': 'Good morning. What are we playing?',
  '中午好，休息一下？': 'Good afternoon. Taking a break?',
  '下午好，来点轻松的？': 'Good afternoon. Something relaxing?',
  '傍晚好，今晚玩什么？': 'Good evening. What are we playing tonight?',
  '晚上好，今晚玩点什么？': 'Good evening. What are we playing tonight?',
  '元旦快乐，新的一年玩点什么？': 'Happy New Year. What are we playing?',
  '情人节快乐，来一局双人游戏？': 'Happy Valentine’s Day. Play a co-op game?',
  '妇女节快乐，今天玩点什么？': 'Happy Women’s Day. What are we playing?',
  '劳动节快乐，宅家来一局？': 'Happy Labor Day. Time for a game?',
  '儿童节快乐，来点轻松的小游戏？': 'Happy Children’s Day. Something light and fun?',
  '国庆快乐，宅家玩点什么？': 'Happy holiday. What are we playing at home?',
  '万圣夜快乐，来点刺激的？': 'Happy Halloween. Something spooky?',
  '平安夜快乐，来一局？': 'Christmas Eve. Ready for a game?',
  '圣诞快乐，来点 Flash 小游戏？': 'Merry Christmas. How about a Flash game?',
  '新春快乐，来一局怀旧小游戏？': 'Happy Lunar New Year. Play a nostalgic game?',
  '元宵节快乐，今晚玩点什么？': 'Happy Lantern Festival. What are we playing?',
  '端午安康，来一局？': 'Happy Dragon Boat Festival. Ready to play?',
  '七夕快乐，来一局双人游戏？': 'Happy Qixi. Play a co-op game?',
  '中秋快乐，赏月还是打游戏？': 'Happy Mid-Autumn Festival. Moon or games?',
  '重阳节快乐，来一局？': 'Happy Double Ninth Festival. Ready to play?',
  '除夕快乐，来一局跨年？': 'Lunar New Year’s Eve. Play into the new year?',
  '启动器加载失败': 'Failed to load GameDeck',
  '游戏已退出，欢迎回来': 'Game exited, welcome back',
  '已返回游戏大厅': 'Returned to GameDeck',
  '游戏启动失败': 'Game launch failed',
  '已开启开机自启动（管理员）': 'Start with Windows enabled',
  '已关闭开机自启动': 'Start with Windows disabled',
  '设置开机自启动失败': 'Failed to change Start with Windows',
  '正在重新扫描游戏库': 'Rescanning game library',
  '正在准备扫描游戏库…': 'Preparing to scan game library…',
  '启动失败': 'Launch failed',
  '关机失败': 'Shutdown failed',
  '重启失败': 'Restart failed',
  '确定退出游戏大厅？': 'Exit GameDeck?',
  '退出后不会关闭电脑。': 'The computer will stay on.',
  '清除全部数据？': 'Clear all data?',
  '数据已清除': 'Data cleared',
  '清除数据失败': 'Failed to clear data',
  '重命名游戏': 'Rename game',
  '只改显示名，不改文件名': 'Changes the display name only, not the file.',
  '重命名标签': 'Rename tag',
  '留空则保持不变': 'Leave blank to keep the current name',
  '删除标签？': 'Delete tag?',
  '手柄映射已保存': 'Controller mapping saved',
  '删除手柄映射？': 'Delete controller mapping?',
  '重命名手柄映射': 'Rename controller mapping',
  '映射不可用': 'Mapping unavailable',
  '等待游戏窗口': 'Waiting for game window',
  '映射': 'Mapping',
  '已应用手柄映射': 'Controller mapping applied',
  '配置名称需要 1–24 个字符': 'The profile name must be 1–24 characters.',
  '配置名称已存在': 'That profile name already exists.',
  '配置内容无效': 'Invalid profile content.',
  '手柄映射配置不存在': 'Controller mapping profile not found.',
  '配置文件超过 2 MB，无法导入': 'The profile file exceeds 2 MB.',
  '配置文件不是有效的 JSON': 'The profile file is not valid JSON.',
  '不是受支持的 GameDeck 手柄映射配置':
    'This is not a supported GameDeck controller mapping file.',
  '数据目录校验失败，已取消清除': 'Data directory validation failed. Clearing was cancelled.',
  '拒绝对根目录执行清除': 'Refusing to clear the filesystem root.',
  'Ruffle 会话已结束': 'The Ruffle session has ended.',
  'SWF 文件不存在（可能已被移动或删除）':
    'The SWF file does not exist or has been moved.',
  '游戏文件不存在（可能已被移动或删除）':
    'The game file does not exist or has been moved.',
  '请选择 Flash Player、内置 Ruffle 或 Ruffle':
    'Choose Flash Player, built-in Ruffle, or Ruffle.',
  'Ruffle 缺失，请重新解压完整绿色包':
    'Ruffle is missing. Restore the complete portable package.',
  '内置 Flash Player 缺失，请重新解压完整绿色包':
    'The bundled Flash Player is missing. Restore the complete portable package.',
  '内置 Ruffle 运行时缺失，请重新解压完整绿色包':
    'The bundled Ruffle runtime is missing. Restore the complete portable package.',
  '内置语言与已启用语言包提供的完整语言':
    'Built-in languages and complete languages supplied by enabled language packs.',
  '语言包插件': 'Language pack plugins',
  '管理语言包': 'Manage language packs',
  '安装语言包': 'Install language pack',
  '已安装语言包': 'Installed language packs',
  '更新语言包': 'Update language pack',
  '卸载语言包': 'Uninstall language pack',
  '停用语言包': 'Disable language pack',
  '启用语言包': 'Enable language pack',
  '还没有安装语言包': 'No language packs installed',
  '个语言包': 'language packs',
  '个语言': 'languages',
  '没有语言包说明': 'No language-pack description',
  '这个语言包没有提供说明。':
    'This language pack does not include a description.',
  '仅界面翻译': 'Interface translation only',
  '此包只提供界面翻译': 'This package only provides interface translations',
  '它不能启动程序、读写游戏、访问网络或安装主题。':
    'It cannot launch programs, access game data, use the network or install themes.',
  '非语言包或 API 版本不兼容':
    'Not a language pack or the API version is incompatible',
  '返回设置': 'Back to settings',
  '返回分类': 'Back to category',
  '已启用': 'Enabled',
  '已停用': 'Disabled',
  '启用': 'Enable',
  '卸载': 'Uninstall',
  '选择或拖入一个 GameDeck 语言包 ZIP 开始安装。':
    'Choose or drop a GameDeck language-pack ZIP to begin.',
  '处理中…': 'Working…',
  '读取中…': 'Loading…',
  '提供界面语言': 'Provide interface language',
  '语言包已安装': 'Language pack installed',
  '语言包安装失败': 'Language-pack installation failed',
  '语言包已启用': 'Language pack enabled',
  '语言包已停用': 'Language pack disabled',
  '语言包状态更新失败': 'Failed to update language-pack state',
  '语言包已卸载': 'Language pack uninstalled',
  '语言包卸载失败': 'Failed to uninstall language pack',
  '释放文件以导入': 'Drop a file to import',
  '释放 ZIP 以检查并安装语言包':
    'Drop the ZIP to inspect and install the language pack',
  '检查中…': 'Checking…',
  '请拖入有效的语言包 ZIP 文件': 'Drop a valid language-pack ZIP file.',
  '语言包检查失败': 'Language-pack inspection failed.',
  '选择语言包失败': 'Failed to choose a language pack.',
  '确认更新': 'Update',
  '确认安装': 'Install',
  '确认卸载': 'Uninstall',
  '释放 JSON 以导入手柄映射': 'Drop the JSON to import controller mappings',
  '请拖入手柄映射 JSON 文件': 'Drop a controller-mapping JSON file.',
  '请选择有效的语言包 ZIP 文件': 'Choose a valid language-pack ZIP file.',
  '请选择有效的手柄映射 JSON 文件':
    'Choose a valid controller-mapping JSON file.',
  '卸载后该语言会立即从语言选择中移除。游戏文件不受影响。':
    'The language is removed from the selector immediately. Game files are unaffected.',
  '停用':'Disable',
  '启用':'Enable',
  '卸载':'Uninstall',
  '安装':'Install',
  '更新':'Update',
  '光标大小':"Cursor Size",
  "px · 拖拽或方向键调节":"px · Drag or use arrow keys to adjust",
  "安装完整界面语言包": "Install complete interface language packs",
  "插件功能仅用于安装完整界面翻译":
    "Plugins are used only to install complete interface translations",
};

const EN_REPLACEMENTS = [
  ['检测到 ', 'Detected '],
  [' GB 内存，已自动启用低资源模式', ' GB memory; low-resource mode enabled automatically'],
  [' 个逻辑handler，已自动启用低资源模式', ' logical processors; low-resource mode enabled automatically'],
  ['已手动选择低资源模式', 'Low-resource mode selected manually'],
  ['已手动选择普通模式', 'Normal mode selected manually'],
  ['设备资源充足，使用普通模式', 'Sufficient resources; normal mode selected'],
  ['个游戏已经就位', ' games ready'],
  ['设备电量 ', 'Battery '],
  ['当前：', 'Current: '],
  ['映射：', 'Mapping: '],
  ['正在导入「', 'Importing “'],
  ['扫描完成，共 ', 'Scan complete: '],
  ['个游戏', 'games'],
  ['已添加 ', 'Added '],
  ['，跳过 ', ', skipped '],
  ['正在启动「', 'Launching “'],
  ['已启动 ', 'Launched '],
  ['已保存并校验：', 'Saved and verified: '],
  ['已收藏「', 'Added “'],
  ['」到收藏', '” to favorites'],
  ['已取消收藏「', 'Removed “'],
  ['为「', 'For “'],
  ['」选择标签', '” choose tags'],
  ['」会从所有游戏上移除。', '” will be removed from all games.'],
  ['」会从所有游戏中移除选择。', '” will be removed from all game selections.'],
  ['已跳转到第 ', 'Jumped to page '],
  [' 页', ''],
  ['关键词「', 'Keyword “'],
  ['」', '”'],
  ['当前第 ', 'Page '],
  [' 页，共 ', ' of '],
  [' 页 · 可直接键入或按方向键选择数字', ' · type or use arrow keys'],
  ['个游戏已经就位', 'games ready'],
  ['已处理 ', 'Processed '],
  [' 项', ' items'],
  ['倒计时默认时长 · ', 'Default countdown · '],
  [' 分钟', ' minutes'],
  ['手柄 1：', 'Controller 1: '],
  ['手柄 2：', 'Controller 2: '],
  [' 个键', ' keys'],
  ['已连接 · ', 'Connected · '],
  ['未连接 · 使用鼠标面板', 'Not connected · use mouse palette'],
  [' 个绑定', ' bindings'],
  ['已绑定 手柄 ', 'Bound controller '],
  ['已清除所有绑定到 ', 'Cleared all bindings for '],
  [' 的输入', ''],
  ['最近输入：手柄 ', 'Last input: controller '],
  ['最近输入：--', 'Last input: --'],
  ['已导出 ', 'Exported '],
  [' 套手柄映射配置', ' controller mappings'],
  ['导入完成：新增 ', 'Import complete: added '],
  ['，更新 ', ', updated '],
  ['，跳过 ', ', skipped '],
  ['，无效 ', ', invalid '],
  [' 条', ''],
  ['游戏音量 ', 'Game volume '],
  ['Ruffle 无法运行这个 SWF：', 'Ruffle cannot run this SWF: '],
  ['Ruffle 页面加载失败：', 'Ruffle page failed to load: '],
  ['Ruffle 启动失败：', 'Ruffle failed to start: '],
  ['手柄映射启动失败：', 'Controller mapping failed to start: '],
  [' 个 MAME 包可用', ' MAME packages available'],
  [' 个 MAME 包正在使用上次成功目录', ' MAME packages are using their last successful catalog'],
  [' 个不可用 ROM 集', ' unavailable ROM sets'],
  [' 个 ROM 集校验异常', ' ROM set verification errors'],
  [' 个校验异常', ' verification errors'],
  [' 个游戏', ' games'],
  [' · 隐藏 ', ' · Hidden '],
  ['正在校验 ', 'Verifying '],
  [' 个 ROM 集', ' ROM sets'],
  ['已隐藏 ', 'Hidden '],
  ['正在读取 MAME 包 · ', 'Reading MAME package · '],
  [' 个', ''],
];

let toTraditional = null;

let activeLanguage = 'zh-CN';
let pluginLocales = [];
let observer = null;
let translateQueued = false;
const textRecords = new WeakMap();
const attributeRecords = new WeakMap();
const TRANSLATED_ATTRIBUTES = ['title', 'placeholder', 'aria-label'];

function translateTraditional(value) {
  if (!toTraditional) {
    toTraditional = Converter({ from: 'cn', to: 'twp' });
  }
  return toTraditional(value);
}

function translateEnglish(value) {
  if (EN[value]) return EN[value];
  if (/^[\s\d·:：%+\-–—/()（）「」]*$/.test(value)) return value;
  let result = value;
  for (const [source, target] of EN_REPLACEMENTS) {
    result = result.split(source).join(target);
  }
  return result;
}

export function translate(value) {
  const text = String(value ?? '');
  if (!text || activeLanguage === 'zh-CN') return text;
  const leading = text.match(/^\s*/)?.[0] || '';
  const trailing = text.match(/\s*$/)?.[0] || '';
  const core = text.slice(leading.length, text.length - trailing.length);
  if (!core) return text;
  const pluginLocale = pluginLocales.find(
    (locale) => locale.language === activeLanguage,
  );
  const translated = pluginLocale?.core?.[core]
    ? pluginLocale.core[core]
    : activeLanguage === 'zh-TW'
      ? translateTraditional(core)
      : activeLanguage === 'en'
        ? translateEnglish(core)
        : core;
  return `${leading}${translated}${trailing}`;
}

export function getLanguage() {
  return activeLanguage;
}

function shouldSkip(node) {
  const parent = node.parentElement;
  return (
    !parent ||
    ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA'].includes(parent.tagName) ||
    parent.closest('[data-i18n-skip="true"]')
  );
}

function localizeTextNode(node) {
  if (shouldSkip(node)) return;
  const current = node.nodeValue || '';
  let record = textRecords.get(node);
  if (!record || current !== record.output) {
    record = { source: current, output: current };
    textRecords.set(node, record);
  }
  const next = translateNodeValue(record.source, node);
  record.output = next;
  if (current !== next) node.nodeValue = next;
}

function translateNodeValue(value, node) {
  const parent = node.parentElement;
  if (
    activeLanguage === 'en' &&
    parent?.closest('.settings-toggle') &&
    String(value).trim() === '关闭'
  ) {
    return String(value).replace('关闭', 'Off');
  }
  return translate(value);
}

function localizeElement(element) {
  if (element.closest('[data-i18n-skip="true"]')) return;
  for (const name of TRANSLATED_ATTRIBUTES) {
    if (!element.hasAttribute(name)) continue;
    let records = attributeRecords.get(element);
    if (!records) {
      records = {};
      attributeRecords.set(element, records);
    }
    const current = element.getAttribute(name) || '';
    let record = records[name];
    if (!record || current !== record.output) {
      record = { source: current, output: current };
      records[name] = record;
    }
    const next = translate(record.source);
    record.output = next;
    if (current !== next) element.setAttribute(name, next);
  }
}

function translateTree(root = document.body) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    localizeTextNode(root);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
  if (root.nodeType === Node.ELEMENT_NODE) localizeElement(root);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE) localizeTextNode(node);
    else localizeElement(node);
    node = walker.nextNode();
  }
}

function queueTranslation() {
  if (translateQueued) return;
  translateQueued = true;
  queueMicrotask(() => {
    translateQueued = false;
    translateTree(document.body);
    document.title = translate('游戏大厅');
  });
}

export function setLanguage(language) {
  const available = new Set([
    ...SUPPORTED_LANGUAGES,
    ...pluginLocales.map((locale) => locale.language),
  ]);
  activeLanguage = available.has(language) ? language : 'zh-CN';
  document.documentElement.lang = activeLanguage;
  document.documentElement.dataset.language = activeLanguage;
  queueTranslation();
}

export function setPluginLocales(locales) {
  pluginLocales = Array.isArray(locales) ? locales : [];
}

export function getLanguageOptions() {
  const options = [...LANGUAGE_OPTIONS];
  const seen = new Set(options.map((item) => item.value));
  for (const locale of pluginLocales) {
    if (seen.has(locale.language)) continue;
    seen.add(locale.language);
    options.push({ value: locale.language, label: locale.label });
  }
  return options;
}

export function useDocumentLanguage(language, locales) {
  useLayoutEffect(() => {
    setPluginLocales(locales);
    setLanguage(language);
    observer?.disconnect();
    observer = new MutationObserver(queueTranslation);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: TRANSLATED_ATTRIBUTES,
    });
    queueTranslation();
    return () => {
      observer?.disconnect();
      observer = null;
    };
  }, [language, locales]);
}
