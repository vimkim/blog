---
title: "Drawing the Boundary Between Crossterm and Ratatui in Rust TUI"
description: "Mapping where Crossterm ends and Ratatui begins by reading Crossterm's 43 Command implementations, event polling examples, and I/O model."
slug: "crossterm-ratatui"
lang: "en"
translationOf: "crossterm-ratatui"
pubDate: "2025-10-25T08:12:48.600Z"
updatedDate: "2026-12-10T08:29:25.332Z"
tags: ["Rust", "TUI", "CLI", "Crossterm", "Ratatui", "Linux"]
velogUrl: "https://velog.io/@dkvlg/crossterm-ratatui"
draft: false
---

![Neovim LSP preview showing implementations of crossterm's Command trait](/images/posts/2025-10-25-529b1212/img-01.png)

> LSP preview in Neovim listing implementations of `crossterm`'s `Command` trait.

When building a Terminal User Interface (TUI) in Rust, the standard recommendation is **Ratatui + Crossterm**. Once you actually start coding, though, it is surprisingly unclear where Crossterm's responsibilities end and Ratatui's begin.

I kept hitting that wall until I cloned the `crossterm` crate and spent a day reading its `examples/` and trait implementations. Here is how the boundary looks once you read the code.

---

## High-Level Split

At a glance, the two crates divide the stack like this:

| Layer | Responsibility |
| --- | --- |
| **Crossterm** | Low-level terminal abstraction. Wraps cross-platform escape sequences and provides cursor movement, styling, raw mode, and input events. |
| **Ratatui** | High-level UI framework built on top of a backend like Crossterm. Provides widgets, layouts, and diffed buffer rendering. |

Put simply: **Crossterm talks to the terminal**, while **Ratatui lays out and renders UI components**.

Even with that summary in mind, I still couldn't tell which crate to reach for when implementing concrete features. Reading `crossterm`'s `cargo run --example` programs and walking through the ~43 implementations of its core `Command` trait cleared it up immediately.

---

## Sparse Guides, Great `docs.rs` and Examples

As [Tsoding's video on Rust TUI](https://www.youtube.com/watch?v=vc5UPu76XOw) also points out, `crossterm` doesn't have the polished guide sites you find for Ratatui or Tokio.

That turned out to be a blessing in disguise: it pushed me to get comfortable navigating a crate purely from its `docs.rs` API reference and `examples/` directory.

---

## How Crossterm Works: `Command`, `execute!`, and `queue!`

Everything in Crossterm's output model revolves around the `Command` trait and two macros: `execute!` and `queue!`.

```rust
execute!(stdout, MoveTo(0, 0), Print("Hello"))?;
queue!(stdout, MoveTo(0, 0))?;
stdout.flush()?;
```

- `execute!`: queues the command(s) and flushes immediately.
- `queue!`: writes the command(s) into the buffer so you can batch-flush later.

Under the hood, both macros invoke `QueueableCommand::queue()`, and every argument you pass is an implementation of `Command`.

![QueueableCommand and Command macro expansion in crossterm](/images/posts/2025-10-25-529b1212/img-02.png)

---

## The 43 Implementations of `Command`

Crossterm's core building blocks are roughly forty `Command` implementations. Each one writes the platform-appropriate ANSI escape sequence (or Windows console call) for a single terminal operation.

![Grep across crossterm source showing 43 Command trait implementations](/images/posts/2025-10-25-529b1212/img-03.png)

A quick grep over the crate source turns up **43 implementations**, covering categories like:

- **Cursor control:** `MoveTo`, `Hide`, `Show`
- **Output & styling:** `SetForegroundColor`, `Print`
- **Mouse capture:** `EnableMouseCapture`, `DisableMouseCapture`
- **Screen buffers:** `EnterAlternateScreen`, `LeaveAlternateScreen`

Because Crossterm encapsulates these in typed structs, you never hand-craft escape sequences or branch on OS differences yourself.

> Wait—is that all Crossterm does?

If Crossterm stopped here, it would just be an escape-code wrapper. What confused me at first is that it doesn't stop here.

---

## Extra Modules Beyond Escape Codes

![Crossterm crate module overview showing event and terminal modules](/images/posts/2025-10-25-529b1212/img-04.png)

Crossterm also ships modules like `event` and `terminal` (raw mode, terminal size). None of those are ANSI output commands, yet you cannot build an interactive TUI without them—so Crossterm bundles them in.

---

## The `event` Module: `poll` vs. `read`

See the [`crossterm::event` documentation](https://docs.rs/crossterm/latest/crossterm/event/index.html) for the full API. Through `event`, Crossterm handles keyboard, mouse, resize, and focus events via two central functions:

```rust
crossterm::event::poll(timeout)?;
crossterm::event::read()?;
```

- `poll(timeout)`: waits up to `timeout` and returns whether an event is ready.
- `read()`: blocks until an event arrives and returns it.

![crossterm event::poll and event::read documentation](/images/posts/2025-10-25-529b1212/img-05.png)

The difference between those two functions matters in real event loops. Looking at two short examples in the `crossterm` repository makes it obvious:

- `event-poll-read`
- `event-read`

You can run either with `cargo run --example <name>`. `event-read` calls `read()` directly and blocks indefinitely. `event-poll-read` guards `read()` behind `poll(timeout)`: while `read()` is technically a blocking API, calling it only after `poll()` returns `true` guarantees it won't stall your render loop waiting for input.

---

## Where Ratatui Steps In

Ratatui doesn't reinvent raw terminal escape handling. Instead, it owns the higher-level UI loop:

- **Widgets:** reusable components like `Paragraph`, `Table`, and `Block`
- **Layout:** constraint-based rect splitting that adapts as terminal dimensions change
- **Rendering:** double-buffered cell diffing so only changed cells are sent to the backend

In other words, Ratatui decides **what to draw and where**, and Crossterm handles **how to paint it on the terminal and read raw input**.

---

## Crossterm's I/O Boundary

Reading `poll` and `read` revealed an important constraint: **Crossterm is synchronous.** It does not expose `epoll` or `io_uring` integration out of the box.

If your TUI needs non-blocking background tasks, network sockets, or timers alongside key events, you pair Crossterm with an async runtime such as `tokio`, `async-std`, or `mio` (for example via Crossterm's `event-stream` feature or a dedicated input thread sending events over a channel).

---

## Putting It Together

| Aspect | Crossterm | Ratatui |
| --- | --- | --- |
| Primary job | Terminal control, raw mode, input events | Widgets, layouts, diffed rendering |
| Abstraction | Cross-platform escape codes & console APIs | Visual UI tree & frame buffer |
| Level | Low-level | High-level |
| Async I/O | Requires external runtime (`tokio`, `mio`, etc.) | Synchronous frame rendering |

As UI complexity grows, Ratatui pays for itself immediately. That said, **you can build a surprisingly capable TUI with Crossterm alone**. Running `cargo run --example interactive-demo` in the `crossterm` repo is a great reminder of how far the low-level primitives go on their own.

---

## Bonus Lessons

- Even without a friendly tutorial site, `docs.rs` plus a crate's `examples/` directory is enough to understand its architecture.
- Rust crates are organized cleanly around traits (`Command`, `Backend`), so grepping trait implementations is often the fastest way to learn what a library actually does.
