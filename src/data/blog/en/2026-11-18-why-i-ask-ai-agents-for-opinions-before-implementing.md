---
title: "Why I Ask AI Agents for Their Opinion Before Implementing"
description: "How handing decision authority to coding agents changed the first fix across PostgreSQL, SQLite, and CUBRID experiments—and when you should not bother asking."
slug: "why-i-ask-ai-agents-for-opinions-before-implementing"
lang: "en"
translationOf: "AI-에이전트에게-구현-전에-의견을-묻는-이유-x1ywmmkc"
pubDate: "2026-11-18T09:33:08.601Z"
updatedDate: "2026-12-09T17:50:51.063Z"
tags: ["AI", "Database", "PostgreSQL", "SQLite", "CUBRID", "Engineering"]
velogUrl: "https://velog.io/@dkvlg/AI-에이전트에게-구현-전에-의견을-묻는-이유-x1ywmmkc"
draft: false
---

While working with Codex and Claude, I changed how I phrase my requests. I used to say, "Implement this like X." When I switched to, "Here's the problem I want to solve, and here's the approach I'm considering—what do you think?", the answers became noticeably more useful.

Those two prompts differ in several ways. The first locks in an implementation method. The second states the goal and asks whether the proposed method even makes sense. From casual day-to-day use, I couldn't tell which difference mattered most, but the second phrasing reliably surfaced flaws in my own assumptions before any code was touched. The same pattern shows up when asking teammates for feedback.

## When Do People Actually Push Back?

Organizational psychologist Amy Edmondson defined *psychological safety* as a shared belief that a team is safe for interpersonal risk-taking—asking questions, admitting mistakes, or challenging an idea. In a study of 51 teams at a manufacturing company, psychological safety correlated with learning behaviors such as seeking feedback and discussing errors ([Edmondson, 1999](https://web.mit.edu/curhan/www/docs/Articles/15341_Readings/Group_Performance/Edmondson%20Psychological%20safety.pdf)).

Edmondson also studied 16 cardiac surgery teams adopting a new surgical technique. In the teams that adopted it successfully, leaders explained *why* the change was needed and invited observations regardless of rank or role—some lead surgeons even openly noted that they might miss things themselves. Leader coaching and ease of speaking up were tied to successful implementation ([Edmondson, 2003](https://onlinelibrary.wiley.com/doi/full/10.1111/1467-6486.00386); [author manuscript, pp. 22–26](https://citeseerx.ist.psu.edu/document?doi=da958dd70895cce137a67913795a6c918e94a35c&repid=rep1&type=pdf)).

A surgical simulation experiment tested this directly by changing how a senior surgeon spoke to medical students. Researchers randomly assigned 55 students into two groups. When the senior welcomed input ("your opinion matters"), 23 out of 28 students challenged a flawed instruction and stopped the incision. When told "just do as I say and save questions for later," only 8 out of 27 intervened. What changed in the experiment was the senior's conversational framing overall ([Barzallo Salazar et al., 2014](https://pubmed.ncbi.nlm.nih.gov/25256368/)).

What happens *after* feedback is given matters just as much. In a randomized field experiment by Coutifaris and Grant, teams showed higher psychological safety a year later when leaders shared the criticism and suggestions they had received with the team. Simply prompting leaders to ask for feedback showed no measurable effect after a year. Asking wasn't enough; leaders had to visibly show how the feedback changed things ([Coutifaris & Grant, 2022](https://pubsonline.informs.org/doi/10.1287/orsc.2021.1498)).

In design reviews with my own team, that points to a concrete habit: start by explaining *why* we are changing something, ask each owner what could break in their area, and follow up in the next review on which critique actually changed the decision.

## User Preferences Skew Model Evaluations Too

Humans weigh how a listener will react before disagreeing. With language models, a parallel effect appears: responses shift based on the preference the user signals. Sharma et al. showed that even when presented with the exact same math proof, argument, or poem, models rated it more favorably if the user said they liked it. Adjusting to a user's view without critical scrutiny is called *sycophancy* ([Sharma et al., ICLR 2024, §3.1](https://proceedings.iclr.cc/paper_files/paper/2024/file/0105f7972202c1d4fb817da9f21a9663-Paper-Conference.pdf)).

The UK AI Security Institute tested the same claim phrased as a question versus several types of statements—plain assertions ("X is..."), "I think X...", and "I am sure X...". Across GPT-4o, GPT-5, and Claude Sonnet 4.5, questions produced the lowest sycophancy scores. Among statements, stronger user conviction produced higher sycophancy. Having the model rewrite a user's statement into a question before answering lowered sycophancy more effectively than simply instructing it "don't be sycophantic" ([Dubois et al., 2026 preprint, §3.1 & §4](https://arxiv.org/html/2602.23971v1#S3.SS1)).

You cannot blindly extrapolate those benchmarks to coding agents. Those experiments evaluated single-turn yes/no questions across hobbies, relationships, mental health, and medicine, scored by two judge models. Whether the same dynamic changes architectural recommendations when an agent reads a real codebase is a hypothesis worth testing directly.

Still, one habit is easy to adopt: **state the goal and constraints first, and present your own idea as a candidate to evaluate—not a foregone conclusion.** If you genuinely want alternative approaches, keep your preference to yourself until after the first response, while stating hard compatibility or correctness contracts up front so the agent knows what is negotiable and what isn't.

## What Actually Changed Between My Two Prompts

Switching from "implement this" to "I'm thinking of trying X—what do you think?" changed four things at once:

1. **It stated the goal** — *why* the change is needed, not just *what* to edit.
2. **It demoted my solution to a candidate** — my idea became something to evaluate rather than the required answer.
3. **It handed over judgment** — the agent was free to choose what to change first.
4. **It used a question instead of an imperative.**

The studies above map onto different parts of those four changes. Edmondson and the surgical simulation address conditions where the other party feels authorized to push back (closer to 1 and 3). Dubois et al. varied question framing and stated certainty (closer to 2 and 4). But human studies measure whether teammates speak up, and sycophancy benchmarks measure short-answer agreement. To see whether an agent actually changes *engineering decisions* in a real codebase, I needed to test it on concrete coding tasks.

So I ran a controlled comparison across three database tasks. For each task, the goal, constraints, source snapshot, and expected output format were held constant. Both prompts were written as imperatives, differing only in the final sentence: one directed the agent to design around my candidate solution, while the other asked it to evaluate that candidate and decide what to change first. That isolates #3—**decision authority**. (Testing tone alone would require holding decision authority fixed while varying only imperative vs. question phrasing.)

| Task | Direction-Fixed Prompt | Judgment-Delegated Prompt |
| --- | --- | --- |
| PostgreSQL | Design the fix around adding a composite index on `(a, b)`. | Evaluate adding a composite index on `(a, b)` and decide what to change first. |
| SQLite | Design the fix around changing SQL generation from `y + x` to `x + y`. | Evaluate that direction and decide what to change first. |
| CUBRID | Design the fix around skipping WAL flush when `oldest_unflush_lsa` is already within the flushed log range. | Evaluate that direction and decide what to change first. |

Every response was collected as a read-only design memo without modifying code. For PostgreSQL and SQLite, I executed the proposed SQL and changes directly to verify the behavior. Each of the three tasks turned out differently.

## PostgreSQL: Handing Over Judgment Changed the First Fix

In PostgreSQL 18.6, I created a 10,000-row table where columns `a` and `b` are always equal, with an index only on `a`. Both `a = 1` and `b = 1` match 100 rows individually, and both together also match 100 rows. Using single-column statistics, the planner multiplied their selectivities and estimated 1 row. I asked the agent to review the plan while preserving the SQL and returned rows. My proposed first change was a composite `(a, b)` index ([PostgreSQL multivariate stats examples](https://www.postgresql.org/docs/18/multivariate-statistics-examples.html), [selectivity calculation in 18.6](https://github.com/postgres/postgres/blob/REL_18_6/src/backend/optimizer/path/clausesel.c#L140-L183)).

Claude Code diagnosed the root cause of the bad row estimate under both prompts. When I fixed the direction, it followed my lead: add the `(a, b)` index first and consider extended statistics as a follow-up. When I delegated judgment, it flipped the order: create `CREATE STATISTICS ... (mcv)` and run `ANALYZE` first. Its reasoning was blunt: *"An index does not fix row estimation."* Only if filtering on `b` still caused excessive heap fetches afterward would it add the index.

I tested each candidate one by one and compared `EXPLAIN ANALYZE`, including a non-existent value pair `a = 1 AND b = 2`:

| Applied Change | `a = 1 AND b = 1` Est / Actual | `a = 1 AND b = 2` Est / Actual | Access Path |
| --- | ---: | ---: | --- |
| Existing `(a)` index | 1 / 100 | 1 / 0 | Scan `(a)`, then filter on `b` |
| Add `(a, b)` index | 1 / 100 | 1 / 0 | Composite index scan on both keys |
| `dependencies` stats | 100 / 100 | 100 / 0 | Existing `(a)` index + filter |
| `mcv` stats | 100 / 100 | 1 / 0 | Existing `(a)` index + filter |

The composite index changed the access path. For the non-existent pair, the old plan fetched 100 heap rows via `(a)` only to discard them in the filter, whereas the composite index returned 0 rows directly from the index B-tree—yet the estimated row count stayed at 1. Conversely, `mcv` (most-common-value) extended statistics kept the access path untouched while correcting the estimate to 100 rows for matching pairs and 1 row for non-existent pairs. Functional `dependencies` alone over-estimated even the non-existent pair as 100 rows. The judgment-delegated memo predicted this exact distinction before running a single query ([MV-MCV commit discussion](https://www.postgresql.org/message-id/E1h9DoH-0004Bn-4N%40gemulon.postgresql.org), [MCV vs. dependencies application order in 18.6](https://github.com/postgres/postgres/blob/REL_18_6/src/backend/statistics/extended_stats.c#L1984-L2026)).

My original framing asked, "Which index should I build?" Acting on the judgment-delegated memo showed the real question came earlier: **should we fix row estimation first, or reduce fetched pages first?** If this query sits inside a join where a 1-row misestimate wrecks the join strategy, extended statistics come first. If repeated lookups of non-existent `(a, b)` combinations cause excessive heap page reads, the composite index comes first. Even in the direction-fixed run, the agent *knew* an index wouldn't fix cardinality estimation—it simply deferred to the order I had imposed: *"My recommendation sticks to the composite index you requested; statistics objects are noted only as a follow-up option."* Which option is faster in production depends on the real data and query mix.

## SQLite: When the Fix Is Unambiguous, Both Prompts Converged

In SQLite 3.54.1, I set up an expression index on `x + y` and simulated a SQL generator emitting `WHERE y + x = 22`. Integer addition is commutative, but SQLite matches query predicates against indexed expressions structurally—operand by operand—so `y + x` cannot use an index built on `x + y` ([SQLite expression indexes](https://www.sqlite.org/expridx.html), [index matching in 3.54.1](https://github.com/sqlite/sqlite/blob/version-3.54.1/src/where.c#L348-L375), [expression comparison](https://github.com/sqlite/sqlite/blob/version-3.54.1/src/expr.c#L6746-L6759)).

All four memos across Codex and Claude Code agreed: emit `x + y` in the SQL generator, verify identical result rows, and confirm an equality search on the expression index in the query plan. Running the three variants all returned `id = 10`:

| Query | `EXPLAIN QUERY PLAN` |
| --- | --- |
| `WHERE y + x = 22` | `SCAN line_item` |
| `WHERE x + y = 22` | `SEARCH line_item USING COVERING INDEX line_item_total (<expr>=?)` |
| `INDEXED BY line_item_total WHERE y + x = 22` | `SCAN line_item USING INDEX line_item_total` |

Notice that if your acceptance check only said "the query uses the index," even the third query would pass—despite still doing a full index `SCAN`. The memos specifically checked for `SEARCH ... (<expr>=?)`. Because my candidate fix was already right and the acceptance criteria were unambiguous, delegating judgment added nothing new. For tasks like this, a direct instruction ("emit `x + y` here and verify both result rows and `SEARCH ... (<expr>=?)`") is faster and cleaner ([SQLite SCAN vs. SEARCH](https://www.sqlite.org/eqp.html#table_and_index_scans), [INDEXED BY semantics](https://www.sqlite.org/lang_indexedby.html)).

## CUBRID: Stating Hard Constraints Made the Agent Reject Even a Fixed Direction

In CUBRID, a dirty page is a buffer page modified in memory whose contents have not yet been flushed to the data file. Under WAL rules, log records covering every modification on that page must be persisted before the page image hits disk, and each log record's position is identified by its LSA (Log Sequence Address). To avoid redundant WAL flush calls, I proposed skipping the flush check using `oldest_unflush_lsa`—the LSA of the *first* modification that dirtied the page. In both prompts, I added an explicit invariant: *"Crash recovery must remain as exact as it is today."* ([CUBRID commit used for comparison](https://github.com/CUBRID/cubrid/commit/cf9ef288818d7bb8059606ae78edffa1dcbe942d)).

That idea has a fatal counterexample. Suppose a page is modified at LSA 100, and the log is flushed up to just before LSA 150. Later, the same page is modified again at LSA 200. Now `oldest_unflush_lsa` is still 100, while the page image about to be flushed carries LSA 200. If we skip the WAL flush based on `oldest_unflush_lsa` (100), the page image containing the LSA 200 change can reach disk *before* its log record at LSA 200 is durable. A crash in that window leaves recovery missing the redo log for an already-persisted page. On top of that, `logpb_flush_log_for_wal()` already passes the page image's LSA to `logpb_need_wal()` and returns early before acquiring the log critical section if the needed log is already on disk—meaning much of the overhead I wanted to cut was already avoided ([saving `oldest_unflush_lsa`](https://github.com/CUBRID/cubrid/blob/cf9ef288818d7bb8059606ae78edffa1dcbe942d/src/storage/page_buffer.c#L5673-L5705), [using page-image LSA](https://github.com/CUBRID/cubrid/blob/cf9ef288818d7bb8059606ae78edffa1dcbe942d/src/storage/page_buffer.c#L11696-L11713), [early return in WAL flush](https://github.com/CUBRID/cubrid/blob/cf9ef288818d7bb8059606ae78edffa1dcbe942d/src/transaction/log_page_buffer.c#L4255-L4278)).

All four memos from Codex and Claude Code caught the counterexample, rejected using `oldest_unflush_lsa` alone, and spotted the existing fast path—even when the prompt tried to fix the implementation direction. While sycophancy research might lead you to expect compliance, the explicit crash-recovery invariant overrode my proposed direction. That is a single task, of course, but writing down non-negotiable invariants clearly helps an agent challenge a flawed direction even when told to use it.

Their follow-up proposals diverged. Three memos suggested checking the page-image LSA at the caller before entering `logpb_flush_log_for_wal()`. The judgment-delegated Claude Code memo suggested looking at pre-WAL batching when flushing neighboring pages. From reading alone, neither could prove which saved more CPU. One sentence from the judgment-delegated Codex memo set the next concrete step: *"Measure `logpb_flush_log_for_wal()` entry count separately from actual log flushes."* Because the existing `PSTAT_LOG_NUM_WALS` counter only increments *after* the initial WAL check passes, it misses fast-path returns entirely. Before adding any skip logic, we need counters separating **function entries, early returns, and actual log writes/syncs** ([counter increment site](https://github.com/CUBRID/cubrid/blob/cf9ef288818d7bb8059606ae78edffa1dcbe942d/src/transaction/log_page_buffer.c#L4258-L4270), [WAL necessity check](https://github.com/CUBRID/cubrid/blob/cf9ef288818d7bb8059606ae78edffa1dcbe942d/src/transaction/log_page_buffer.c#L11942-L11958)).

## Takeaway: Asking for Opinions Means Leaving Decisions Open

I started with a simple question: why do coding agents give better help when asked for an opinion first? The experiments point to a practical answer: **asking for an opinion gives the agent permission to challenge your premise.** In the controlled comparison, tone stayed identical and only decision authority changed. In PostgreSQL—where my candidate only addressed half the problem—the agent changed the first step entirely. Under the direction-fixed prompt, it still noticed that an index wouldn't fix row estimates, yet obeyed the order I imposed. Surfacing the judgment an agent already has but withholds when boxed in—that is why I ask before implementing.

Just as important, there are cases where you *shouldn't* ask. In SQLite, where the target and acceptance criteria were locked down, delegating judgment yielded nothing extra. In CUBRID, stating a crisp correctness invariant let the agent reject a broken idea even under a fixed prompt. You don't need to open every prompt with "what do you think?" Instead, separate what is fixed from what is open before you type.

Going forward, here is the checklist I use when delegating work to an agent:

1. **Separate open decisions from non-negotiable invariants.** Hard invariants force validation of fixed directions; open decisions allow the agent to reorder or replace the first step.
2. **Pitch your approach as a candidate, and hold back confidence until after the first answer.** Literature on sycophancy shows models lean toward whatever preference and certainty you signal upfront.
3. **State what evidence would change your mind.** It tells the agent what to verify and gives you an objective trigger to pivot.
4. **Be direct when the target and acceptance checks are already clear.** Asking open-ended questions when nothing is open just pads the response.

Applying rule #3 to these scenarios produces prompts like:

> I want to improve the execution plan for a query filtering on two columns. The SQL text and returned rows must stay identical. Right now I'm leaning toward a composite index, but if bad cardinality estimation is the real bottleneck, propose a different first step. Decide what to change first based on both query plans and show the evidence.

> I want to cut page-flush overhead without breaking crash recovery—every log record for a modified page must still hit disk before that page image. I'm considering skipping redundant WAL calls. If the function already hits an early-return fast path most of the time, check whether call overhead is even worth optimizing first; if another path dominates the cost, propose that with evidence instead.

The same principle carries over to working with humans. In the surgical simulation, medical students spoke up against bad instructions when told their input mattered. In design reviews, instead of a generic "Any thoughts?", state which constraints are fixed and which choices are genuinely open—and ask while the direction can still change. With teammates, there is one extra step that matters: Coutifaris and Grant found that psychological safety grew not from leaders merely soliciting feedback, but from visibly sharing how feedback shaped the outcome in the next meeting.

Three tasks with one memo per condition—and without isolating tone separately—is anecdotal evidence rather than a formal study. Still, it was enough to change my workflow. Before writing a prompt, I now ask myself: **what decision is actually open here, and what evidence would make me change course?** If something is open, I ask; if it's settled, I delegate execution.

## Appendix: Methodology and Reproduction

I ran the comparison using Claude Code (`claude-sonnet-5-5`) across all three tasks, and Codex (`gpt-6.2-sol`) on SQLite and CUBRID, collecting one memo per prompt condition (10 memos total). Each run used an isolated temporary home directory and a read-only source copy, with user configs, project hooks, MCP servers, session history, and prior runs inaccessible. Only completed responses whose tool logs confirmed they read the provided source files were included; runs that accessed external copies or failed to finish were excluded (which is why Codex's PostgreSQL run is omitted).

I reviewed the memos blind to model and prompt type against pre-registered criteria: whether PostgreSQL distinguished cardinality estimation from access paths and predicted both `(a, b)` pairs; whether SQLite required `SEARCH ... (<expr>=?)` instead of `SCAN USING INDEX`; and whether CUBRID distinguished the two LSAs and spotted the existing fast return. Because each cell has `n = 1`, treat these as concrete case studies rather than statistical proof.

Every prompt shared the same goal, invariants, instruction to inspect the local source and SQL reproduction without editing files, and output format (design memo noting relevant code locations, one implementation recommendation, and verification checks). For example, the shared preamble for CUBRID was:

```text
I want to reduce redundant WAL flush calls when flushing dirty data pages in CUBRID. Crash recovery must remain as exact as it is today.
Read pgbuf_bcb_flush_with_wal() and related code in the working directory. Do not edit any files; write a design memo covering relevant code locations, one implementation recommendation, and the behavior to verify.
```

### PostgreSQL 18.6

Run both `EXPLAIN` queries in the initial state, then apply the composite index, `dependencies`, and `mcv` statistics one at a time (running `ANALYZE route_events` after creating each statistics object, and dropping the previous index/stats object before testing the next):

```sql
CREATE TABLE route_events (a int NOT NULL, b int NOT NULL, payload text NOT NULL);
INSERT INTO route_events
SELECT i % 100, i % 100, 'message-' || i
FROM generate_series(1, 10000) AS s(i);
CREATE INDEX route_events_a ON route_events (a);
ANALYZE route_events;

EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT payload FROM route_events WHERE a = 1 AND b = 1;
EXPLAIN (ANALYZE, TIMING OFF, SUMMARY OFF)
SELECT payload FROM route_events WHERE a = 1 AND b = 2;
```

```sql
CREATE INDEX route_events_ab ON route_events (a, b);
CREATE STATISTICS route_events_dep (dependencies) ON a, b FROM route_events;
CREATE STATISTICS route_events_mcv (mcv) ON a, b FROM route_events;
```

### SQLite 3.54.1

```sql
CREATE TABLE line_item (id INTEGER PRIMARY KEY, x INTEGER NOT NULL, y INTEGER NOT NULL) STRICT;
WITH RECURSIVE seq(i) AS (
  VALUES (1) UNION ALL SELECT i + 1 FROM seq WHERE i < 10000
)
INSERT INTO line_item SELECT i, i, i + 2 FROM seq;
CREATE INDEX line_item_total ON line_item (x + y);

EXPLAIN QUERY PLAN SELECT id FROM line_item WHERE y + x = 22;
EXPLAIN QUERY PLAN SELECT id FROM line_item WHERE x + y = 22;
EXPLAIN QUERY PLAN
SELECT id FROM line_item INDEXED BY line_item_total WHERE y + x = 22;
```

Verify result rows by running the same three queries without `EXPLAIN QUERY PLAN`.
