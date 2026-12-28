# CacheDiff

[English](README.en.md) · [下载单文件](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) · [查看示例报告](docs/example-report.md)

**Claude Code 更新后，为什么缓存写入量突然增加了？** CacheDiff 读取本地 JSONL 日志，帮你分清是调用次数变多了，还是每次写入的内容更多了。点击图中的峰值，可以找到对应的主会话或子代理、文件名和行号。

整个应用只有一个 HTML 文件。下载后可断网使用，无需安装、登录或提供 API 密钥。界面为简体中文，导出的 Markdown 报告含中英文指标。

![合成示例。两条曲线分别表示基准组和对比组，右侧将写入增量拆成次数和单次写入量的影响，下方列出可复核的调用。](docs/preview.png)

## 先用示例试一次

1. 下载 [CacheDiff.html](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html)，双击用浏览器打开。也可以在[仓库中的 HTML 文件](CacheDiff.html)页面点击 **Download raw file**。
2. 默认打开的是**合成数据**。B 组比 A 组多写入 5,076,287 个 token，其中 556,944 来自调用次数增加，4,519,343 来自单次平均写入增加。示例里的版本号仅用于演示。
3. 点击 **查看 B 组子代理**，或点击曲线上的峰值，核对该段写入量最大的调用。展开 **上一条调用**，比较时间间隔与缓存写入量。
4. 点击 **导出报告** 查看预览，再复制或下载 Markdown。[示例报告](docs/example-report.md)来自应用内置数据。

想练习导入时，点击标题旁的 **示例数据 → 下载示例 JSONL**，再将文件拖入导入窗口。

## 分析自己的日志

选择 **导入日志**，多选 UTF-8 编码的 `.jsonl` 或 `.ndjson` 文件，也可以选择一个项目文件夹。建议一起导入其 `subagents` 子目录。

| 系统 | 默认日志位置 |
| --- | --- |
| macOS、Linux | `~/.claude/projects/` |
| Windows | `%USERPROFILE%\.claude\projects\` |

macOS 文件选择窗口中按 `⌘ ⇧ G` 可直接输入路径。自定义配置、远程主机或容器内的记录可能在其他位置。若浏览器不支持选目录，改用多选文件。

- **先看数据质量。** 点击标题旁的文件数量，检查有效调用、重复行、用量冲突和跳过的记录。新导入成功后会替换前一批数据。
- **再选 A、B 两组。** A 是基准组，B 是对比组。可以按客户端版本、两个本地自然日或时间顺序比较。按顺序时将调用平分，奇数时后半段多一条。尽量筛选相同项目和模型，比较相近的任务。
- **最后查原始记录。** 横轴为各组自身的调用进度，纵轴是每段的平均缓存写入量。点击曲线可定位该段峰值。键盘聚焦图表后，左右键切换分段，上下键切换组别，回车打开详情，Esc 关闭。

## 如何解读变化

设 `n` 为去重后的调用次数，`m` 为每次平均写入的 token 数。先固定 A 组均值，再按 B 组次数计算单次用量的变化。

```text
次数影响 = (nB − nA) × mA
单次影响 = nB × (mB − mA)
总量变化 = 次数影响 + 单次影响 = B 组总写入 − A 组总写入
```

交换基准组会改变两项的分配。按主会话和子代理拆分是观察同一个差额的另一种方式，两种分解不能相加。

| 线索 | 判定规则 |
| --- | --- |
| 大额写入 | 写入至少 20,000 个 token，且占总输入至少一半。总输入为新输入、缓存读取和缓存写入之和。 |
| 连续大额写入 | 同一会话、相同模型的相邻两条记录都满足大额条件，时间差不超过 60 秒。 |
| 间隔后大额写入 | 同一会话、相同模型的本次大额写入距上条记录至少 5 分钟。 |
| 首条或切换模型后写入 | 本次达到大额条件，导入范围内没有该会话的上条记录，或模型发生了变化。 |

这些标记只帮助选择复查对象。日志间隔无法证明缓存过期，写入量也无法直接换算为订阅额度、实际账单或可节省费用。任务、模型、上下文和并发度变化都可能影响结果。可参考 [Claude Code 官方缓存说明](https://code.claude.com/docs/en/prompt-caching)。

## 隐私与限制

- 文件只在当前浏览器中解析。应用不上传日志、不加入分析追踪，也不将导入记录写入浏览器持久存储。刷新或关闭页面会清空当前分析。已下载的文件仍保留在本机。
- 导出的报告省略对话、路径、绝对时间、模型名和会话 ID，保留常规格式的版本号、相对间隔、用量和整批数据质量计数。报告包含两组汇总和各组最多 10 条大额写入，明细区的角色筛选不改变报告范围。**分享前请检查预览。** 本机详情和截图可能包含路径。
- 解析器优先使用 `message.id` 去重，缺失时依次尝试 `requestId`、`uuid`、文件与行号。冲突时优先保留输出量更大的快照，输出量相同则优先主会话。缺少 ID、子代理标记或日志片段会影响统计。
- 仅支持包含助手用量字段的 Claude Code 日志。已删除的历史、纯聊天文本和其他服务的用量无法还原。超出 12,582,912 个 UTF-16 码元的单行会跳过并计数。大项目可分批导入。

## 从源码构建与测试

使用 Node.js 22 或更高版本。构建和单元测试不需要安装第三方依赖。

```sh
git clone https://github.com/zzzzzj222/cachediff.git
cd cachediff
npm run build
npm test
```

浏览器测试额外使用 Playwright。

```sh
npm ci
npx playwright install chromium webkit
npm run test:browser
PW_ENGINE=webkit npm run test:browser
```

PowerShell 下可用 `$env:PW_ENGINE = "webkit"` 设置引擎，再运行 `npm run test:browser`。测试支持通过 `PW_EXECUTABLE` 指定浏览器可执行文件，通过 `CACHEDIFF_HTML` 指定待测 HTML。

| 文件 | 用途 |
| --- | --- |
| [src/engine.js](src/engine.js) | 逐行解析、去重、调用标记和变化拆解 |
| [src/app.js](src/app.js) | 导入、筛选、图表、详情和报告 |
| [src/demo.js](src/demo.js) | 可复现的合成数据 |
| [src/index.html](src/index.html)、[src/style.css](src/style.css) | 页面模板与样式，另见[设计说明](docs/DESIGN.md) |
| [src/build.cjs](src/build.cjs) | 将脚本和样式嵌入根目录的 `CacheDiff.html` |
| [引擎测试](src/engine.test.cjs)、[浏览器测试](src/browser.test.cjs) | 覆盖异常输入、去重、导出脱敏、键盘操作及离线运行 |

## 贡献与许可

欢迎提交 [Issue](https://github.com/zzzzzj222/cachediff/issues) 或 Pull Request。反馈解析问题时，请附浏览器和 Claude Code 版本、预期值、实际值及可复现的合成记录。**请勿上传真实会话日志或含有密钥的截图。** 修改源码后请重新构建并一并提交生成的 HTML。

CacheDiff 是独立开源工具，与 Anthropic 无隶属关系。项目采用 [MIT 许可证](LICENSE)。
