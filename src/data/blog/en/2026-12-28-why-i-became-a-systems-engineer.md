---
title: "From Economics to Computer Science: Why I Became a DBMS Systems Engineer"
description: "How waiting for a MATLAB chirp alert on a 2017 MacBook Air during my McGill Economics thesis led me back to a CS degree and into CUBRID database engine development."
slug: "why-i-became-a-systems-engineer"
lang: "en"
translationOf: "why-i-became-a-systems-engineer"
pubDate: "2026-12-28T08:30:00.000Z"
tags: ["Retrospective", "Systems", "Database", "CS", "CUBRID"]
draft: false
---

I did not start out in computer science. In fall 2017, I was a senior Economics student at McGill University spending an entire semester on a seminar thesis (FINE 547), wrestling with 15.15 million daily stock rows across 3,194 U.S. firms on a MacBook Air running MATLAB.

Today I work as a systems programmer building the CUBRID database engine. Archiving my 2017 codebase nine years later made me trace why an Economics graduate went back to sit in undergraduate CS classrooms, and that story started with listening to laptop fans wait on a slow script.

## Waiting for the `chirp` beep on a 2017 MacBook Air

The appendix of my December 2017 paper recorded how long each run took: 120 minutes to preprocess the dataset, 20 minutes to load `.mat` files into memory, and 30 seconds for the calculation loop itself. Every run took over two hours, and any small bug sent me right back to another 140-minute wait.

Because staring at a progress indicator got old fast, I studied computer science on the side while MATLAB crunched and dropped audio alerts into my scripts so I would know when a stage finished:

```matlab
load chirp; sound(y,Fs); clear y FS % beeping sound when matlab reaches this line.
```

That line still sits inside `makeFirmsByTicker.m` and `main.m`. Only when the MacBook Air speakers played that short bird chirp did I look up from my desk and trigger the next step.

## From frustration to fascination: the CS dream

Listening to laptop fans all semester raised an obvious question. My laptop had multiple CPU cores, and the math was mostly logarithms, sums, and skewness. Why did it take two hours?

Frustration turned into curiosity. I imagined that using all CPU cores with multithreading, writing in a hardware-close language like C++, and understanding operating system scheduling and databases would change how I worked with data. After graduating in Economics, I transferred into a Computer Science & Engineering program at a university in Korea solely to learn C++, DBMS internals, multithreading, and operating systems properly.

## From trusting library authority to questioning every implementation

Years later, after becoming a systems developer, I opened `makeFirmsByTicker.m` again and spotted the culprit immediately:

```matlab
for i = 1:length(uniqTicker)
    fprintf("%d\n", i);z
    fullData.id(ismember(fullData.ticker, uniqTicker(i))) = i;
end
```

For each of the 3,194 tickers, the loop scanned all 15.15 million string rows via `ismember`, performing roughly 48.4 billion string comparisons for work a hash table or dictionary scan handles in a single pass. On top of that, saving 3,194 separate `table` objects inside an uncompressed HDF5 file (`-v7.3 -nocompression`) created the 20-minute startup tax every time `main.m` rebuilt those metadata graphs.

What struck me most was not the bug itself, but my mindset back then: I was intimidated by built-in library functions like `ismember()`. Because MATLAB shipped it as a core routine, I assumed it had to be fast and never questioned what ran underneath.

That habit flipped once I started solving hundreds of algorithm problems on Baekjoon as a CS undergrad. Every time I touched a library helper, I began checking its time complexity automatically and suspecting its implementation. Now as a systems programmer, I go further and ask whether a routine runs in native code, scales across threads, or vectorizes with SIMD before trusting it.

## Watching the 2017 puzzle click in CS classes

Course by course in the CS program, the vague bottlenecks from my 2017 MacBook Air gained clear names:

- **Databases (OLTP vs. OLAP, in-memory vs. disk)**: What I ran in 2017 was never row-by-row transaction processing (OLTP). It was an analytical scan (OLAP) across tens of millions of rows. Seeing how storage layouts, indexes, and disk I/O govern full-scan cost explained that 120-minute wall immediately.
- **Operating systems projects**: Implementing process and thread scheduling, page caches, and memory hierarchies showed me firsthand why deserializing bloated disk objects killed startup time and how much cache locality matters.
- **Programming languages**: Comparing native compiled binaries, JVM languages, interpreters, and compilers made clear what an interpreted loop pays on every iteration.

Somewhere along those classes and systems assignments, wanting to analyze data faster turned into wanting to build the database engine itself. That path led straight to my work on CUBRID today.

## Looking back nine years later, and a note to my 2017 self

Nine years later, while archiving the project, I ran the same scale of analysis on a modern columnar store and OLAP engine. Work that used to leave me waiting two hours for a bird chirp finished in less than a second. The immutable 2017 archive, statistical revalidation, and controlled benchmarks live at [skewness-horizon-revisited](https://github.com/vimkim/skewness-horizon-revisited).

If I could pass one message back to the Economics senior waiting for a MacBook Air `chirp` beep in 2017, it would be this:

Study DBMS. Study CS. Enroll in a Computer Science & Engineering program and work hard. You will not regret it.
