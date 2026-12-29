# CacheDiff · Claude Code cache-write comparison

**SYNTHETIC DEMO · 合成示例，请勿当作真实工单**

A = CLI 2.1.337 · B = CLI 2.1.346
Scope: 2 project group(s), 2 known model(s). Both main and subagent calls included when available.

| Metric | A | B |
| --- | ---: | ---: |
| Calls / 调用 | 432 | 528 |
| Cache write / 写入 | 2,506,247 | 7,582,534 |
| Write per call / 单次写入 | 5,801 | 14,361 |
| Cache read / 读取 | 60,713,023 | 73,137,079 |
| Uncached input / 新输入 | 40,672 | 46,743 |
| Output / 输出 | 207,021 | 250,762 |
| 5m writes | 1,564,440 | 5,382,230 |
| 1h writes | 941,807 | 2,200,304 |
| Subagent calls | 264 | 336 |
| Subagent writes / 子代理写入 | 1,564,440 | 5,382,230 |
| Large writes / 大额写入 | 6 | 16 |
| Sessions / 会话 | 8 | 8 |
| Largest session share of writes / 单个会话最高写入占比 | 19.5% | 29.4% |
| Cache read share / 读取占比 | 96.0% | 90.6% |

## B − A
- Net writes / 总变化 +5,076,287 tokens
- Call volume / 次数影响 +556,944 tokens (change in calls × A mean)
- Intensity / 单次影响 +4,519,343 tokens (B calls × change in mean)
- Split by role / 按角色分解 · main +1,258,497, subagents +3,817,790

## Like-for-like comparison / 同类对比
Matched calls / 匹配调用 · A 432 / 432, B 528 / 528.
Writes per call / 每次平均写入 · A 5,801, B 14,211 tokens using A's matched call mix.
Raw mean / 原始均值 增加 147.5% · Mean with A's mix / 按 A 组构成复算 增加 145.0%.
Only shared project, model and role combinations with known identifiers are included. Tasks may still differ.

## B · Largest flagged writes (up to 10)

| Role | Pattern | Gap (s) | Prior write | Write | Read | 5m / 1h writes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| main | burst | 163 | 7,336 | 221,697 | 8,072 | 0 / 221,697 |
| main | pair | 20 | 221,697 | 188,666 | 8,742 | 0 / 188,666 |
| main | burst | 123 | 3,525 | 164,691 | 8,358 | 0 / 164,691 |
| subagent | idle | 415 | 17,870 | 154,834 | 8,707 | 154,834 / 0 |
| subagent | idle | 346 | 13,873 | 146,537 | 8,237 | 146,537 / 0 |
| main | pair | 24 | 164,691 | 140,263 | 8,234 | 0 / 140,263 |
| subagent | idle | 392 | 2,884 | 137,341 | 8,393 | 137,341 / 0 |
| subagent | idle | 488 | 10,949 | 136,215 | 7,789 | 136,215 / 0 |
| subagent | idle | 468 | 16,146 | 122,076 | 8,525 | 122,076 / 0 |
| subagent | pair | 22 | 137,341 | 117,504 | 7,699 | 117,504 / 0 |

## A · Largest flagged writes (up to 10)

| Role | Pattern | Gap (s) | Prior write | Write | Read | 5m / 1h writes |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| subagent | idle | 406 | 4,762 | 76,064 | 7,617 | 76,064 / 0 |
| subagent | idle | 1107 | 3,627 | 61,746 | 8,933 | 61,746 / 0 |
| main | burst | 186 | 4,853 | 56,317 | 7,811 | 0 / 56,317 |
| subagent | idle | 942 | 7,388 | 52,181 | 8,094 | 52,181 / 0 |
| subagent | idle | 748 | 5,119 | 48,124 | 8,524 | 48,124 / 0 |
| main | burst | 80 | 5,482 | 44,275 | 7,632 | 0 / 44,275 |

## Checks / 核对范围
Files 1, duplicate rows merged 59, conflicting snapshots 0, missing message and request IDs 0, invalid 0, ignored 0 (entire import).
Missing write count (excluded): 0. Missing read or uncached input (kept, ineligible for flags): 0. Counts cover the entire import. A dash indicates unavailable data.
Copies linked by session, request and row IDs: 0. Unresolved calls excluded: 0. Ambiguous copies excluded: 0.
Deduplication prefers message IDs. A large write is ≥20,000 tokens and ≥50% of total input. Pair = consecutive large writes within 60s. Idle = gap ≥300s. First = first observed. Switch = model changed. Burst = other large write.
Outside = prior call outside the selected data. Its write count, interval and dependent classification are withheld. Gap = preceding write unavailable. Unknown = missing model information. The 5m and 1h columns include only explicitly logged durations.

Can you check the request mix and cache behavior against a matched run? These observations do not prove a cache miss, a client regression or a billing error.
请用同一项目、模型和相近任务复测。写入量无法换算订阅额度或账单。
