# CacheDiff 性能复测 / Browser benchmark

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
- 新版减少后台解析结果的重复复制，复用已生成的分组统计和列表顺序。切换筛选条件仍需重新计算。真实日志的行长、重复率、设备与浏览器都会影响结果。

Import timing starts at the file input change event and ends when the import dialog closes. Interaction timings include click handling and layout, excluding paint. Each run measures one first sort, then the median of 15 page changes after one warm-up and the median of 5 swaps. This is a local synthetic test. Performance varies with hardware, browser, record size and duplicate rate.

## 复现 / Reproduce

Use Node.js 22 or newer in the repository root. For a single build run the following commands.

```sh
npm ci
npx playwright install chromium
npm run build
npm run benchmark
```

For a side-by-side comparison on macOS or Linux, use a checkout with the v0.2.0 and v0.3.0 tags.

```sh
baseline="$(mktemp -d)"
git show v0.2.0:CacheDiff.html > "$baseline/v020.html"
git show v0.3.0:CacheDiff.html > "$baseline/v030.html"
npm run benchmark -- "$baseline/v020.html" "$baseline/v030.html"
```

The script accepts local paths to trusted CacheDiff builds. Set `CHROMIUM_PATH` to choose a particular Chromium executable.
