# 亚克力定制作图插件（Acrylic Custom Plugins）

一套面向亚克力定制订单（冰箱贴、钥匙扣等）的 Adobe Illustrator 辅助插件，覆盖「图片配字 → 轮廓刀线 → 成品框架生成」三个环节。

- 平台：Windows + Adobe Illustrator
- 语言：简体中文界面
- 授权：**MIT License**，版权署名 **Simon Fang**
- **不需要授权码 / 验证码 / 周期授权**：本仓库版本已移除原授权校验，下载解压即可使用，也可离线运行

## 包含的插件

| 插件 | 版本 | 作用 | 入口文件 |
| --- | --- | --- | --- |
| [冰箱贴图片配字](plugins/01-fridge-magnet-caption/) | v2.0 | 按定制 SKU 匹配图片与 Excel，自动配字并排版，输出 AI / 预览 / 报告 | `冰箱贴图片配字.jsx` |
| [冰箱贴轮廓刀版](plugins/02-fridge-magnet-cutline/) | v1.1 | 给图文整体生成外轮廓刀线，按成品尺寸做圆角偏移，输出带刀线的 AI | `冰箱贴轮廓刀版生成.jsx` |
| [亚克力成品框架生成](plugins/03-acrylic-frame/) | v1.0 | 批量巡边、开钥匙孔、合并外轮廓并按网格排成成品框架 AI | `亚克力成品框架生成.jsx` |

推荐流程：**配字 → 人工核对修改 → 轮廓刀版 → 最终人工排版**；成品框架插件也可独立用于钥匙扣/无字冰箱贴的框架生成。

## 下载与安装

1. 打开本仓库的 [Releases](../../releases) 页面，下载对应插件的 ZIP 安装包。
2. 解压到一个固定的文件夹；**保留文件夹内的全部依赖文件**，不要只单独复制入口 `.jsx`。
3. 打开 Adobe Illustrator，菜单 `文件 > 脚本 > 其他脚本`，选择插件的入口 `.jsx` 即可运行。
4. 三个插件建议各自放在独立文件夹里；每个插件的依赖见各自目录下的 `README.md`。

也可以 `git clone` 本仓库后直接运行 `plugins/` 下的源码。

## 三个插件分别做什么

### 1. 冰箱贴图片配字 v2.0

- 输入：处理好的图片文件夹（文件名含定制 SKU，每单一张）+ 该批次定制内容 Excel（`.xlsx`，含 `定制SKU`、`文字内容`、`文字颜色`、`字体`）。
- 规则：字体/颜色逐单按 Excel；文字位于图片下方居中；文字宽度为图片宽度的 90%，字高随宽度自动调整；图文间距 1mm；成品最长边 8cm；成品之间横竖间距 2cm，每行 12 个；每张图各做一个成品。
- 输出：`冰箱贴图文_<时间>.ai`、`配字预览_<时间>.png`、`配字报告_<时间>.tsv`。
- 详细说明：[plugins/01-fridge-magnet-caption/README.md](plugins/01-fridge-magnet-caption/README.md)

### 2. 冰箱贴轮廓刀版 v1.1

- 输入：已核对、修改好的 `冰箱贴图文_*.ai`。
- 规则：把每个成品组（图片 + 文字）当作整体巡边偏移并合并外轮廓；再按成品实际尺寸做 `+3mm → -3mm` 圆角偏移，只保留最终刀线；不做最终排版、不开孔。
- 输出：只输出一个 `原文件名_带刀线_<时间>.ai`（原 AI 副本 + `刀线（轮廓刀版）` 图层），不覆盖原 AI。
- 详细说明：[plugins/02-fridge-magnet-cutline/README.md](plugins/02-fridge-magnet-cutline/README.md)

### 3. 亚克力成品框架生成 v1.0

- 输入：处理好的图片文件夹（文件名含定制 SKU）。
- 规则：巡边偏移、开钥匙孔并合并成一个外轮廓；成品最长边可选 50 / 50.5 / 80mm 或自定义；默认成品间距 10mm、每行 10 个。
- 输出：`成品框架_<时间>.ai`（每件一个组，按网格排好）+ `框架报告_<时间>.tsv`。
- 详细说明：[plugins/03-acrylic-frame/README.md](plugins/03-acrylic-frame/README.md)

## 目录结构

```text
.
├── LICENSE
├── README.md
├── CONTRIBUTING.md
└── plugins
    ├── 01-fridge-magnet-caption     # 冰箱贴图片配字 v2.0
    ├── 02-fridge-magnet-cutline     # 冰箱贴轮廓刀版 v1.1
    └── 03-acrylic-frame             # 亚克力成品框架生成 v1.0
```

## 使用边界

- 三个插件都是**辅助工具**，不替代人工核对：配字结果需人工检查文字内容、图片大小、字体和特殊符号；最终排版由人工完成。
- 不提供全流程端到端自动排版；轮廓插件不输出纯轮廓 AI 或报告。
- 插件只在 Windows + Adobe Illustrator 的 ExtendScript 环境下测试；VBS 辅助执行器依赖 Windows Script Host。
- 配字插件使用到的字体需要本机已安装；缺字体时会在预览阶段提示并阻止开始。

## 发布与版本

- 源码在 `main` 分支维护，ZIP 安装包挂在 GitHub Releases，不提交到源码树。
- `main` 分支受保护，外部贡献请走 Fork → 新建分支 → Pull Request，详见 [CONTRIBUTING.md](CONTRIBUTING.md)。
- 当前版本：`v1.0.3`（包含图片配字 v2.0、轮廓刀版 v1.1、成品框架 v1.0；修复把 JSX 直接拖进 Illustrator 时面板一闪而过的问题：拖入交由 Illustrator 主引擎承载窗口，面板可保持显示并正常执行任务）。

## 许可证

本项目采用 [MIT License](LICENSE) 开源，版权归 **Simon Fang** 所有。
