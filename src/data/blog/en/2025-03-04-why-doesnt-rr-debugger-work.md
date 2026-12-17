---
title: "Why Won't the rr Time-Travel Debugger Work on My Machine?"
description: "Debugging rr itself across Intel Meteor Lake, WSL2 kernels, old Linux servers, AMD Zen SpecLockMap, and hybrid P-core/E-core PMUs."
slug: "why-doesnt-rr-debugger-work"
lang: "en"
translationOf: "시간여행-디버거-rr-왜-작동을-안-할까"
pubDate: "2025-03-04T16:41:58.711Z"
updatedDate: "2026-12-10T08:30:26.824Z"
tags: ["Linux", "Debugging", "rr", "Hardware", "Systems"]
series: "Time-Travel Debugging with rr"
heroImage: "/images/posts/2025-03-04-3da81a47/cover.png"
velogUrl: "https://velog.io/@dkvlg/시간여행-디버거-rr-왜-작동을-안-할까"
draft: false
---

In my daily work compiling and debugging C/C++ code with `gdb`, `cgdb`, and IDE debuggers, I wanted the superpower of **rr**—recording a bug once and stepping backward through time to find its root cause.

Getting rr to actually run turned into its own multi-machine saga across Intel Meteor Lake, WSL2, aging dev servers, AMD Zen, and finally Arch Linux. Here is every wall I hit and what finally fixed it.

---

## 1. First Wall: Intel Meteor Lake Support

When I first tried rr on my **Intel Meteor Lake** laptop, it failed immediately because rr didn't recognize the new CPU microarchitecture yet. I [filed an upstream issue](https://github.com/rr-debugger/rr/issues/3758) with the hardware details and followed along until support was patched in.

Even after the rr patch landed, though, it still refused to work on that laptop—because I was running inside **WSL2**.

---

## 2. The WSL2 Kernel Barrier: `perf stat` and `br_inst_retired.cond`

As of March 2025, Microsoft's default WSL2 kernel was pinned to **Linux 5.15**, which lacks the PMU support needed for `perf` on Meteor Lake.

I cloned [`microsoft/WSL2-Linux-Kernel`](https://github.com/microsoft/WSL2-Linux-Kernel), built `perf` from source, and even spent roughly three hours compiling a custom kernel. Even then, the core hardware counter check rr depends on failed:

```bash
$ perf stat -e br_inst_retired.cond true
```

rr relies on deterministic counting of retired conditional branches (`br_inst_retired.cond`), and Meteor Lake requires a much newer Linux kernel for that PMU event to work cleanly. On an older-CPU laptop, rr *did* run inside WSL2—just too slowly to be practical.

---

## 3. Dev Server Roadblock: Kernel Too Old

![Illustration of an angry server](/images/posts/2025-03-04-3da81a47/img-01.png)

Next, I tried moving my workflow to a remote Linux dev server. That failed for the opposite reason: the server ran a **4.7-era kernel**, too old for modern rr PMU requirements.

---

## 4. The AMD Zen Detour: `SpecLockMap`

![Laptop running Linux](/images/posts/2025-03-04-3da81a47/img-02.png)

Determined to get a working machine, I bought a secondary **AMD** laptop—only to run straight into the Zen `SpecLockMap` issue:

```text
On Zen CPUs, rr will not work reliably unless you disable the hardware SpecLockMap optimization.
```

Running rr's `scripts/zen_workaround.py` helped sporadically, but behavior remained flaky (working sometimes, failing others) and performance was sluggish.

---

## 5. Back to Intel Meteor Lake on Native Arch Linux (Kernel 6.12)

![Arch Linux desktop setup](/images/posts/2025-03-04-3da81a47/img-03.png)

I eventually picked up another **Intel Meteor Lake** laptop and installed **Arch Linux with kernel 6.12**, confident a modern kernel would finally solve it.

After working through missing Arch build notes to compile rr cleanly—and [reporting the working build back on the issue tracker](https://github.com/rr-debugger/rr/issues/3878)—the first test run succeeded!

Then I ran it again, and it started **failing intermittently**.

---

## 6. The Real Culprit: Hybrid P-Cores vs. E-Cores

![Intel Meteor Lake Hybrid Cores architecture slide](/images/posts/2025-03-04-3da81a47/img-04.png)

> Hybrid cores make deterministic PMU tracing surprisingly fragile.

Digging into the intermittent failures exposed why: **Intel Meteor Lake splits its CPUs into Performance cores (P-cores) and Efficient cores (E-cores)**. Whenever the OS scheduled the traced process onto an E-core, rr choked on the mismatched PMU behavior.

### The Fix: Pin Execution to P-Cores with `taskset`

My laptop has 18 logical CPUs: **8 Performance threads (CPUs 0–7) and 10 Efficient cores**. Pinning `rr record` strictly to the P-cores fixed the intermittent failures immediately:

```bash
taskset -c 0,1,2,3,4,5,6,7 rr record a.out
```

With CPU affinity locked to P-cores, rr ran reliably every single time.

---

## Closing Thoughts

Between kernel versions, CPU microarchitectures, virtualization layers, and hybrid PMUs, rr can be surprisingly picky about the hardware underneath it. Until Linux, rr, and hybrid x86 chips smooth out heterogeneous PMU scheduling completely, pinning `rr record` to P-cores with `taskset` is a clean workaround that makes time-travel debugging rock-solid on modern Intel laptops.
