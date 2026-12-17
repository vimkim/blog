---
title: "Getting 200% Out of the rr Time-Travel Debugger with when-ticks"
description: "Using rr's undocumented when-ticks command (retired conditional branches) for breadth-first debugging in unfamiliar C/C++ codebases."
slug: "linux-time-travel-debugger-rr-when-ticks"
lang: "en"
translationOf: "리눅스-시간여행-디버거-rr-200-활용하기-when-ticks"
pubDate: "2025-09-06T07:06:47.872Z"
updatedDate: "2026-12-09T06:16:12.056Z"
tags: ["Linux", "Debugging", "rr", "GDB", "Systems"]
series: "Time-Travel Debugging with rr"
velogUrl: "https://velog.io/@dkvlg/리눅스-시간여행-디버거-rr-200-활용하기-when-ticks"
draft: false
---

![rr-debugger/rr GitHub repository social card](/images/posts/2025-09-06-a55ba68e/img-01.png)

Debugging multi-threaded or non-deterministic C/C++ programs on Linux is notoriously frustrating—half the battle is simply reproducing a bug that only fired once. **rr** (*record and replay*) solves that by recording a single execution trace and letting you replay that exact run deterministically as many times as you need.

Beyond basic time-travel debugging, rr has a lesser-known command that transformed how I explore large codebases: **`when-ticks`**. It isn't prominent in the docs—I pieced it together from rr's source code, GitHub issues, and PRs—and it deserves far more attention.

---

## Deterministic Replay and Reverse Execution

Unlike a standard debugger, rr lets you step **backward** through execution:

- Commands like `reverse-continue`, `reverse-step`, and `reverse-next` rewind program state to right before a bug triggered.
- Because replay runs against a recorded trace, rare race conditions and heisenbugs become 100% repeatable.

> GDB does have built-in `record` support, but its overhead causes it to choke quickly on non-trivial workloads. rr scales well enough to record and smoothly debug huge applications like Firefox end to end.

---

## Basic Workflow

1. **Record a trace:**

```bash
rr record -- <program> <args...>
```

2. **Replay under rr's GDB frontend:**

```bash
rr replay
# (rr) break <function|file:line>
# (rr) continue / reverse-continue / next / reverse-next / step ...
# (rr) when / when-ticks
```

Both `when` and `when-ticks` also give you an exact coordinate in the trace you can jump back to later.

---

## `when` and `when-ticks`: Breadth-First Debugging

Two of rr's sharpest commands are `when` and `when-ticks`:

- `when` reports the current event index in the trace (useful for returning to an exact execution point).
- `when-ticks` reports the **tick count**—specifically, the number of **Retired Conditional Branches (RCB)** executed on the current thread up to that point.

That single number turns `when-ticks` into a powerful tool for **breadth-first (BFS) debugging**.

### Using `next` + `when-ticks` to Gauge Line Complexity

- Each `when-ticks` unit represents retired conditional branch instructions.
- When you step over a single line with `next`, `Δticks` tells you how many conditional branches fired inside that line and everything it called.
- A large `Δticks` means heavy `if`/`else`, `switch`, or loop branching—usually where the real business logic or non-trivial control flow lives.

> Trivial helpers typically add **1–100** ticks. If stepping over `foo()` jumps by **Δticks ≈ 200,000**, `foo()` is doing serious branching work and is worth inspecting closely.

---

## Step-by-Step Technique

1. Stop on the first line of a suspect function.
2. Check the current tick count with `when-ticks`.
3. Run `next` to step over the line.
4. Run `when-ticks` again and note `Δticks`.
5. If `Δticks` is large:
   - Rewind with `rn` (`reverse-next`) and enter with `s` (`step`),
   - Place tighter breakpoints inside the callee, or
   - Only step into heavy call sites while continuing to skim cheap lines with `next`.
6. If `Δticks` is tiny, skip investigating that call for now and move to the next candidate line.

---

## Why This Works So Well

- **Zero prior map needed:** Without knowing a massive call tree upfront, you can immediately spot which lines hide substantial control flow without blindly stepping into every helper.
- **Cheap execution heatmap:** Skimming with `next` builds an intuitive cost map of a function in seconds.
- **Natural BFS workflow:** Scan broadly at the top level first, then dive only into the expensive branches.

---

## Practical Tips

- **Compare candidates within one function:** Checking `Δticks` across 4–5 suspect lines immediately reveals where to focus.
- **Automate it with a GDB alias:** Typing `next` followed by `when-ticks` gets tedious fast. Define a wrapper in `.gdbinit` or your replay session:

```gdb
define nx
  next
  when-ticks
end
alias n = nx
```

Now every `n` steps over one line and prints the updated tick count automatically, letting you sweep through unfamiliar code at full speed.

---

## Caveats to Keep in Mind

- **`when-ticks` is not total CPU time:**
  - It measures **conditional branches only**.
  - Branchless vectorized/SIMD loops or dense floating-point math can burn heavy CPU with almost zero `Δticks`.
  - Blocking **syscalls, I/O, and lock contention** also generate very few conditional branches while waiting.
  - Treat `Δticks` strictly as a proxy for **branch complexity and iteration volume**.
- **Ticks are per-thread:** rr replays thread scheduling deterministically, so always compare `when-ticks` readings within the **same thread context**.

---

Even with those caveats, `next` + `when-ticks` quickly builds an instinct for where a trace is "hot." Combine that with `reverse-next` + `step` + hardware watchpoints on the high-`Δticks` lines, and unfamiliar C/C++ codebases become dramatically easier to crack.

---

## References on How `rr` Works

- [Deterministic Hardware Performance Counters and `rr`](https://robert.ocallahan.org/2017/03/deterministic-hardware-performance.html) — Robert O'Callahan
- [Practical Record and Replay Debugging with `rr` (USENIX ATC '17 slides)](https://www.usenix.org/sites/default/files/conference/protected-files/atc17_slides_ocallahan.pdf)
- [To Catch a Failure (Communications of the ACM)](https://cacm.acm.org/practice/to-catch-a-failure/)
- [Leveraging Record-Replay for Code Exploration and Debugging (QCon Plus 2021)](https://videog.infoq.com/downloads/pdfdownloads/presentations/QConPlus2021-FelixKlock-ReversibleDebuggingwithRR.pdf)
- [`rr-debugger/rr` on GitHub](https://github.com/rr-debugger/rr) & [`perf_event_open(2)` Linux manual page](https://man7.org/linux/man-pages/man2/perf_event_open.2.html)
- [New features in Linux 6.10 contributed by Pernosco](https://pernos.co/blog/linux-kernel-additions/)
