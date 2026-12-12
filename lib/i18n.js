'use strict';

let language = 'zh-CN';
let pluginCore = {};
let toTraditional = null;

function translateTraditional(value) {
  if (!toTraditional) {
    const { Converter } = require('opencc-js');
    toTraditional = Converter({ from: 'cn', to: 'twp' });
  }
  return toTraditional(value);
}

const EN = {
  '游戏大厅': 'GameDeck',
  '返回大厅': 'Back to library',
  '退出 GameDeck': 'Quit GameDeck',
  'GameDeck 正在等待游戏退出': 'GameDeck is waiting for the game to exit',
  '选择游戏库文件夹': 'Choose game library folder',
  '选择新建游戏库的位置': 'Choose where to create the game library',
  '在这里新建游戏库': 'Create library here',
  '选择已有游戏库文件夹': 'Choose an existing game library folder',
  '使用这个文件夹': 'Use this folder',
  'Nucleus handler': 'Nucleus handler',
  '导出手柄映射配置': 'Export controller mappings',
  '导入手柄映射配置': 'Import controller mappings',
  '导出街机键位方案': 'Export arcade input profiles',
  '导入街机键位方案': 'Import arcade input profiles',
  'JSON 配置': 'JSON profile',
  '选择封面图片': 'Choose cover image',
  '图片': 'Images',
  '选择倒计时铃声': 'Choose countdown ringtone',
  '音频': 'Audio',
  '请选择可播放的音频文件': 'Choose a playable audio file.',
  '指定启动文件': 'Choose launch file',
  '程序': 'Programs',
  '全部文件': 'All files',
  '映射不可用': 'Mapping unavailable',
  '不使用映射': 'No mapping',
  '等待游戏窗口': 'Waiting for game window',
  '映射': 'Mapping',
  '已应用手柄映射': 'Controller mapping applied',
  '正在重新加载游戏…': 'Reloading game…',
  '已关闭手柄映射': 'Controller mapping disabled',
  '未知错误': 'Unknown error',
  '找不到这个游戏': 'Game not found',
  '内置 Ruffle 运行时缺失，请重新解压完整绿色包':
    'The bundled Ruffle runtime is missing. Restore the complete portable package.',
  'SWF 文件不存在（可能已被移动或删除）':
    'The SWF file does not exist or has been moved.',
  '游戏文件不存在（可能已被移动或删除）':
    'The game file does not exist or has been moved.',
  '请选择 Flash Player、内置 Ruffle 或 Ruffle':
    'Choose Flash Player, built-in Ruffle, or Ruffle.',
  'Ruffle 缺失，请重新解压完整绿色包':
    'Ruffle is missing. Restore the complete portable package.',
  '请选择全屏或窗口': 'Choose fullscreen or windowed mode',
  '街机游戏由 MAME 启动，不能指定自定义启动文件':
    'Arcade games launch through MAME and cannot use a custom launch file.',
  '内置 Flash Player 缺失，请重新解压完整绿色包':
    'The bundled Flash Player is missing. Restore the complete portable package.',
  '配置名称需要 1–24 个字符': 'The profile name must be 1–24 characters.',
  '配置名称已存在': 'That profile name already exists.',
  '配置内容无效': 'Invalid profile content.',
  '手柄映射配置不存在': 'Controller mapping profile not found.',
  '配置文件超过 2 MB，无法导入': 'The profile file exceeds 2 MB.',
  '配置文件不是有效的 JSON': 'The profile file is not valid JSON.',
  '不是受支持的 GameDeck 手柄映射配置':
    'This is not a supported GameDeck controller mapping file.',
  '街机键位方案名称需要 1–30 个字符':
    'The arcade input profile name must be 1–30 characters.',
  '街机键位方案名称已存在': 'That arcade input profile name already exists.',
  '街机键位方案内容无效': 'Invalid arcade input profile content.',
  '所选街机键位方案不存在': 'The selected arcade input profile does not exist.',
  '街机键位方案不存在': 'Arcade input profile not found.',
  '请选择有效的街机键位 JSON 文件':
    'Choose a valid arcade input JSON file.',
  '街机键位配置文件超过 8 MB，无法导入':
    'The arcade input profile file exceeds 8 MB.',
  '街机键位配置文件不是有效的 JSON':
    'The arcade input profile file is not valid JSON.',
  '不是受支持的 GameDeck 街机键位配置':
    'This is not a supported GameDeck arcade input profile file.',
  '只有街机游戏支持 MAME 键位方案':
    'Only arcade games support MAME input profiles.',
  '数据目录校验失败，已取消清除': 'Data directory validation failed. Clearing was cancelled.',
  '拒绝对根目录执行清除': 'Refusing to clear the filesystem root.',
  'Ruffle 会话已结束': 'The Ruffle session has ended.',
  '缺少游戏标识': 'Missing game ID.',
  '标签名不能为空': 'Tag name cannot be empty.',
  '安装语言包': 'Install language pack',
  'GameDeck 语言包': 'GameDeck language pack',
  '卸载语言包': 'Uninstall language pack',
  '卸载': 'Uninstall',
  '取消': 'Cancel',
  '提供界面语言': 'Provide an interface language',
  '请选择有效的语言包 ZIP 文件': 'Choose a valid language-pack ZIP file.',
  '请选择有效的手柄映射 JSON 文件':
    'Choose a valid controller-mapping JSON file.',
  '插件不能覆盖 GameDeck 内置语言':
    'Plugins cannot override GameDeck built-in languages.',
};

function setLanguage(next) {
  language =
    typeof next === 'string' && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(next)
      ? next
      : 'zh-CN';
}

function setPluginTranslations(translations) {
  pluginCore =
    translations && typeof translations === 'object' && !Array.isArray(translations)
      ? translations
      : {};
}

function translate(value) {
  const text = String(value ?? '');
  if (!text || language === 'zh-CN') return text;
  if (language === 'zh-TW') return translateTraditional(text);
  if (EN[text]) return EN[text];
  if (typeof pluginCore[text] === 'string') return pluginCore[text];
  if (text.startsWith('映射：')) return `Mapping: ${text.slice(3)}`;
  return text;
}

module.exports = { setLanguage, setPluginTranslations, translate };
