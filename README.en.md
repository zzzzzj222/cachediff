# CacheDiff

[简体中文](README.md) · [Download the offline app](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) · [Example report](docs/example-report.md)

**Did Claude Code make more calls, or did each call write more tokens to the prompt cache?** CacheDiff compares two groups of local JSONL records, breaks down the change, and takes you from a peak on the chart to the file and line behind it.

The app runs offline in one HTML file without a server, account, API key, or runtime dependencies. The interface is in Simplified Chinese. The exported Markdown report includes English and Chinese metric labels.

![Synthetic example comparing cache writes across two Claude Code versions. The right column breaks down the increase and the table lists individual calls.](docs/preview.png)

## Try the demo

1. Download [CacheDiff.html](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) and open it in a browser. You can also select **Download raw file** on the [file page](CacheDiff.html).
2. The app starts with **synthetic data**. Group B wrote 5,076,287 more tokens than A. Extra calls account for 556,944 of those tokens and the higher average accounts for 4,519,343. The version numbers are illustrative.
3. Select **查看 B 组子代理** to inspect B's subagent calls. Click a peak to see the largest write in that segment. Expand **上一条调用** to check the previous call and elapsed time.
4. Select **导出报告** to preview, copy or download the [Markdown report](docs/example-report.md).

To try the import flow, select **示例数据 → 下载示例 JSONL** and drag the downloaded file into the import dialog.

## Use your own logs

Choose **导入日志** and select one or more UTF-8 `.jsonl` or `.ndjson` files, or a project folder including its `subagents` directory.

| Platform | Default location |
| --- | --- |
| macOS and Linux | `~/.claude/projects/` |
| Windows | `%USERPROFILE%\.claude\projects\` |

In the macOS file picker, press `⌘ ⇧ G` to enter a path. For a custom configuration, container or remote machine, use the directory where the client wrote its logs. Select multiple files if the browser has no folder picker.

- **Check coverage.** Click the file count beside the title to see valid calls, duplicates, conflicts and skipped lines. A successful import replaces the previous batch.
- **Choose groups.** A is the baseline and B is the comparison. Use **按版本** for client versions, **按日期** for two local calendar dates or **按顺序** for chronological halves. The second half receives the extra record for an odd count. Filter to the same project and model and compare similar tasks.
- **Inspect a peak.** The horizontal axis shows relative progress through each group's calls. Each point shows a segment mean. Click near a line to open the largest write in that segment. With the chart focused, use left and right to select a segment, up and down to switch groups, Enter to inspect and Esc to close.

## How to read the result

Let `n` be the deduplicated call count and `m` the mean number of tokens written per call. Hold the baseline mean fixed for the first step, then use B's count for the second.

```text
Call count effect  = (nB − nA) × mA
Per-call effect    = nB × (mB − mA)
Total change       = call count effect + per-call effect = writes in B − writes in A
```

Swapping A and B changes how the difference is allocated. The main-session and subagent split is another view of the same difference. Adding the two breakdowns would double-count it.

| Flag | Rule |
| --- | --- |
| Large write | At least 20,000 tokens written, accounting for at least half of total input. Total input includes uncached input, cache reads and cache writes. |
| Pair | Two consecutive large writes within 60 seconds in the same session with the same model. |
| Idle | A large write at least five minutes after the previous call in the same session with the same model. |
| First or switch | A large write with no earlier record in the imported session, or a change of model since the last call. |

These flags identify records worth inspecting. A long gap does not prove cache expiry. Token counts cannot establish subscription usage, charges, savings or a client regression. Workload, model, context and concurrency can all change the result. See [Claude Code prompt caching](https://code.claude.com/docs/en/prompt-caching).

## Privacy and limitations

- Imports are processed locally. The app makes no uploads, uses no analytics and does not persist imported logs in browser storage. Refreshing or closing the page clears the analysis. Downloads remain on disk.
- The export omits conversation text, paths, absolute timestamps, model names and session IDs. It retains standard version numbers, relative gaps, usage and batch quality counts. It covers both groups and up to ten flagged writes per group even when the table is filtered by role. **Review the preview before sharing.** Local details and screenshots may expose paths.
- Deduplication uses `message.id`, then `requestId`, then `uuid`, then file and line. When snapshots conflict, the parser prefers the larger output count and prefers the main session on a tie. Missing IDs, incomplete transcripts or missing agent markers can affect totals.
- Only Claude Code logs with assistant usage fields are supported. The app cannot recover deleted history, plain chat exports or activity on other services. Lines longer than 12,582,912 UTF-16 code units are skipped and counted. Split large imports by project if memory is limited.

## Build and test

Use Node.js 22 or newer. The build and unit tests require no third-party packages.

```sh
git clone https://github.com/zzzzzj222/cachediff.git
cd cachediff
npm run build
npm test
```

Browser tests use Playwright.

```sh
npm ci
npx playwright install chromium webkit
npm run test:browser
PW_ENGINE=webkit npm run test:browser
```

For PowerShell, set `$env:PW_ENGINE = "webkit"` before running `npm run test:browser`. Use `PW_EXECUTABLE` for a custom browser executable or `CACHEDIFF_HTML` to test another build.

| File | Purpose |
| --- | --- |
| [src/engine.js](src/engine.js) | Streaming parser, deduplication, flags and change attribution |
| [src/app.js](src/app.js) | Import, filters, charts, drill-down and report generation |
| [src/demo.js](src/demo.js) | Deterministic synthetic data |
| [src/index.html](src/index.html) and [src/style.css](src/style.css) | Template and styles, with [design notes in Chinese](docs/DESIGN.md) |
| [src/build.cjs](src/build.cjs) | Embeds the scripts and styles into the root `CacheDiff.html` |
| [Engine tests](src/engine.test.cjs) and [browser tests](src/browser.test.cjs) | Invalid input, duplicate records, export redaction, keyboard controls and offline behavior |

## Contributing and license

[Issues](https://github.com/zzzzzj222/cachediff/issues) and pull requests are welcome. For parser issues, include your browser and Claude Code versions, expected and observed totals, and a minimal synthetic record. **Never attach private transcripts or screenshots containing credentials.** Please rebuild and commit the generated HTML alongside source changes.

CacheDiff is an independent project unaffiliated with Anthropic. Released under the [MIT License](LICENSE).
