---
title: "Fixing Painfully Slow Neovim Startup on Windows"
description: "Cutting LazyVim startup from 2–6 seconds down to 0.2–0.4 seconds by profiling Microsoft Defender real-time scanning and scoping exact exclusions."
slug: "fixing-slow-neovim-startup-on-windows"
lang: "en"
translationOf: "Windows에서-NeovimLazyVim-스타트업-속도-극적으로-개선하기"
pubDate: "2025-12-09T05:00:16.750Z"
updatedDate: "2026-12-09T13:57:37.796Z"
tags: ["Neovim", "Windows", "Performance", "Tooling"]
velogUrl: "https://velog.io/@dkvlg/Windows에서-NeovimLazyVim-스타트업-속도-극적으로-개선하기"
draft: false
---

![LazyVim dashboard showing 49 plugins loaded in 12.5ms](/images/posts/2025-12-09-f1f4a889/img-01.png)

## TL;DR

Run the following in an **elevated (Administrator) PowerShell** window:

```powershell
$nvimExe = (Get-Command nvim.exe).Source
$nodeExe = (Get-Command node.exe).Source

Add-MpPreference -ExclusionPath "$env:LOCALAPPDATA\nvim", "$env:LOCALAPPDATA\nvim-data", "$env:TEMP\nvim"
Add-MpPreference -ExclusionProcess $nvimExe, $nodeExe
```

The `node.exe` exclusion speeds up the first launch of Node-based LSP servers and formatters rather than Neovim's own boot. If you don't use Node-based tooling, omit the `$nodeExe` line and remove `$nodeExe` from the last command.

Microsoft Defender exclusions narrow real-time scanning coverage. Below is what actually causes the bottleneck, how to verify it with numbers, and how to roll everything back cleanly.

---

## The Problem

Starting a LazyVim-based Neovim setup on Windows took several seconds per launch—dramatically slower than the exact same configuration on Linux. The culprit was Microsoft Defender's real-time protection.

Adding Defender exclusions dropped startup time from **2–6 seconds down to 0.2–0.4 seconds**, and removing them brought the slowdown right back. Other users hitting the same issue saw identical results.

So the interesting question isn't *"Do Defender exclusions help?"*—it's **"Why do they make such a huge difference, and which exclusions actually do the work?"**

---

## 1. Why the Gap Is So Large on Windows

Booting Neovim isn't a sequential read of one large binary. It opens and checks hundreds or thousands of small files in rapid succession: config scripts, plugin manifests, Lua modules, runtime files, and caches.

When Defender's real-time scanning is active, every one of those file opens triggers a scan decision—and often a content inspection. Even a few milliseconds per file adds up across thousands of files, quickly dwarfing Neovim's own Lua execution time. That is why an identical config feels instant on Linux and sluggish on Windows.

Each exclusion covers a distinct piece of that I/O storm:

| Exclusion | What It Stops Defender From Rescanning | Expected Impact |
| --- | --- | --- |
| `nvim-data` path | `lazy.nvim` plugins, Mason packages, Tree-sitter parsers, ShaDa | High |
| `stdpath('cache')` path | Compiled Lua bytecode (`luac`), theme/plugin caches | High |
| `nvim` config path | `init.lua` and user config modules | Small to medium (depends on file count) |
| `nvim.exe` process | Every file opened by the Neovim process | Broadest and strongest |
| Actual `node.exe` process | Files opened by Node-based LSPs and formatters | Helps LSP/formatter startup more than `nvim` boot |
| `node.cmd` | Not an executable image; ignored as a process exclusion | None |

Folder exclusions and the `nvim.exe` process exclusion overlap, but they aren't identical. Folder exclusions apply regardless of which process reads those directories; a process exclusion applies regardless of which directory `nvim.exe` reads from. Together, they speed up not only cold starts, but also plugin installs and updates.

---

## 2. Measure Baseline Startup First

Measure five headless Neovim startups in PowerShell (excluding UI rendering):

```powershell
1..5 | ForEach-Object {
  [math]::Round((Measure-Command {
    nvim --headless +qa
  }).TotalMilliseconds, 1)
}
```

The very first run is typically slower while OS disk and Lua caches warm up, so always compare equal sample counts under the same conditions.

To inspect where startup time goes in detail, pass `--startuptime`:

```powershell
$startupLog = Join-Path $env:TEMP "nvim-startup-$((Get-Date).ToString('yyyyMMdd-HHmmss')).log"
nvim --startuptime $startupLog +qa
Get-Content $startupLog
```

Compare against a clean Neovim launch with no user config:

```powershell
Measure-Command { nvim --clean --headless +qa }
Measure-Command { nvim         --headless +qa }
```

If `--clean` is fast while your full config crawls, user plugins or config files are in the critical path. With `lazy.nvim`, `:Lazy profile` inside Neovim breaks down load times per plugin.

- [Neovim `--startuptime` docs](https://neovim.io/doc/user/starting/#--startuptime)
- [lazy.nvim profiling docs](https://lazy.folke.io/usage/profiling)

---

## 3. Verify That Defender Is Actually the Bottleneck

On supported Windows builds, Microsoft Defender Performance Analyzer lets you measure which paths, processes, and files consume scan time.

Start a recording in an elevated PowerShell session:

```powershell
New-MpPerformanceRecording -RecordTo "$env:TEMP\defender-nvim.etl"
```

While it records, launch Neovim a few times in another terminal, then press Enter in the elevated PowerShell window to stop recording and generate a report:

```powershell
Get-MpPerformanceReport `
  -Path "$env:TEMP\defender-nvim.etl" `
  -TopPaths 10 `
  -TopProcesses 10 `
  -TopFiles 10
```

If Neovim's data/cache directories or `nvim.exe` sit near the top of the report, you have direct numerical proof of where the seconds went. (Note that this tool diagnoses scan overhead; it doesn't recommend exclusions on its own.)

- [Microsoft Defender Performance Analyzer](https://learn.microsoft.com/en-us/defender-endpoint/tune-performance-defender-antivirus)

---

## 4. Query Neovim's Actual `stdpath()` Locations

Default paths on Windows usually look like:

- Config: `%LOCALAPPDATA%\nvim`
- Plugins & data: `%LOCALAPPDATA%\nvim-data`
- Cache: `%LOCALAPPDATA%\Temp\nvim` (or another path depending on Neovim version and environment)

However, `NVIM_APPNAME`, XDG environment variables, or version changes can shift these paths. Don't hardcode them—ask Neovim directly via `stdpath()`:

```powershell
nvim --clean --headless `
  "+lua for _, name in ipairs({'config', 'data', 'state', 'cache'}) do io.stdout:write(name .. '=' .. vim.fn.stdpath(name) .. '\n') end" `
  +qa
```

On Neovim 0.11.6, that prints:

```text
config=C:\Users\<user>\AppData\Local\nvim
data=C:\Users\<user>\AppData\Local\nvim-data
state=C:\Users\<user>\AppData\Local\nvim-data
cache=C:\Users\<user>\AppData\Local\Temp\nvim
```

Querying `stdpath('cache')` avoids subtle mismatches across versions. See the [Neovim standard path docs](https://neovim.io/doc/user/starting/#standard-path) for the full specification.

---

## 5. Apply Exclusions Using the Resolved Paths

In an elevated PowerShell prompt, capture the exact paths and executable first:

```powershell
$nvimConfig = & nvim --clean --headless `
  "+lua io.stdout:write(vim.fn.stdpath('config'))" +qa

$nvimData = & nvim --clean --headless `
  "+lua io.stdout:write(vim.fn.stdpath('data'))" +qa

$nvimCache = & nvim --clean --headless `
  "+lua io.stdout:write(vim.fn.stdpath('cache'))" +qa

$nvimExe = (Get-Command nvim).Source

$nvimConfig
$nvimData
$nvimCache
$nvimExe
```

Verify the printed paths look right, then add folder exclusions:

```powershell
Add-MpPreference -ExclusionPath $nvimConfig, $nvimData, $nvimCache
```

If you want maximum speed, add the full path to `nvim.exe` as a process exclusion (preferring the full path over bare `"nvim.exe"` to keep the scope tight):

```powershell
Add-MpPreference -ExclusionProcess $nvimExe
```

Remember what a process exclusion actually does in Microsoft's documentation: it doesn't merely skip scanning the `nvim.exe` binary—it skips real-time scans for **files opened by that process**. That is why it can have a larger impact than the three folder exclusions alone.

Use `Add-MpPreference`, not `Set-MpPreference`. `Add-MpPreference` appends to your existing exclusion list, whereas `Set-MpPreference` overwrites it.

- [Configure custom Defender exclusions](https://learn.microsoft.com/en-us/defender-endpoint/microsoft-defender-antivirus-exclusions-configure)
- [`Add-MpPreference` PowerShell reference](https://learn.microsoft.com/en-us/powershell/module/defender/add-mppreference)

---

## 6. Was Node Installed via `mise` the Real Cause?

Short answer: **No.** Installing Node with a version manager like `mise` is not inherently the cause. Defender cares about how many files a process opens and executes, not whether it came from an official MSI installer.

Node-based LSP servers and formatters also load hundreds of small JavaScript modules and traverse workspace files on startup, so they hit the same per-file scan tax. That explains why excluding `node.exe` speeds up first LSP responsiveness and formatting.

Checking my `mise` setup confirmed that `node` resolves directly to an actual `node.exe` binary, with no `node.cmd` wrapper involved:

```text
C:\Users\<user>\AppData\Local\mise\installs\node\<version>\node.exe
```

Because `node.cmd` isn't a PE `.exe` image, passing `"node.cmd"` to `ExclusionProcess` has no effect. If someone applied a five-line snippet including `node.cmd` and saw Neovim get faster, the speedup came from the `nvim-data`, cache, and `nvim.exe` rules—not `node.cmd`.

If Node-based LSPs and formatters feel sluggish, exclude the resolved `node.exe` full path:

```powershell
$nodeExe = (Get-Command node).Source
$nodeExe

Add-MpPreference -ExclusionProcess $nodeExe
```

Keep in mind two caveats: if you switch Node versions in `mise`, the path changes and you will need to update the exclusion; and this rule applies to *any* file opened by that `node.exe`, not just child processes of Neovim.

---

## 7. Performance vs. Security Trade-Off

Every Defender exclusion reduces protection in proportion to its scope.

In particular, `nvim-data` contains downloaded third-party plugins, Mason binaries, and compiled Tree-sitter parsers. Process exclusions on `nvim.exe` and `node.exe` extend to files those processes open anywhere on disk.

You have two sensible tiers:

- **Maximum speed:** exclude config, data, and cache paths plus the full-path `nvim.exe` process.
- **Tighter boundary:** exclude only `nvim-data` and cache paths, leaving `nvim.exe` and `node.exe` out of `ExclusionProcess`.

Microsoft notes that all exclusions reduce overall protection, so pick the narrowest set that meets your latency bar.

- [Contextual file and folder exclusions in Microsoft Defender](https://learn.microsoft.com/en-us/defender-endpoint/configure-contextual-file-folder-exclusions-microsoft-defender-antivirus)

---

## 8. Verify Results and Roll Back Cleanly

Inspect active path exclusions:

```powershell
(Get-MpPreference).ExclusionPath
```

Re-run the exact same five-iteration benchmark:

```powershell
1..5 | ForEach-Object {
  [math]::Round((Measure-Command {
    nvim --headless +qa
  }).TotalMilliseconds, 1)
}
```

If you don't see a meaningful improvement—or simply want to revert—remove only what you added:

```powershell
$nodeExe = (Get-Command node -ErrorAction SilentlyContinue).Source

Remove-MpPreference -ExclusionPath $nvimConfig, $nvimData, $nvimCache
Remove-MpPreference -ExclusionProcess $nvimExe

if ($nodeExe) {
  Remove-MpPreference -ExclusionProcess $nodeExe
}
```

If you previously added bare filenames from older snippets, clean those up as well:

```powershell
Remove-MpPreference -ExclusionProcess "nvim.exe", "node.cmd"
```

---

## Summary

With Microsoft Defender real-time scanning enabled, the thousands of tiny file reads performed by Neovim and Node-based dev tools accumulate enough inspection latency to dominate startup time.

Here is what each rule targets:

1. `nvim-data`: stops rescanning plugins, Mason tools, and Tree-sitter parsers.
2. `stdpath('cache')`: stops rescanning compiled Lua bytecode and plugin caches.
3. `nvim` config: covers your `init.lua` and personal modules.
4. `nvim.exe`: covers every file opened by Neovim regardless of path (the broadest win).
5. `node.exe`: use the resolved binary path if Node LSPs/formatters lag—not `node.cmd`.

---

Special thanks to **쿠도컴왕** on the `vim.kr` Discord for helping track this down.
