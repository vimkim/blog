---
title: "Building an Internal CLI Tool: The Power of Embedded SQLite"
description: "How replacing ad-hoc Go filtering and sorting loops with embedded SQLite turned a rushed memory-diff CLI into a flexible queryable utility."
slug: "embedded-sqlite-for-internal-cli-tools"
lang: "en"
translationOf: "사내-CLI-유틸리티-툴-개발-이야기-임베디드-SQLite의-힘"
pubDate: "2025-01-24T14:45:18.547Z"
updatedDate: "2026-12-05T10:33:34.755Z"
tags: ["SQLite", "CLI", "Go", "Database", "Tooling"]
velogUrl: "https://velog.io/@dkvlg/사내-CLI-유틸리티-툴-개발-이야기-임베디드-SQLite의-힘"
draft: false
---

I wrote this post at 11:23 PM on the Friday right before Lunar New Year—fresh off shipping an internal Go CLI tool under a tight **2-day deadline**.

What salvaged the codebase wasn't clever Go code. It was ripping out my ad-hoc filtering, sorting, and aggregation loops and handing that entire job to **embedded SQLite**.

---

## The Problem: Growing Feature Requests on a 2-Day Clock

A production error had surfaced in our product, and field engineers needed a CLI utility to analyze raw memory-monitoring dumps (`before` vs. `after` snapshots). The raw output was far too large and noisy to inspect by hand, so we needed a tool that could summarize and diff the data quickly—before the holiday break started.

As soon as I shared an early version, new requirements kept arriving:

- Compare two snapshots (`before` vs. `after`),
- Show only newly allocated entries, or exclude newly allocated entries (filtering),
- Filter by minimum diff threshold (filtering),
- Switch sort order between `diff` and filename (ordering),
- Sum total deltas across matching entries (aggregation).

At first, I handled each request the obvious way: add another flag (`opts.noNew`, `opts.minDiff`, `opts.sortBy`) and another `if` / `continue` branch inside my `for` loops.

![Ad-hoc Go loops growing messy with nested filtering and sorting flags](/images/posts/2025-01-24-fe4bcf5e/img-02.png)

Within hours, a simple diff loop had turned into brittle, tangled conditionals that were annoying to debug and painful to extend.

---

## The Realization: Stop Re-Implementing a Query Engine

Stepping back, every single incoming request belonged to the same boring trio: **filtering, sorting, and aggregation**. Why was I writing custom imperative Go loops for what a relational query engine already does declaratively?

Embedded **SQLite** gave me an instant way out. Instead of mutating slices in Go:

1. Parse the raw monitoring dumps.
2. Insert the rows into an in-memory/embedded SQLite table (`entries`).
3. Let SQL handle filtering, sorting, and aggregation, then pretty-print the result set.

![Replacing Go filter and sort loops with a single SQL query builder](/images/posts/2025-01-24-fe4bcf5e/img-03.png)

The change paid off immediately:

- **Cleaner code:** dozens of fragile loop branches collapsed into a concise query.
- **Fewer bugs:** SQLite handled edge cases across combined filters and sorts cleanly.
- **Much faster iteration:** adding another filter or sort flag took seconds.

---

## More Power, Less Maintenance

Once the data lived in SQLite, an even better option fell out almost for free: exposing a `--raw-query` / `--sql` escape hatch.

![Five-line printRawQuery function letting engineers pass arbitrary SQL queries](/images/posts/2025-01-24-fe4bcf5e/img-04.png)

With literally five lines of Go (`db.Query(opts.rawQuery)`), any engineer comfortable with SQL could slice, aggregate, group, or filter the snapshot data however they wanted—without waiting on me to add another CLI flag. (Yes, passing raw SQL directly would be SQL injection in a public service, which is fine here because it is a local single-user diagnostic CLI reading local dump files.)

My responsibility shrank cleanly to three things: parsing the raw dumps accurately, inserting them into SQLite, and formatting the terminal output cleanly.

![cubrid-memmondiff CLI executing a custom SQL filter and displaying formatted results](/images/posts/2025-01-24-fe4bcf5e/img-05.png)

In practice, it turned the utility into a fast, scriptable terminal spreadsheet for engineers debugging production dumps.

---

## Takeaway

Most internal developer tools spend 80% of their code reinventing filtering, sorting, and aggregation over structured records.

Whenever a CLI or internal utility needs ad-hoc slicing and summarizing, **embedded SQLite** is hard to beat: it behaves like an all-purpose queryable data structure available with a single `import` or `#include`, across virtually every language ecosystem. Next time a tool's `if` branches start multiplying, put SQLite behind it and let SQL do the heavy lifting.
