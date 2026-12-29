# CacheDiff 性能复测 / Browser benchmark

## v0.4.0 → v0.5.0

2026-12-29 · Apple Silicon Mac · Node.js 22.14.0 · Playwright 1.66.1 · Chromium 156.0.8078.4、WebKit 27.2、Firefox 162.0.1。两个版本在同一台机器上从本地文件打开，禁止联网，使用 UTC 和 1366 × 900 视口。每个版本跑三轮，第二轮颠倒顺序。各格是各操作独立的中位数，按旧版 → 新版排列，单位为毫秒。

### 30 万次调用 / 300,000 calls

| 浏览器 / Engine | 导入 / Import | 首次打开全部调用 / All calls | 选择项目 / Snapshot filter | 清除筛选 / Clear | 再次清除 / Repeat clear |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium | 752 → 686 | 58.4 → 9.1 | 51.2 → 29 | 71.2 → 3.1 | 68.2 → 3.1 |
| WebKit | 746 → 641 | 50 → 15 | 55 → 45 | 73 → 7 | 66 → 7 |
| Firefox | 979 → 926 | 88 → 17 | 97 → 43 | 103 → 4 | 104 → 3 |

保存 1.0.0 为 A，选 1.1.0 为 B。在“全部调用”中按项目筛选、清除，再重复一次。每轮核对 B 的调用数按 150,000 → 75,000 → 150,000 → 75,000 → 150,000 变化，且清除后和原始版本对比的写入差额一致。缓存只保留同一批日志最近一次未筛选的 B 范围，项目或模型变更后仍要重新判断范围风险。

Each version ran three times in alternating order. The table gives medians in milliseconds, old → new. The first two columns measure the original log comparison. The last three measure a saved baseline against a selected version. Each filter change checks B’s count. The final change in writes must agree with the original comparison.

### 导入期间的主线程 / Main thread during import

| Chromium，30 万次调用 | 旧版每轮最长任务 / Previous | 新版每轮最长任务 / New | 导入中位数 / Import |
| --- | ---: | ---: | ---: |
| 常速 / Normal | 150, 160, 159 | <50, <50, <50 | 752 → 686 |
| 导入时模拟 CPU 降速 4 倍 / 4× CPU slowdown | 528, 525, 535 | 64, 74, 66 | 1084 → 908 |

Chromium 通过 `PerformanceObserver` 记录导入期间启动的主线程长任务。`longestTaskMs` 的 0 表示未观测到达到 50 毫秒报告阈值的任务，表中记作 <50。`null` 表示浏览器未提供该指标。本次降速模拟只作用于导入阶段。测试没有测量操作系统总内存或真实低端设备。

In Chromium, a zero in `longestTaskMs` means no task reached the 50 ms reporting threshold. Browsers without this metric return `null`. CPU throttling applies only during import. These figures describe synthetic workloads on one computer.

### 常规操作与副本 / Regular comparisons and copies

| 输入 / Input | 导入 / Import | 首次打开全部调用 / All calls | 翻页 / Page | 选项目 / Filter | 清除 / Clear |
| --- | ---: | ---: | ---: | ---: | ---: |
| Chromium · 10 万次 / 100k | 277 → 266 | 17.9 → 4.9 | 1.4 → 1.8 | 19.8 → 13.5 | 2.8 → 3 |
| Chromium · 30 万次 / 300k | 752 → 686 | 58.4 → 9.1 | 1.4 → 1.6 | 62 → 39.5 | 2.6 → 2.9 |
| WebKit · 10 万次 / 100k | 203 → 209 | 17 → 9 | 4 → 4 | 24 → 23 | 6 → 8 |
| WebKit · 30 万次 / 300k | 746 → 641 | 50 → 15 | 4 → 4 | 69 → 57 | 6 → 7 |
| Firefox · 30 万次 / 300k | 979 → 926 | 88 → 17 | 2 → 2 | 108 → 63 | 4 → 3 |
| Chromium · 10 万次，带请求和行 ID / 100k, full IDs | 296 → 311 | 16.7 → 5.2 | 1.4 → 1.6 | 18.9 → 12.7 | 2.6 → 2.8 |
| Chromium · 20 万行，含完整副本 / 200k, exact copies | 499 → 483 | 17.4 → 4.5 | 1.5 → 1.5 | 19.2 → 13.2 | 2.8 → 2.9 |
| Chromium · 20 万行，副本缺少消息 ID / 200k, stripped copies | 608 → 582 | 16.8 → 4.3 | 1.3 → 1.5 | 19.7 → 12.9 | 2.8 → 2.9 |

这组测试中，10 万条带请求和行 ID 的日志在 Chromium 的导入中位数增加 15 毫秒，WebKit 的 10 万条普通日志增加 6 毫秒。只有三轮样本，不能据此判断差异是否稳定。

大列表先建立索引，按访问顺序逐页取出记录。已查看的页可以直接返回。首次显示的等待缩短，连续翻页有时会多用不到一毫秒。完整副本和缺少消息 ID 的副本都应还原成 10 万次独立调用。后者仍有会话、请求和行 ID，能唯一对应原消息。仅保留请求 ID 的疑似副本走人工核对流程，未混入这项测速。

Imports took 15 ms longer for 100,000 full-ID calls in Chromium and 6 ms longer for 100,000 standard calls in WebKit. Three runs cannot establish a stable difference. Large lists rank rows as pages are requested. The first page is faster and advancing a page can take a fraction of a millisecond longer. Both copy profiles contain 100,000 unique calls. Stripped copies still have unique session, request and row IDs. The benchmark excludes manual decisions on copies with weaker evidence.

## v0.3.0 → v0.4.0

2026-12-29，在 Apple Silicon Mac 上用 Playwright 1.66.1 运行无头 Chromium 156.0.8078.4。应用从本地 HTML 打开，浏览器离线，视口为 1366 × 900，时区为 UTC。每组测三轮，第二轮调换新旧版顺序。以下是各操作独立的三轮中位数，单位为毫秒，每格按旧版 → 新版排列。

| 合成输入 / Synthetic input | 导入 / Import | 首次排序 / First sort | 选项目 / Filter | 清除筛选 / Clear filter |
| --- | ---: | ---: | ---: | ---: |
| 10 万行，含消息 ID / 100k | 243 → 276 | 17.6 → 17.9 | 17.3 → 20.5 | 23.7 → 2.6 |
| 30 万行，含消息 ID / 300k | 716 → 713 | 57.5 → 55.6 | 57.3 → 60.5 | 76.8 → 2.6 |
| 10 万行，另含请求与行 ID / 100k with request and row IDs | 284 → 322 | 17.3 → 17.5 | 16.7 → 19.2 | 24.1 → 2.9 |
| 10 万次调用，各含 1 份完整副本 / 200k rows, exact copies | 444 → 470 | 17.8 → 17.8 | 16.9 → 20.1 | 24.6 → 3.1 |
| 10 万次调用，每份副本缺消息 ID / 200k rows, stripped copies | — → 587 | — → 17.2 | — → 19.6 | — → 3.0 |

新版为当前文件保留最近一次未筛选的比较结果。清除筛选时可以复用对应的分组、排序与匹配统计，选择新项目仍需扫描数据。默认展示同类对比、核对重复记录也增加了计算量。导入时间会波动，10 万行完整标识的三轮导入分别为旧版 284、312、282 毫秒和新版 296、322、322 毫秒。30 万行清除筛选分别为旧版 76.9、74.0、76.8 毫秒和新版 2.6、2.6、2.6 毫秒。

最后一行包含 10 万条完整记录及 10 万条删除 `message.id` 的副本。旧版会重复计算，无法满足基准脚本的调用数检查。新版的 B 组先显示 50,000 次，选择项目后显示 25,000 次，清除筛选后恢复 50,000 次。

Times are three-run medians in milliseconds, ordered from v0.3.0 to v0.4.0. The second run reverses the build order. The new build reuses the most recent unfiltered comparison for the current import. Selecting a project still scans calls. Showing matched means upfront and checking duplicate identities add work. The last row omits v0.3.0 because it double-counts stripped copies and fails the call count check. These measurements cover one Mac and synthetic data.

## v0.2.0 → v0.3.0

2026-12-29，使用同一台 Apple Silicon Mac 和下方相同的 10 万次合成调用。每轮依次运行 v0.2.0 和 v0.3.0。表中时间均为毫秒。导入结果有波动，改善最明显的是重新打开已经排过序的列表。

| 操作 / Operation | v0.2.0 三轮 | v0.3.0 三轮 | v0.2.0 中位数 | v0.3.0 中位数 |
| --- | --- | --- | ---: | ---: |
| 导入 / Import | 242, 277, 274 | 259, 258, 258 | 274 | 258 |
| 首次打开全部调用 / First sort | 16.2, 22.4, 22.7 | 22.2, 22.5, 22.7 | 22.4 | 22.5 |
| 翻页 / Next page | 1.2, 1.5, 1.5 | 1.5, 1.4, 1.5 | 1.5 | 1.5 |
| 交换组别 / Swap A and B | 1.9, 2.0, 2.2 | 2.0, 2.1, 2.0 | 2.0 | 2.0 |
| 再次打开全部调用 / Reopen All calls | 14.4, 14.5, 14.7 | 1.1, 1.1, 1.1 | 14.5 | 1.1 |

最后一项在交换组别后，先切至“大额写入”，只计时返回“全部调用”的操作。每轮重复五次取中位数。v0.3.0 为每个分类复用最近的排序结果，还会在本地日期变化时更新日期与周标签，减少逐条转换时间的开销。

All times are in milliseconds. Each run measures five returns from Large writes to All calls after the swap test. The last row reports the median return time per run. CacheDiff v0.3.0 reuses the last sort order for each tab. Initial sort and paging times were similar across these builds.

## v0.1.0 → v0.2.0

2026-12-29，在同一台 Apple Silicon Mac 上，使用 Playwright 1.66.1 启动无头 Chromium 156.0.8078.4。每轮先打开 v0.1.0，再打开 v0.2.0。两版都从本地文件运行，浏览器离线，视口为 1366 × 900，时区为 UTC。

The [benchmark script](../src/benchmark.cjs) creates a deterministic temporary JSONL file with 100,000 assistant calls, 50,000 per group, 33,944,948 bytes in total. Both builds use the same data. The script runs three times per build and removes its input on exit. All times below are in milliseconds.

| 操作 / Operation | v0.1.0 三轮 | v0.2.0 三轮 | v0.1.0 中位数 | v0.2.0 中位数 |
| --- | --- | --- | ---: | ---: |
| 导入 / Import | 396, 430, 389 | 257, 288, 292 | 396 | 288 |
| 首次打开全部调用 / First sort | 22.1, 24.7, 24.4 | 16.9, 17.8, 23.7 | 24.4 | 17.8 |
| 翻页 / Next page | 22.4, 23.3, 23.0 | 1.4, 1.3, 1.6 | 23.0 | 1.4 |
| 交换组别 / Swap A and B | 67.0, 68.1, 67.6 | 2.6, 2.5, 2.2 | 67.6 | 2.5 |

## 测量口径 / Measurement scope

- 导入从浏览器收到文件选择事件开始，到结果替换示例并关闭导入框为止。文件生成、人工选择和下一帧绘制不计时。
- 首次排序从“大额写入”切换到“全部调用”。翻页先预热一次，再取连续 15 页的中位数。之后连续交换两组 5 次，取中位数。操作时间包括同步点击处理和强制布局。
- 筛选测试结束前先返回“全部调用”，选择第一个项目，再清除项目筛选。计时包含同步事件与强制布局，每步都核对 B 组调用数。真实日志的行长、重复率、设备与浏览器都会影响结果。

Import timing starts at the file input change event and ends when the import dialog closes. Interaction timings include click handling and layout, excluding paint. Each run measures one first sort, then the median of 15 page changes after one warm-up and the median of 5 swaps. This is a local synthetic test. Performance varies with hardware, browser, record size and duplicate rate.

## 复现 / Reproduce

Use Node.js 22 or newer in the repository root. For a single build run the following commands.

```sh
npm ci
npx playwright install chromium webkit firefox
npm run build
npm run benchmark
```

For the latest comparison on macOS or Linux, use a checkout with the v0.4.0 tag and a current build.

```sh
baseline="$(mktemp -d)"
git show v0.4.0:CacheDiff.html > "$baseline/v040.html"
npm run benchmark -- "$baseline/v040.html" CacheDiff.html
CACHEDIFF_ROWS=300000 npm run benchmark -- "$baseline/v040.html" CacheDiff.html
CACHEDIFF_IDS=1 npm run benchmark -- "$baseline/v040.html" CacheDiff.html
CACHEDIFF_COPIES=exact npm run benchmark -- "$baseline/v040.html" CacheDiff.html
CACHEDIFF_COPIES=stripped npm run benchmark -- "$baseline/v040.html" CacheDiff.html
CACHEDIFF_ROWS=300000 CACHEDIFF_CPU=4 npm run benchmark -- "$baseline/v040.html" CacheDiff.html
PW_ENGINE=webkit CACHEDIFF_ROWS=300000 npm run benchmark -- "$baseline/v040.html" CacheDiff.html
PW_ENGINE=firefox CACHEDIFF_ROWS=300000 npm run benchmark -- "$baseline/v040.html" CacheDiff.html
```

Windows PowerShell can run the same synthetic test on the current build. These settings apply to the terminal session.

```powershell
$env:CACHEDIFF_COPIES = "stripped"
npm run benchmark
Remove-Item Env:CACHEDIFF_COPIES
```

The script accepts local paths to trusted CacheDiff builds. Set `PW_EXECUTABLE` to choose a specific executable for the selected engine. `CHROMIUM_PATH` and `WEBKIT_PATH` are also supported.
