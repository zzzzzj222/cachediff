# CacheDiff

[简体中文](README.md) · [Download the offline app](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) · [Example report](docs/example-report.md)

**Did Claude Code make more calls, or did each call write more tokens to the prompt cache?** CacheDiff compares two groups of local JSONL records, breaks down the change, and takes you from a peak on the chart to the file and line behind it.

The app runs offline in one HTML file without a server, account, API key, or runtime dependencies. The interface is in Simplified Chinese. The exported Markdown report includes English and Chinese metric labels.

![Synthetic example comparing cache writes across two Claude Code versions. The right column breaks down the increase and the table lists individual calls.](docs/preview.png)

## Try the demo

1. Download [CacheDiff.html](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) and open it in a browser. You can also select **Download raw file** on the [file page](CacheDiff.html).
2. The app starts with **synthetic data**. Group B wrote 5,076,287 more tokens than A. Extra calls account for 556,944 of those tokens and the higher average accounts for 4,519,343. The version numbers are illustrative.
3. Expand **同类对比** to see B's average under A's mix of projects, models and roles. In this demo it changes from 14,361 to 14,211 tokens per call. The mix explains only a small part of the increase.
4. Open **会话排行** and select subagent #17. Its 86 calls account for 29.4% of B's writes, including 11 large writes. You can also click a chart peak and select **按时间查看本组会话** to jump directly to that call in its session timeline.
5. Select **导出报告** to preview, copy or download the [Markdown report](docs/example-report.md).

<details>
<summary>See the matched comparison and session ranking</summary>

![Synthetic example showing writes per call under a common mix of projects, models and roles, followed by group B's sessions ranked by writes.](docs/session-ranking.png)

</details>

To try the import flow, select **示例数据 → 下载示例 JSONL** and drag the downloaded file into the import dialog.

## Use your own logs

Choose **导入日志** and select one or more UTF-8 `.jsonl` or `.ndjson` files, or a project folder including its `subagents` directory.

| Platform | Default location |
| --- | --- |
| macOS and Linux | `~/.claude/projects/` |
| Windows | `%USERPROFILE%\.claude\projects\` |

In the macOS file picker, press `⌘ ⇧ G` to enter a path. For a custom configuration, container or remote machine, use the directory where the client wrote its logs. Select multiple files if the browser has no folder picker.

- **Check coverage.** Click the file count beside the title to see valid calls, duplicates, conflicts and skipped lines. Import progress tracks bytes. A failed or cancelled import leaves your previous analysis intact.
- **Choose groups.** A is the baseline and B is the comparison. Use **按版本** for client versions, **按日期** for local dates, **按周** for local weeks or **按顺序** for chronological halves. Each week starts on the Monday shown and runs through Sunday. Logs may cover only part of a week. The second half gets the extra record for an odd count.
- **Inspect a peak.** The horizontal axis shows relative progress through each group's calls. Each point shows a segment mean. Click near a line to open the largest write in that segment. With the chart focused, use left and right to select a segment, up and down to switch groups, Enter to inspect and Esc to close.

**会话排行** ranks sessions by total writes in the selected group and role. The write share uses the same denominator. Click column headers or use the mobile sort menu to order sessions by calls, large writes, peak size or most recent activity. Session numbers are local to the import. Main sessions and subagents are separate. The preceding call shown in details can fall outside the selected group.

## How to read the result

Let `n` be the deduplicated call count and `m` the mean number of tokens written per call. Hold the baseline mean fixed for the first step, then use B's count for the second.

```text
Call count effect  = (nB − nA) × mA
Per-call effect    = nB × (mB − mA)
Total change       = call count effect + per-call effect = writes in B − writes in A
```

Swapping A and B changes how the difference is allocated. The main-session and subagent split is another view of the same difference. Adding the two breakdowns would double-count it.

### What if the workloads differ?

Open **同类对比** and check how many calls matched on both sides. CacheDiff keeps combinations of project directory, model and role present in both groups. Calls without a directory or model are excluded from this calculation. Each combination gets its share of matched calls in A as its weight. The summary uses all matched combinations. The table shows up to five with the largest absolute effects on the mean.

For example, A may have three main calls for every subagent call while B has the reverse. B's overall mean could rise even if each type of call writes half as much. Applying A's 3-to-1 ratio to both groups removes that mix change. Small samples, poor overlap and differences in tasks still call for a controlled rerun.

### Which calls get flagged?

| Flag | Rule |
| --- | --- |
| Large write | At least 20,000 tokens written, accounting for at least half of total input. Total input includes uncached input, cache reads and cache writes. |
| Pair | Two consecutive large writes within 60 seconds in the same session with the same model. |
| Idle | A large write at least five minutes after the previous call in the same session with the same model. |
| First or switch | A large write with no earlier record in the imported session, or a change of model since the last call. |
| Gap or unknown | The prior call has no write count, or the model is missing from either call. A same-model pair cannot be confirmed. |

These flags identify records worth inspecting. A long gap does not prove cache expiry. Token counts cannot establish subscription usage, charges, savings or a client regression. Workload, model, context and concurrency can all change the result. See [Claude Code prompt caching](https://code.claude.com/docs/en/prompt-caching).

## Privacy and limitations

- Imports are processed locally. The app makes no uploads, uses no analytics and does not persist imported logs in browser storage. Refreshing or closing the page clears the analysis. Downloads remain on disk.
- The export omits conversation text, paths, absolute timestamps, model names and session IDs. It retains standard version numbers, relative gaps, usage and batch quality counts. It includes both groups, matched means, the largest session's share of writes and up to ten flagged writes per group. The table's role, session and sort controls do not change the report. **Review the preview before sharing.** Local details and screenshots may expose paths.
- Deduplication uses `message.id`, then `requestId`, then `uuid`, then file and line. When snapshots conflict, a write count takes priority, followed by the larger output count, then the main session. Missing IDs, incomplete transcripts or missing agent markers can affect totals.
- **Change from v0.1.0**　The parser uses `cache_creation_input_tokens`, falling back to the sum of the recorded five-minute and one-hour writes. A call without either source is excluded. A logged zero with other valid usage is retained. Missing reads or uncached input leave writes intact, disable flagging for the call and hide the read share for the group.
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
npm run benchmark
```

`npm test` first checks that the HTML matches the source files. The [benchmark](docs/benchmark.md) generates 100,000 synthetic calls in a temporary directory. It never reads personal transcripts.

For PowerShell, set `$env:PW_ENGINE = "webkit"` before running `npm run test:browser`. Use `PW_EXECUTABLE` for a custom browser executable or `CACHEDIFF_HTML` to test another build.

| File | Purpose |
| --- | --- |
| [src/engine.js](src/engine.js) | Streaming parser, deduplication, flags and change attribution |
| [src/app.js](src/app.js) | Import, filters, charts, drill-down and report generation |
| [src/ledger.js](src/ledger.js) | Session ranking, timeline navigation, sorting and pagination |
| [src/demo.js](src/demo.js) | Deterministic synthetic data |
| [src/index.html](src/index.html) and [src/style.css](src/style.css) | Template and styles, with [design notes in Chinese](docs/DESIGN.md) |
| [src/build.cjs](src/build.cjs) | Embeds the scripts and styles into the root `CacheDiff.html` |
| [Engine tests](src/engine.test.cjs) and [browser tests](src/browser.test.cjs) | Invalid input, duplicate records, export redaction, keyboard controls and offline behavior |

## Contributing and license

[Issues](https://github.com/zzzzzj222/cachediff/issues) and pull requests are welcome. For parser issues, include your browser and Claude Code versions, expected and observed totals, and a minimal synthetic record. **Never attach private transcripts or screenshots containing credentials.** Please rebuild and commit the generated HTML alongside source changes.

CacheDiff is an independent project unaffiliated with Anthropic. Released under the [MIT License](LICENSE).
