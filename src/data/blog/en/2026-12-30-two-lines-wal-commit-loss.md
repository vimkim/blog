---
title: "Two Lines to Save Every Commit: Debugging a 20/20 SIGKILL WAL Loss Bug in CUBRID"
description: "How a single < vs <= boundary mismatch on nxio_lsa caused acknowledged commits to roll back 20/20 times after SIGKILL in CUBRID (CBRD-28065), the +2/-7 fix, liveness audit, and honest latency measurement."
slug: "two-lines-wal-commit-loss"
lang: "en"
translationOf: "two-lines-wal-commit-loss"
pubDate: "2026-12-30T11:00:00.000Z"
tags: ["Database", "CUBRID", "WAL", "Systems", "C"]
draft: false
---

If you kill the CUBRID server with `SIGKILL` right after `COMMIT` returns success and restart it, a committed transaction rolled back 20 out of 20 times in a deterministic two-session test. The root cause was a single `<` versus `<=` boundary mismatch on `nxio_lsa` inside `logpb_flush_pages()`.

The same bug existed on `develop`, `release/11.4`, `release/11.3`, and `release/10.2`. This post walks through [CUBRID/cubrid#8642](https://github.com/CUBRID/cubrid/pull/8642) (`CBRD-28065`): how the boundary broke, why the fix took only two changed lines (`+2 / -7`), how we checked that waiting cannot hang, and what direct instrumentation revealed when benchmark noise hid the latency delta.

## 1. Where the boundary broke: `nxio_lsa == flush_lsa`

In CUBRID's log subsystem, `nxio_lsa` is the lowest LSA not yet written to disk. For a log record starting at LSA `L`, it is guaranteed durable only when **`L < nxio_lsa`**.

The rest of the engine consistently uses that rule. `logpb_need_wal(lsa)` treats `nxio_lsa <= lsa` as "not on disk yet." The page buffer, double write buffer, CDC (`cdc_loginfo_producer_execute`, `cdc_find_user`, `cdc_validate_lsa`), and HA log shipping (`logwr_pack_log_pages`) all agree on `lsa < nxio_lsa`.

Only the commit-wait loop in `logpb_flush_pages()` disagreed:

- Wait condition before the fix: `LSA_LT(&nxio_lsa, flush_lsa)` — wait only while `nxio_lsa < flush_lsa`.
- Exit condition before the fix: `LSA_GE(&nxio_lsa, flush_lsa)` — treat `nxio_lsa == flush_lsa` as already durable.

Triggering that exact equality takes only two sessions:

1. Session A runs an `UPDATE` without committing.
2. Session B runs an `UPDATE` and `COMMIT`, flushing the log—including A's `UPDATE` record. After the flush completes, `nxio_lsa` points right past B's commit record: the exact slot where the **next log record** will start.
3. Session A calls `COMMIT`. A's commit record starts at `flush_lsa == nxio_lsa`.
4. `logpb_flush_pages()` sees `nxio_lsa == flush_lsa`, skips waiting, and returns success while A's commit record is still only in memory.
5. `SIGKILL` hits the server before another flush happens. Recovery restarts, never finds A's commit record on disk, and rolls A back.

## 2. The two-line fix (`+2 / -7`)

Instead of patching the comparison in place, the fix delegates both boundary checks (the outer `while` loop and the recheck under `gc_mutex`) to `logpb_need_wal(flush_lsa)` and removes the now-unused local `nxio_lsa` variable and its three assignments.

```diff
--- a/src/transaction/log_page_buffer.c
+++ b/src/transaction/log_page_buffer.c
@@ -4087,7 +4087,6 @@ logpb_flush_pages (THREAD_ENTRY * thread_p, LOG_LSA * flush_lsa)
   int max_wait_time_in_msec = 1000;
   bool need_wakeup_LFT, need_wait;
   bool async_commit, group_commit;
-  LOG_LSA nxio_lsa;
   LOG_GROUP_COMMIT_INFO *group_commit_info = &log_Gl.group_commit_info;

   assert (flush_lsa != NULL && !LSA_ISNULL (flush_lsa));
@@ -4153,22 +4152,19 @@ logpb_flush_pages (THREAD_ENTRY * thread_p, LOG_LSA * flush_lsa)
     }
   else if (need_wait == true)
     {
-      nxio_lsa = log_Gl.append.get_nxio_lsa ();
-
       if (need_wakeup_LFT == false && pgbuf_has_perm_pages_fixed (thread_p))
 	{
 	  need_wakeup_LFT = true;
 	}

-      while (LSA_LT (&nxio_lsa, flush_lsa))
+      while (logpb_need_wal (flush_lsa))
 	{
 	  gettimeofday (&start_time, NULL);
 	  (void) timeval_add_msec (&tmp_timeval, &start_time, max_wait_time_in_msec);
 	  (void) timeval_to_timespec (&to, &tmp_timeval);

 	  rv = pthread_mutex_lock (&group_commit_info->gc_mutex);
-	  nxio_lsa = log_Gl.append.get_nxio_lsa ();
-	  if (LSA_GE (&nxio_lsa, flush_lsa))
+	  if (!logpb_need_wal (flush_lsa))
 	    {
 	      pthread_mutex_unlock (&group_commit_info->gc_mutex);
 	      break;
@@ -4182,7 +4178,6 @@ logpb_flush_pages (THREAD_ENTRY * thread_p, LOG_LSA * flush_lsa)
 	  pthread_mutex_unlock (&group_commit_info->gc_mutex);

 	  need_wakeup_LFT = true;
-	  nxio_lsa = log_Gl.append.get_nxio_lsa ();
 	}
     }
 #endif /* SERVER_MODE */
```

Flipping `LSA_LT` to `LSA_LE` would have worked for this bug, too, but calling `logpb_need_wal()` keeps a single source of truth for "is this LSA on disk yet?" so WAL checks and commit waits cannot drift apart again.

The only case whose behavior changes is `nxio_lsa == flush_lsa`: previously it returned immediately; now it waits for one flush. Async commits (`async_commit=yes`) do not wait by design and are unchanged; group commit shares the same wait loop and is fixed alongside normal commits.

## 3. Checking liveness: why waiting cannot hang

Whenever you tighten a wait condition from `<` to `<=`, the first question is whether any caller could pass an LSA that no flush ever advances past.

We audited every call site of `logpb_flush_pages()` with `test/audit_flush_callers.py` (8 call sites on `develop`, plus `log_append_commit_postpone` on release branches):

| Caller | Record waited on | LSA passed |
| --- | --- | --- |
| `log_change_tran_as_completed` (commit) | `LOG_COMMIT` | `prior_lsa_next_record` return value (`log_append_commit_log` / `log_append_repl_info_and_commit_log`) |
| `log_change_tran_as_completed` (abort during checkpoint) | `LOG_ABORT` | `prior_lsa_next_record` return value (`log_append_abort_log`) |
| `log_append_ha_server_state` | `LOG_DUMMY_HA_SERVER_STATE` | `prior_lsa_next_record` return value |
| `log_append_commit_postpone_obsolete` | `LOG_COMMIT_WITH_POSTPONE_OBSOLETE` | `prior_lsa_next_record` return value |
| `log_complete_for_2pc` (2 sites) | `LOG_2PC_COMMIT_INFORM_PARTICPS`, `LOG_2PC_ABORT_INFORM_PARTICPS` | `prior_lsa_next_record` return value |
| `log_2pc_prepare_global_tran` | `LOG_2PC_PREPARE` | `prior_lsa_next_record` return value |
| `log_2pc_append_start` | `LOG_2PC_START` | `prior_lsa_next_record` return value |
| `log_2pc_append_decision` | `LOG_2PC_COMMIT_DECISION` | `prior_lsa_next_record` return value |
| `log_append_commit_postpone` (release lines only) | `LOG_COMMIT_WITH_POSTPONE` | `prior_lsa_next_record` return value |

Every caller passes the start LSA of a record just appended to the prior list. If node allocation fails and the LSA is `NULL`, the earlier `LSA_ISNULL` branch flushes directly and never reaches this wait loop.

Even with no other thread flushing, the wait is guaranteed to terminate:

1. The caller links its record into the prior list via `prior_lsa_next_record` before calling `logpb_flush_pages()`.
2. Normal commits set `need_wakeup_LFT` on the first iteration (group commit on the second, at most 1 second later). Each iteration rechecks the condition under `gc_mutex` and calls `log_wakeup_log_flush_daemon()`, setting the daemon interval to 0 while a request is pending.
3. `log_flush_execute()` calls `logpb_flush_pages_direct()`, attaching and flushing the entire prior list. Because all records are complete, `nxio_lsa` advances to `append_lsa`—past the waited record's end—and broadcasts `gc_cond` under `gc_mutex`.
4. Waiters hold `gc_mutex` continuously from condition check into `pthread_cond_timedwait`, so no broadcast can be lost. If an earlier flush cleared the request flag before the record joined the prior list, the next iteration re-requests it.
5. Before server startup or without the flush daemon, `logpb_flush_pages()` flushes directly without waiting.

## 4. Reproduction and crash-test results

Every test sends `SIGKILL` to `cub_server`, restarts it, and checks whether acknowledged commits survived. Counts are **lost acknowledged commits / server kills**.

| Branch | Build | Deterministic base | Deterministic fix | Random 8-session base | Random 8-session fix | 2PC base | 2PC fix |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `develop` (`86b3c49c10`) | debug | 20 / 20 | 0 / 20 | 1 / 20 | 0 / 20 | 5 / 5 | 0 / 5 |
| `develop` (`86b3c49c10`) | release | 20 / 20 | 0 / 20 | - | - | - | - |
| `release/11.4` (`28b98c3496`) | debug | 20 / 20 | 0 / 20 | - | - | - | - |
| `release/11.3` (`15360995b5`) | debug | 20 / 20 | 0 / 20 | - | - | - | - |
| `release/10.2` (`45e25f1d35`) | debug | 16 / 20 | 0 / 20 | - | - | - | - |

- **Deterministic test**: the two-session interleaving on an unindexed table. Both debug and release `develop` builds lost 20/20 commits before the fix and 0/20 after.
- **Random 8-session test**: 8 sessions repeatedly updated and committed their own rows while killed every 3–12 seconds. Before the fix, 1/20 kills rolled back an acknowledged update from `16565` to `16564`.
- **2PC attach test**: prepare via C API, kill, attach from another client, commit, and kill again. Before the fix, 5/5 committed transactions came back as `PREPARED`.

## 5. Honest performance measurement

We benchmarked `base` and `fix` release builds on an NVMe volume (300 synchronous 4 KiB writes: 1.5–1.8s) across 6 alternating rounds (`base-fix`, `fix-base`, ...). Values below are medians with min–max ranges across the 6 rounds.

| Sessions | Build | Commit p50 (µs) | Commit mean (µs) | Commit p99 (µs) | Commits/s | `fsync`/commit |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | base | 2060.5 (1216–3432) | 2044.85 (1662.1–3999.1) | 6303 (3793–10826) | 344.8 (201.5–433.6) | 0.999 (0.999–0.999) |
| 1 | fix | 1319 (1211–4162) | 1984.2 (1501–4770.2) | 7061 (3056–13922) | 396 (175.9–452.1) | 0.999 (0.999–0.999) |
| 8 | base | 3427.5 (2290–7434) | 3494.5 (2153–7691.5) | 9639 (4521–18403) | 1943.15 (867.6–2625.3) | 0.2575 (0.252–0.291) |
| 8 | fix | 3649 (2288–5057) | 4063.85 (2104.9–6591.8) | 11181 (3717–18202) | 1653.75 (1016.9–2751.6) | 0.255 (0.251–0.272) |

Two things stand out:

1. **`fsync` per commit is unchanged**: `0.999` for 1 session and ~`0.255` for 8 sessions. The fix does not add extra flushes.
2. **Raw latency/throughput cannot separate the builds**: the shared host's 1-minute load average swung between 35 and 143 during measurement, so within-build variance (8-session `base`: `868–2625` commits/s) dwarfed any difference between builds.

Instead of guessing inside that noise, we added temporary instrumentation to the `base` build to count exactly how often a commit hit `nxio_lsa == flush_lsa` when exiting the wait:

- 1 session × 3,000 commits: **0 (0%)** across two runs
- 8 sessions × 8,000 commits: **184 (2.3%)** and **228 (2.9%)**

That single counter answered two questions at once: after the fix, only 2.3–2.9% of 8-session commits wait for one extra flush (an estimated 1–3% impact on mean latency, smaller than our host noise, and 0% for 1 session). More importantly, **before the fix, 2–3% of acknowledged 8-session commits returned OK before their commit record reached disk**.

## 6. Takeaways & references

- Keep durability boundaries behind one helper (`logpb_need_wal()`) instead of repeating raw `<`/`<=` LSA comparisons.
- Whenever you tighten a wait condition, audit every caller and trace the wakeup/broadcast path before trusting it won't hang.
- When benchmark noise exceeds the expected delta, instrument the exact branch whose behavior changed.
- Limitations: `release/11.2` was out of support scope; backport branches were verified with the deterministic reproducer; HA replication (`applylogdb`) impact was not tested separately.

References:
- Pull request: [CUBRID/cubrid#8642](https://github.com/CUBRID/cubrid/pull/8642)
- Full verification record and repro scripts: [my-cubrid-docs/cbrd-28065/verification.md](https://github.com/vimkim/my-cubrid-docs/blob/main/cbrd-28065/verification.md)
