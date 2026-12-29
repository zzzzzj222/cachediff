# CacheDiff

[简体中文](README.md) · [Download the offline app](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) · [Example report](docs/example-report.en.md) · [Example baseline](docs/example-baseline.json)

**Did Claude Code make more calls, or did each call write more tokens to the prompt cache?** CacheDiff compares two groups of local JSONL records, breaks down the change, and takes you from a peak on the chart to the file and line behind it.

Download one HTML file and run it offline. No server, account, API key or installation required. Save a small JSON summary today and use it as a baseline after your next upgrade.

Check the version of your local file at the bottom of **Guide**. CacheDiff starts in Simplified Chinese for Chinese browser locales and English elsewhere. The language switch in the header preserves your filters, comparison and current session. English mode exports an English Markdown report. Chinese mode uses [bilingual metric labels](docs/example-report.md).

![Synthetic example comparing cache writes across two Claude Code versions. The right column breaks down the increase and the table lists individual calls.](docs/preview.en.png)

## Try the demo

1. Download [CacheDiff.html](https://github.com/zzzzzj222/cachediff/releases/latest/download/CacheDiff.html) and open it in a browser. You can also select **Download raw file** on the [file page](CacheDiff.html).
2. The app starts with **synthetic data**. Group B wrote 5,076,287 more tokens than A. Extra calls account for 556,944 of those tokens and the higher average accounts for 4,519,343. The version numbers are illustrative.
3. Look below the average for **Match mix**. In this example, coverage is 100% in both groups. Applying A's mix of projects, models and roles to B changes its average from 14,361 to 14,211 tokens per call. The increase drops from 147.5% to 145.0%. Select the row to inspect the breakdown.
4. Open **Sessions** and select subagent #17. Its 86 calls account for 29.4% of B's writes, including 11 large writes. You can also click a chart peak and select **View in session timeline** to jump directly to that call in its session timeline.
5. Select **Export** to preview, copy or download the [Markdown report](docs/example-report.en.md).

<details>
<summary>See the matched comparison and session ranking</summary>

![Synthetic example showing writes per call under a common mix of projects, models and roles, followed by group B's sessions ranked by writes.](docs/session-ranking.en.png)

</details>

To try the import flow, select **Demo → Download demo JSONL** and drag the downloaded file into the import dialog.

## Compare a new run with a saved baseline

1. **Before an upgrade**, import logs for a representative task. Filter by project and model. Open **Baseline** and select A, B or all filtered calls. Check the call count and mean, then choose **Download snapshot**. Rename the file locally if that helps identify the run.
2. **After the upgrade**, run a similar task and import the new logs. Open **Baseline → Choose snapshot**, review the saved totals and select **Use as baseline A**. You can also start from the demo, load a real snapshot first and choose new logs when prompted. The baseline takes effect after a successful import.
3. **Check B’s range.** Choose a version, local date, week or chronological half. A default range spanning multiple days, a mix of versions or totals resembling the baseline can trigger a review. CacheDiff pauses the change and report until you choose a range or confirm it. Changing logs, ranges or filters starts a fresh check. Project and model filters affect only B.
4. **Inspect the change.** The dashed line shows A's saved mean. Use B's curve, session ranking and file locations to investigate individual calls. Click A to review the summary. **Remove baseline** returns to comparisons within the current logs.

**Upgrading mid-day.** Select the retest day. If 4 of 14 calls share A’s version, **Only 1.1.0** can keep just the 10 calls on the new version that day. It leaves other days out. If all 14 belong to the retest, confirm that range instead. The report records the confirmation, shared-version count and limitations. A shared version alone cannot establish overlap.

Try it with the built-in demo. Save group A or select **Download raw file** on the [example baseline page](docs/example-baseline.json). Load the file over the demo and set B to `2.1.346`. The change should be **+5,076,287 tokens**. Demo snapshots work only with demo data.

<details>
<summary>See the saved baseline and what goes in the file</summary>

![Synthetic baseline with 432 calls. The dashed line shows A's mean, and the solid line shows segment means for B.](docs/baseline.en.png)

The snapshot format is `cachediff.baseline`, schema 1, with a 16 KiB size limit. The file contains aggregate usage and call counts, session statistics, project and known model counts, the scope type, demo and quality flags, and a single conventional CLI version when available. A null count means unavailable. It omits conversations, individual call records, dates, paths, model names and session IDs.

Aggregates cannot recover A's curve, identify duplicate calls across runs or verify that workloads match. The range prompt is a reminder to check. Import the original logs together to use **Match mix**. Files are editable and validation only checks their structure and counts. Use files you trust. For a single call the totals reveal that call's usage.

</details>

## Use your own logs

Choose **Import logs** and select one or more UTF-8 `.jsonl` or `.ndjson` files, or a project folder including its `subagents` directory.

| Platform | Default location |
| --- | --- |
| macOS and Linux | `~/.claude/projects/` |
| Windows | `%USERPROFILE%\.claude\projects\` |

**On Windows**, download `CacheDiff.html`, right-click the file and open it with Microsoft Edge or Google Chrome. Select **Import logs → Choose folder**, paste `%USERPROFILE%\.claude\projects` into the address bar, press Enter and choose a project. No PowerShell, Node.js or server is required. UTF-8 files with a BOM, CRLF line endings and non-ASCII paths are supported. For grouping, drive-absolute Windows paths and UNC shares beginning with two backslashes normalize separators and trim trailing separators outside a drive root. CacheDiff preserves case and displays the first spelling. POSIX paths, including those under WSL, remain unchanged.

In the macOS file picker, press `⌘ ⇧ G` to enter a path. If Claude Code runs inside WSL, look in the Linux user's home directory. For a custom configuration, container or remote machine, use the directory where the client wrote its logs. Select multiple files if the browser has no folder picker. See [Claude Code session storage](https://code.claude.com/docs/en/how-claude-code-works#work-with-sessions).

- **Check coverage.** Click the file count beside the title to see valid calls, duplicates, conflicts and skipped lines. Import progress tracks bytes. A failed or cancelled import leaves your previous analysis intact.
- **Review suspected copies.** A row missing both `message.id` and `uuid` can match another call on session, request, time, project, version, model, role and usage. Changes, snapshot saving and report export pause for review. Select **Review copies** to inspect both source locations and preview the impact. Select individual rows, select across pages or keep all. **Change selection** lets you undo a decision. These choices apply only to this import.
- **Choose groups.** A is the baseline and B is the comparison. Use **Version** for client versions, **Day** for local dates, **Week** for local weeks or **Halves** for chronological halves. Each week starts on the Monday shown and runs through Sunday. Logs may cover only part of a week. Halves split at the nearest boundary between timestamps. Calls in the same millisecond stay together. If all timestamps match, inspect the calls or save the combined totals. There is no reliable before and after.
- **Check the selection after filtering.** If a group is missing, CacheDiff preserves the selection and pauses the comparison and export. You can still inspect calls in the available group. Select **Clear filters** to restore the pair, or choose another group.
- **Inspect a peak.** The horizontal axis shows relative progress through each group's calls. Each group has up to 48 segments of its own. Points represent segment means. A single call appears as one point. Click near a line to open the largest write in that segment. With the chart focused, use left and right to select a segment, up and down to switch groups, Enter to inspect and Esc to close.

**Sessions** ranks sessions by total writes in the selected group and role. The write share uses the same denominator. Click column headers or use the mobile sort menu to order sessions by calls, large writes, peak size or most recent activity. Session numbers are local to the import. Main sessions and subagents are separate. The preceding call shown in details can fall outside the selected group.

Agent IDs and `isSidechain` take precedence over filenames. When those fields are absent, a `subagents` directory or an `agent-*.jsonl` or `agent-*.ndjson` filename can identify a subagent. Call details label this inference. Unknown roles count toward the main total. Match mix pairs them only with other unknown roles.

<details>
<summary>How can one extra 40,000-token row reverse the result?</summary>

The example includes 20 synthetic calls and one extra copy without a message or row ID. Keeping that copy puts B **34,500 tokens above A**. Excluding it puts B **5,500 tokens below A**. In a real import, check the source locations before deciding.

![Synthetic review showing the difference for each choice and both source lines.](docs/review-copies.en.png)

</details>

## How to read the result

Let `n` be the deduplicated call count and `m` the mean number of tokens written per call. Hold the baseline mean fixed for the first step, then use B's count for the second.

```text
Call count effect  = (nB − nA) × mA
Per-call effect    = nB × (mB − mA)
Total change       = call count effect + per-call effect = writes in B − writes in A
```

Swapping A and B changes how the difference is allocated. The main-session and subagent split is another view of the same difference. Adding the two breakdowns would double-count it.

### What if the workloads differ?

The **Match mix** row shows coverage for A and B. It flags opposite trends and tells you when there are no shared combinations. CacheDiff keeps combinations of project directory, model and role present in both groups. Calls without a directory or model are excluded from this calculation. Each combination gets its share of matched calls in A as its weight. The summary uses all matched combinations. Expand the row for up to five with the largest absolute effects on the mean.

If only one call matches on each side out of 100, the summary shows **1 / 100**. With fewer than 10 matches on either side, expand the row to inspect the estimate. Individual combinations below 10 calls also get a warning. This is a sample-size reminder. It does not establish statistical significance.

For example, A may have three main calls for every subagent call while B has the reverse. B's overall mean could rise even if each type of call writes half as much. Applying A's 3-to-1 ratio to both groups removes that mix change. Small samples, poor overlap and differences in tasks still call for a controlled rerun.

### Which calls get flagged?

| Flag | Rule |
| --- | --- |
| Large write | At least 20,000 tokens written, accounting for at least half of total input. Total input includes uncached input, cache reads and cache writes. |
| Pair | Two consecutive large writes within 60 seconds in the same session with the same model. |
| Idle | A large write at least five minutes after the previous call in the same session with the same model. |
| First or switch | A large write with no earlier record in the imported session, or a change of model since the last call. |
| Gap or unknown | The prior write count is missing or disputed, or either model is unknown. A same-model pair cannot be confirmed. |

These flags identify records worth inspecting. A long gap does not prove cache expiry. Token counts cannot establish subscription usage, charges, savings or a client regression. Workload, model, context and concurrency can all change the result. See [Claude Code prompt caching](https://code.claude.com/docs/en/prompt-caching).

## Privacy and limitations

- Imports stay local. There are no uploads or analytics. When you switch languages, the app tries to save only `cachediff.language` (`zh` or `en`) in browser storage. Analysis works even when storage is blocked. Refreshing or closing the page clears imported logs and the active baseline. Downloads remain on disk.
- The report omits conversation text, paths, absolute timestamps, model names and session IDs. It retains standard version numbers, relative gaps, usage and batch quality counts. A regular report includes both groups, matched means, the largest session's share of writes and up to ten flagged writes per group. With a saved baseline it omits matching and lists flagged calls only for B. Table filters and sorting do not change the report or snapshot. **Review the preview before sharing.** Local details and screenshots may expose paths.
- **Report scope.** Usage and call details stay within A and B. With a saved baseline only B has individual calls. If the previous call is outside the selection, `outside` replaces its pattern and the previous write count and interval are withheld. Quality counts cover the entire import. Preview, copy and download share the same text.
- **Deduplication.** A record without `message.id` joins a known message only when `sessionId`, `requestId` and `uuid` uniquely identify it. Distinct message IDs stay separate even if they share a request. If the three fields identify multiple messages, only the ambiguous copy is excluded. Unmatched records use available session, request and row IDs. When session IDs are missing, row IDs still distinguish calls. Rows missing both identifiers and a message ID remain separate. Missing identifiers or incomplete logs can still affect totals. A request ID alone never links a row to a known message. A suspected copy needs a full matching call signature. Reports give counts of suspects and manual exclusions without file or row locations.
- **Conflicting copies.** In order of priority, CacheDiff prefers recorded writes, larger output counts, main-session copies, later timestamps and more complete input counts. Unresolved ties are excluded and interrupt consecutive-write detection. Select the file count to see exclusion counts and up to five local pairs of conflicting lines. Results cover only the remaining calls. Check the source records and reimport a trusted copy if needed.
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
npx playwright install chromium webkit firefox
npm run test:browser
PW_ENGINE=webkit npm run test:browser
PW_ENGINE=firefox npm run test:browser
npm run benchmark
```

`npm test` first checks that the HTML matches the source files. The [benchmark](docs/benchmark.md) generates 100,000 synthetic calls by default. It can also test 300,000 calls or copies with missing message IDs. It never reads personal transcripts. The browser tests cover offline imports, keyboard controls, filters, snapshots and reports. The Windows path tests ran on macOS and do not exercise a native Windows file picker.

For PowerShell, set `$env:PW_ENGINE = "webkit"` before running `npm run test:browser`. Use `PW_EXECUTABLE` for a custom browser executable or `CACHEDIFF_HTML` to test another build.

| File | Purpose |
| --- | --- |
| [src/engine.js](src/engine.js) | Streaming parser, deduplication, flags and change attribution |
| [src/app.js](src/app.js) | Filters, groups, charts and change explanations |
| [src/copies.js](src/copies.js) | Candidate review, difference preview and reversible exclusions |
| [src/language.js](src/language.js) and [src/panels.js](src/panels.js) | Language selection, import, guide and call details |
| [src/snapshot.js](src/snapshot.js) and [src/baseline-ui.js](src/baseline-ui.js) | Snapshot creation, validation, preview and scope controls |
| [src/report.js](src/report.js) | Redacted Markdown generation, copying and downloads |
| [src/ledger.js](src/ledger.js) | Session ranking, timeline navigation, sorting and pagination |
| [src/demo.js](src/demo.js) | Deterministic synthetic data |
| [src/index.html](src/index.html) and [src/style.css](src/style.css) | Template and styles, with [design notes in Chinese](docs/DESIGN.md) |
| [src/build.cjs](src/build.cjs) | Embeds the scripts and styles into the root `CacheDiff.html` |
| [Engine tests](src/engine.test.cjs), [snapshot tests](src/snapshot.test.cjs) and [browser tests](src/browser.test.cjs) | Invalid input, round trips, redaction, both languages, keyboard controls and offline behavior |

## Contributing and license

[Issues](https://github.com/zzzzzj222/cachediff/issues) and pull requests are welcome. For parser issues, include your browser and Claude Code versions, expected and observed totals, and a minimal synthetic record. **Never attach private transcripts or screenshots containing credentials.** Please rebuild and commit the generated HTML alongside source changes.

CacheDiff is an independent project unaffiliated with Anthropic. Released under the [MIT License](LICENSE).
