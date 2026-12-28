---
title: "Why I Became a Systems Engineer: Turning a 140-Minute 2017 MATLAB Run into 0.73 Seconds"
description: "How waiting on a 15-million-row MATLAB script on a MacBook Air in 2017 led me from McGill Economics to a CS degree and CUBRID database engine development, verified with 2026 benchmarks."
slug: "why-i-became-a-systems-engineer"
lang: "en"
translationOf: "why-i-became-a-systems-engineer"
pubDate: "2026-12-28T08:30:00.000Z"
tags: ["Database", "DuckDB", "Systems", "Retrospective", "CUBRID"]
draft: false
---

In fall 2017, I spent a full semester as a senior Economics student at McGill University (FINE 547) analyzing 15.15 million daily stock rows across 3,194 U.S. firms. My entire setup was a MacBook Air and MATLAB.

Nine years later, I work as a systems engineer building the CUBRID database engine. While archiving my 2017 undergraduate project in [skewness-horizon-revisited](https://github.com/vimkim/skewness-horizon-revisited), I tested how well my 2017 intuition held up and measured why that script took so long.

## Waiting for the `chirp` beep on a 2017 MacBook Air

The appendix of my December 2017 paper recorded the exact runtime breakdown on my MacBook Air:

- Building `firmsById.mat`: 120 minutes
- Loading `.mat` files into memory: 20 minutes
- Running the optimized loop: 30 seconds

Every run took over two hours, and any mistake sent me back to another 140-minute wait. Because waiting on a progress bar got old fast, I studied computer science on the side while the script ran and planted audio notifications in my MATLAB files so I knew when a stage finished:

```matlab
load chirp; sound(y,Fs); clear y FS % beeping sound when matlab reaches this line.
```

That line still sits at lines 39 and 82 of `makeFirmsByTicker.m` and line 52 of `main.m`. Only when the MacBook Air speakers played that short bird chirp did I look up and kick off the next step.

## The CS dream an economics student carried

Listening to laptop fans all semester raised an obvious question. My laptop had multiple CPU cores, and the math was mostly logarithms, sums, and skewness. Why did it take two hours?

Frustration turned into curiosity. I assumed multithreading across all cores would make analysis fly, and that learning C++, OS scheduling, and databases would transform how I worked with data. After graduating in Economics, I enrolled in a second undergraduate degree in Computer Science and Engineering at Korea University to learn C++, DBMS internals, multithreading, and operating systems properly.

## When the 2017 puzzle clicked in CS classes

Course by course, the vague bottlenecks from 2017 gained concrete names:

- **Databases (OLTP vs. OLAP)**: What I ran in 2017 was never row-oriented transaction processing (OLTP). It was an analytical scan (OLAP) over millions of rows. Learning the gap between in-memory and disk-based databases, and how indexes change full-scan costs, explained my 120-minute preprocessing step.
- **Operating systems projects**: Implementing process and thread scheduling, page caches, and memory hierarchies showed me the cost of repeated disk deserialization and poor cache locality.
- **Programming languages**: Seeing the gap between native compiled languages, JVM languages, interpreters, and compilers made clear what an interpreted loop pays on every iteration.

## Reading my 2017 code as a database engine engineer

Opening `makeFirmsByTicker.m` today as a database systems developer makes one thing obvious: 140.5 minutes did not come from MATLAB being single-threaded alone. Three classic system bottlenecks stacked together.

### 1. O(N · F) nested full scans and trusting library authority

```matlab
for i = 1:length(uniqTicker)
    fprintf("%d\n", i);z
    fullData.id(ismember(fullData.ticker, uniqTicker(i))) = i;
end
```

For each of the 3,194 tickers, the loop scanned all 15.15 million string rows via `ismember`. That totaled roughly 15,153,834 × 3,194 ≈ 48.4 billion string comparisons for work that a single O(N) hash table or dictionary pass finishes in one scan.

Looking back, I was intimidated by built-in library functions like `ismember()`. Because MATLAB shipped it as a core function, I assumed it had to be fast and never questioned what ran underneath. Later, as a CS undergrad solving hundreds of algorithm problems on Baekjoon, I built the habit of checking time complexity and doubting library internals every time I called a function. Today as a systems programmer, I go one step further and check whether a function runs in native code, scales across threads, or uses SIMD instructions before relying on it.

### 2. Uncompressed nested table serialization (`makeFirmsByTicker.m:48, 84`)

```matlab
save('~/firmsById.mat', 'firmsById', '-v7.3', '-nocompression');
```

Splitting 15.15 million rows into 3,194 separate MATLAB `table` objects inside an uncompressed HDF5 file forced MATLAB to rebuild 3,194 metadata graphs on every load, creating the 20-minute startup tax in `main.m`.

## 2026 benchmarks: was my 2017 intuition right?

To isolate how much each layer actually contributed, I rebuilt the pipeline on 2026 U.S. common stock data (2,192 firms, 12,906,385 rows) with ZSTD Parquet and DuckDB, then ran controlled layer-by-layer benchmarks on `iusefedorabtw` (24 CPUs, Fedora Linux).

| Layer | 2017 approach (or equivalent) | 2026 approach | Measured time | Speedup |
|---|---|---|---|---|
| 1. Algorithm / indexing | O(N · F) ticker scan (`tickers == uniq[i]`) | O(N) `pd.factorize` / DuckDB `GROUP BY` | 163.96s (proj) -> 0.23s / 0.037s | **722.8x** (`factorize`) |
| 2. Storage layout | Uncompressed CSV (495.41 MB) | ZSTD Parquet (88.70 MB) | 5.59x smaller / 1T scan 0.59s -> 0.097s | **6.16x** (I/O) |
| 3. Execution engine | Pure Python loop (1M rows 0.043s -> full proj) | NumPy C vectorized (`np.diff(np.log(...))`) | 0.554s (proj) -> 0.068s | **8.2x** |
| 4. Single-thread OLAP | 2017 MATLAB (140.5 min = 8,430s) | DuckDB 1 thread (load + `LAG` + regimes + 9 horizons) | 8,430s -> **4.35s** | **1,936.7x** |
| 5. Multithreading (24 CPUs) | Single-threaded | DuckDB `SET threads = 8` (peak) / 24 | 4.35s -> **0.73s** (8T) / **0.82s** (24T) | **5.99x** (**11,595x** total) |

Scaling DuckDB threads from 1 to 24 across the full OLAP pipeline (Parquet load, 12.9M-row `LAG` returns, 21-day volatility regimes, and 9 non-overlapping horizon skewness queries from 1 to 256 days) gave the curve below:

| DuckDB threads | Parquet load | Returns + regimes | 9 horizon queries | Total OLAP time | Speedup vs 1T | Parallel efficiency | Speedup vs 2017 |
|---|---|---|---|---|---|---|---|
| 1 | 0.335s | 1.091s | 2.927s | **4.353s** | 1.00x | 100.0% | 1,937x |
| 2 | 0.162s | 0.500s | 2.027s | **2.690s** | 1.62x | 80.9% | 3,134x |
| 4 | 0.080s | 0.290s | 0.702s | **1.072s** | 4.06x | 101.5% | 7,865x |
| 8 | 0.046s | 0.193s | 0.488s | **0.727s** | **5.99x** | 74.8% | **11,595x** |
| 16 | 0.037s | 0.227s | 0.490s | **0.753s** | 5.78x | 36.1% | 11,190x |
| 24 | 0.040s | 0.270s | 0.510s | **0.818s** | 5.32x | 22.2% | 10,312x |

![2017 MATLAB vs 2026 OLAP breakdown and DuckDB thread scaling](/images/posts/2026-12-28-why-i-became-a-systems-engineer/fig5_systems_scaling_breakdown.png)

The measurements answered my 2017 question with an unexpected twist:

1. **Before turning on multithreading, single-thread runtime already dropped 1,937x.** In 2017 I assumed multithreading was the magic fix, yet cutting 8,430s down to 4.35s came from an O(N) algorithm, ZSTD columnar storage, and a native C++ vectorized engine.
2. **Multithreading delivered the final 6x on top of that foundation.** On 8 threads, full DuckDB OLAP hit 0.727s (11,595x faster than 2017), and the full Python statistical suite including bootstrap CIs and Monte Carlo simulations finished in 10.36s.
3. **More threads do not always run faster.** Speed peaked at 8 threads (0.727s) and slowed slightly at 16 threads (0.753s) and 24 threads (0.818s), showing Amdahl's Law from window-partition synchronization, memory bandwidth saturation, and thread scheduling overhead.

### Limitations: hardware generation gap and controlled comparisons

Comparing 8,430s in 2017 directly against 0.73s in 2026 mixes software architecture with nine years of hardware improvements and dataset differences:

- **CPU generation and power limits**: 2017 ran on a thermally constrained dual-core MacBook Air; 2026 ran on a desktop Intel Core Ultra 7 270K Plus (24 physical cores).
- **RAM and paging**: Holding 15.15M uncompressed rows and 3,194 nested table objects on a constrained 2017 laptop likely triggered memory compression or swap, whereas the 2026 machine has 15.3 GB RAM where an 88.7 MB Parquet file fits easily in the Linux page cache.
- **Disk I/O and cache warmth**: The 2017 20-minute load paid cold disk I/O plus object deserialization; the 2026 DuckDB runs timed warm page-cache executions on an NVMe SSD (SK hynix `SHPP41-1000GM`).
- **Dataset footprint**: 2017 had 3,194 firms, 15,153,834 rows, and 14 columns versus 2,192 firms, 12,906,385 rows, and 4 columns in 2026 (14.8% fewer rows).

Some rough factor (likely single-digit to low-double-digit multiples) of the 11,595x cross-era ratio comes from hardware progress. To isolate pure software gains, read the controlled same-machine (`iusefedorabtw`) numbers above: even on identical 2026 hardware, algorithmic complexity (722.8x), columnar ZSTD compression (6.16x), native vectorization (8.2x), and 8-thread parallelism (5.99x) multiply into orders of magnitude of speedup.

## To my 2017 self

If I could say one thing to the senior economics student waiting for a MacBook Air `chirp` beep in 2017, it would be this:

Study DBMS. Study CS. Enroll in the CS department and work hard. You will not regret it.

The immutable 2017 archive, statistical critique, 2026 revalidation, and benchmark code are published at [skewness-horizon-revisited](https://github.com/vimkim/skewness-horizon-revisited).
