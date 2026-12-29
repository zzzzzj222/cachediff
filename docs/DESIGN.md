---
name: "CacheDiff"
description: "本地日志对比工具的图表、筛选器和调用记录样式"
colors:
  accent: "#087667"
  accent-hover: "#075e54"
  accent-active: "#094d47"
  pale: "#e6f5f0"
  selection: "#b4e6da"
  area: "#27af92"
  baseline: "#8695aa"
  saved-mean: "#657990"
  warn: "#ac4918"
  rise: "#fff0e5"
  caution: "#fff6e6"
  idle: "#9a6d0b"
  tip-shadow: "#15394018"
  dialog-shadow: "#00000024"
  backdrop: "#0d223c55"
  ink: "#172a38"
  muted: "#566878"
  line: "#dce4e8"
  row: "#e9eef1"
  btn: "#cfdade"
  paper: "#fff"
  bg: "#f4f7f8"
  soft: "#f7fafb"
typography:
  brand:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "22px"
    fontWeight: 710
    lineHeight: 1.5
  compact-headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "23px"
    fontWeight: 670
    lineHeight: 1.35
  dialog-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "18px"
    fontWeight: 630
    lineHeight: 1.45
  metric:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "30px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  delta:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "26px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "27px"
    fontWeight: 670
    lineHeight: 1.35
    letterSpacing: "-0.02em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "16px"
    fontWeight: 630
    lineHeight: 1.45
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  action:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.5
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.5
  group:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "13.5px"
    fontWeight: 560
    lineHeight: 1.4
  record:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.5
  change:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, \"Segoe UI\", \"PingFang SC\", \"Microsoft YaHei\", sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  bar: "3px"
  marker: "4px"
  tag: "6px"
  select: "7px"
  control: "8px"
  floating: "9px"
  panel: "14px"
  dialog: "15px"
spacing:
  tight: "6px"
  icon: "8px"
  action: "10px"
  group: "12px"
  gutter: "16px"
  narrow: "18px"
  panel: "24px"
  plot: "28px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.paper}"
    typography: "{typography.action}"
    rounded: "{rounded.control}"
    padding: "0 15px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-primary-active:
    backgroundColor: "{colors.accent-active}"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    padding: "0 15px"
  button-secondary-hover:
    backgroundColor: "{colors.soft}"
  button-plain:
    textColor: "{colors.ink}"
    padding: "0"
    rounded: "{rounded.control}"
  button-plain-hover:
    textColor: "{colors.accent}"
  group-select:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.group}"
    rounded: "{rounded.select}"
    padding: "0 32px 0 34px"
  record-tabs:
    textColor: "{colors.muted}"
    padding: "0"
  record-tabs-active:
    textColor: "{colors.accent}"
  change-rise:
    backgroundColor: "{colors.rise}"
    textColor: "{colors.warn}"
    rounded: "{rounded.tag}"
    typography: "{typography.change}"
    padding: "3px 7px"
  comparison:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  report-field:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "{spacing.group}"
  source-button:
    rounded: "{rounded.tag}"
    padding: "0 7px 0 9px"
---

# Design System: CacheDiff

## Overview

**Creative North Star: "工程对比图"**

在浅灰背景上，白色图表和记录表共用一套标注。读者可以从两组均值读到变化曲线，再沿着同一组标识找到具体调用。

数字占据视觉中心。标题说明读数含义，单位紧跟数值，说明文字和细分隔线帮助读者逐行核对。

**主要特征**

- 蓝灰虚线标记 A 组，青色实线标记 B 组。
- 数值采用等宽数字，表内数量右对齐。
- 常驻面板以细线分区，浮层通过阴影与底图分离。

## Colors

### Primary

石油青突出 B 组曲线、导入操作和当前选项。深青和墨青依次用于悬停与按下。薄荷底承载选中计数和下降幅度。

### Secondary

蓝灰虚线标记 A 组。曲线使用圆头笔画，基准线每段与间隙等长（各 5px），对比曲线下方的浅青填充向底边逐渐淡出。

### Tertiary

赭橙字配浅杏底，搭配向上箭头表示写入增长。有疑点的记录配独立图标和特征说明。

### Neutral

蓝黑墨色用于读数和正文，石板灰标注单位、时间和图说。白色面板落在冷灰底上。控件边线深于面板边线，行线最浅。

**The Series Identity Rule.** 交换比较对象后，颜色和线型仍跟随 A、B 组别。每条线都有带字母和数值的图例。开启强制颜色时，隐藏面积填充，保留实线、虚线和峰值标记。贡献条与会话占比条用系统前景色和边框保留长度信息。

## Typography

中文和拉丁文字沿用设备上的无衬线字体。正文优先使用平台字体，中文回退至苹方或微软雅黑。报告预览和代码片段使用等宽字体（ui-monospace, monospace）。

均值数字在图中最醒目。差额数字保留正负号，两处单位均以较轻的文字跟在读数旁（14px，400）。页面标题和区块标题分两级，表格和图说更紧凑。手机上页面标题与总量差额缩到相同字号（23px）。

**The Numeric Alignment Rule.** 保留等宽数字。数字列沿右边缘对齐，读数与单位共用基线。

## Layout

内容居中，宽度为视口的 91%，最大宽度为 1192px。比较图与拆解区按 1.95 比 1 分栏，右栏至少 350px。筛选区上下留 16px，左右留 24px。图表区上下留 24px，左右留 28px。

- 宽度不超过 1130px 时，内容扩为 94%，图例移到均值下方，调用表收起模型列。
- 宽度不超过 905px 时，拆解区固定为 310px，调用表收起间隔列，会话写入占比保留百分比。
- 宽度不超过 760px 时，两侧各留 16px，图表和拆解区上下排列。
- 记录区可用宽度不超过 50em 时，记录筛选另起一行，表头排序改为选择器。放大字体也能触发这一布局。每条调用显示特征、写入量、时间、角色与会话。会话排行补充占比、大额次数与峰值。
- 宽度不超过 590px 时，基线、导出和导入共用一行。日期和自然周比较在 460px 及以下换行，395px 及以下压缩图例间距，365px 及以下所有比较模式单独占一行。英文分类按钮从 590px 起把数量放到文字下方，中文从 365px 起采用相同布局。

## Elevation & Depth

常驻内容用单像素细线分区。浮动读数在深蓝底上显示白字，短阴影标明它覆盖的曲线。对话框使用更宽的阴影和半透明蓝黑遮罩，内部独立滚动。

**The Overlay Rule.** 只给覆盖其他内容的图表提示和对话框投影。

## Shapes

面板和对话框的圆角比控件更宽。小标签轻微倒圆，导航选中状态用直线下划线。图标以圆端和圆角连接的线条绘制，常用尺寸为 17px，描边为 1.8 个 SVG 单位。

## Components

### 操作与选择器

实色按钮导入日志，白底描边按钮管理基线、导出报告。三者最小高度均为 39px。帮助、语言和公式入口没有底色。成对的原生选择器在左侧保留组别字母，交换按钮放在中间，横向和纵向均保留至少 32px 的点击区域。筛选区可用宽度不超过 17em 时，A、B 与筛选器各占一行。键盘焦点使用青色轮廓（3px，向外偏移 3px）。

右上角的语言按钮始终显示目标语言。切换时同步更新文档语言、控件名称、图表提示和表格，保留组别、筛选、页码与当前会话。日志里的项目、模型、版本、文件名按原文显示。

筛选后缺组时，保留选中的值并标明缺少哪一组。选择器下方给出“清除筛选”操作，用户也可主动更换组别。有记录的一侧仍能查看明细，差额、方向提示与比较报告暂停。

### 核对疑似副本

有待核对的副本时，在筛选下方显示数量、临时计入方式和核对入口。差额、变化方向、快照保存及报告导出暂停。弹窗按行列出全部保留和排除所选项后的净写入量，数字右对齐。遇到仍需核对的快照范围，先提示确认顺序。候选记录每页最多五条，跨页保留选择。核对完成后可撤回。

### 基线快照

基线对话框先显示保存范围、调用数和均值，再给出载入区。选中文件先预览汇总和数据质量，再确认使用。合成示例在下载按钮和预览中均有文字提示。载入失败时保留原分析，并在对话框内显示原因。

基线生效后，A 改为可重新查看的汇总按钮，B 使用带分组的范围选择器。浅青色横栏注明筛选和调用详情只适用于 B，并提供退出入口。A 的水平虚线只表示已保存的均值，曲线提示和回车定位只打开 B 的调用。此时隐藏同类对比，明细组别固定为 B。

多天、多版本或可能重复导入旧用量时，在 B 选择器下列出调用数和待核对的范围。同日含多个版本时，列出同版本调用数。只有一个明确的其他版本时，允许在选定范围内只保留该版本。快捷操作显示具体日期、版本或总调用数。选择复测范围后才显示变化量并允许导出。切换语言保留范围确认，更换文件或筛选条件时重新核对。

### 对比图

两侧以各自的调用进度定位，分别划分最多 48 段。单次调用只画一个点。两侧分段数不同时，图说标出各自段数，提示按相近进度展示读数。按时间切分遇到相同时间戳时，提示实际组数可能不等。全部同一时刻时只画一个汇总点。

两条贡献条使用同一起点和同一绝对值尺度。拆解区窄于 19em 时把横条移到标签与数值下方，保留对齐。

图例保留两组的均值。指针移过曲线或键盘聚焦时显示区间、组别和读数。左右键选择分段，上下键选择组别，回车打开该段的峰值调用。无法计算的均值、占比和差额用长横线占位。

### 调用记录

分类按钮同时显示计数，选中项以青色、加粗字和下划线标识。桌面上表头高 40px，数据行高 51px。排序列通过箭头和表头状态说明方向。每条记录的特征名称是可聚焦的详情入口。

会话排行的百分比与文字并列，宽屏用同一尺度的短条表示占比。进入会话后，顶部出现组别、会话号和返回入口。从详情页进入时间顺序时，用浅青底和当前项语义突出目标行。返回排行时保留页码和排序。键盘翻页后滚动到仍可操作的翻页按钮，并通过状态区播报当前页范围。指针操作会滚回明细区开头。

### 同类对比

可比较原始记录时，在均值下方显示同类对比和两组匹配覆盖率。任一侧匹配不足 10 次时先显示数量与分母，展开后查看复算均值与变化。方向相反时用文字提示核对调用构成。无匹配、零基准分别说明原因。展开的明细表在宽屏横跨两列，在窄屏紧跟图表。项目、模型与角色组合仅在本地显示，长名称收起，保留对应的项目号和角色。明细区的切换不影响此表。

### 浮层与反馈

对话框从下方 6px 处淡入（180ms，ease-out）。按钮和选择器仅改变背景、文字和边线颜色（160ms）。用户偏好减少动态效果时，关闭动画与过渡。报告预览采用浅底等宽字，可沿纵向调整高度。

导入窗口同时给出 Windows 和 macOS / Linux 日志路径。导出窗口先列出 A、B 的范围、调用数和本机筛选条件，再说明分享边界。下方的只读文本框提供复制和下载使用的同一份内容。短屏中预览与说明独立滚动，复制和下载按钮始终在底部可见。

## Do's and Don'ts

### Do

- **Do** 标出示例数据，保留真实日志与示例之间的区别。
- **Do** 给图表提供数字对照和键盘入口。
- **Do** 用文字说明筛选结果为空或样本不足的原因。

### Don't

- **Don't** 仅靠颜色区分两组数据或变化方向。
- **Don't** 把无法计算的均值或缓存读取占比显示为零。
- **Don't** 在静态面板周围加投影。
