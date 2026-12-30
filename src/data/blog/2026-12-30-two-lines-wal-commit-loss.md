---
title: "2줄 수정으로 SIGKILL 커밋 유실(20/20)을 잡은 CUBRID WAL 내구성 버그"
description: "클라이언트가 COMMIT 성공을 받은 직후 서버를 SIGKILL로 죽였을 때 커밋이 롤백되던 CUBRID(CBRD-28065) 결함의 원인, 2줄 수정, liveness 점검, 재현 수치, 계측 기반 성능 분석."
slug: "two-lines-wal-commit-loss"
pubDate: "2026-12-30T11:00:00.000Z"
tags: ["Database", "CUBRID", "WAL", "Systems", "C"]
lang: "ko"
draft: false
---

클라이언트가 `COMMIT` 성공 응답을 받은 직후 서버 프로세스를 `SIGKILL`로 종료하고 재시작했더니, 방금 커밋한 트랜잭션이 20번 중 20번 모두 롤백되었다. 원인은 `src/transaction/log_page_buffer.c`의 `logpb_flush_pages()`에 있던 경계 조건 하나(`<` vs `<=`)였다.

이 결함은 `develop`뿐 아니라 `release/11.4`, `release/11.3`, `release/10.2`에도 그대로 있었다. 이 글에서는 [CUBRID/cubrid#8642](https://github.com/CUBRID/cubrid/pull/8642) (`CBRD-28065`)를 통해 어떻게 문제가 발생했는지, 왜 수정이 2줄로 끝났는지, 그리고 대기가 영원히 멈추지 않는다는 사실과 성능 영향을 어떻게 검증했는지 정리한다.

## 1. 경계가 어긋난 지점: `nxio_lsa == flush_lsa`

CUBRID 로그 서브시스템에서 `nxio_lsa`는 "아직 디스크에 쓰지 않은 가장 낮은 LSA"다. 따라서 어떤 로그 레코드가 시작 LSA `L`을 가질 때, 그 레코드가 디스크에 내려갔음을 보장하는 조건은 **`L < nxio_lsa`**다.

엔진의 다른 곳들은 이 불변식을 일관되게 따른다. 대표적인 함수가 `logpb_need_wal()`로, `nxio_lsa <= lsa`이면 아직 디스크에 없다고 판정한다. 페이지 버퍼, double write buffer, CDC(`cdc_loginfo_producer_execute`, `cdc_find_user`, `cdc_validate_lsa`), HA 로그 전송(`logwr_pack_log_pages`) 모두 같은 기준을 쓴다.

유독 `logpb_flush_pages()`의 커밋 대기 루프만 기준이 달랐다.

- 기존 `logpb_flush_pages()` 대기 조건: `LSA_LT(&nxio_lsa, flush_lsa)` — 즉 `nxio_lsa < flush_lsa` 동안만 대기
- 탈출 조건: `LSA_GE(&nxio_lsa, flush_lsa)` — 즉 `nxio_lsa == flush_lsa`도 "디스크에 있음"으로 오판

이 상태는 희귀한 엣지 케이스가 아니다. 두 세션만 있어도 결정적으로 만들 수 있다.

1. 세션 A가 1번 행을 `UPDATE`하고 아직 커밋하지 않는다.
2. 세션 B가 2번 행을 `UPDATE`한 뒤 `COMMIT`하며 로그를 flush한다. 이때 A의 `UPDATE` 레코드까지 함께 디스크에 내려가고, flush가 끝나면 `nxio_lsa`는 B의 커밋 레코드 바로 뒤—곧 **다음 로그 레코드가 들어올 자리**—를 가리킨다.
3. 이제 세션 A가 `COMMIT`한다. A의 커밋 레코드 시작 LSA(`flush_lsa`)가 정확히 현재 `nxio_lsa`와 같아진다.
4. `logpb_flush_pages()`는 `nxio_lsa == flush_lsa`를 보고 기다리지 않고 즉시 반환한다. 클라이언트는 성공 응답을 받지만 커밋 레코드는 아직 메모리에만 있다.
5. 직후 `kill -9`로 서버가 죽으면, 재시작 복구는 디스크에서 A의 커밋 레코드를 찾지 못하고 A를 롤백한다.

## 2. 2줄 수정 (`+2 / -7`)

수정은 경계 판정을 직접 비교하는 대신, 이미 WAL 검사가 쓰고 있는 `logpb_need_wal(flush_lsa)`를 재사용하도록 바꾼 것이 전부다. 쓰지 않게 된 지역 변수 `nxio_lsa`와 대입 3곳도 함께 지웠다.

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

단순히 `LSA_LT`를 `LSA_LE`로 고치는 선택지도 있었지만, `logpb_need_wal()`을 그대로 쓰는 편이 낫다. "이 LSA가 디스크에 내려갔는가?"라는 내구성 경계를 코드베이스 **단 한 곳**에서만 정의하면 WAL 검사와 커밋 대기가 다시 어긋날 여지를 없앨 수 있기 때문이다.

동작이 달라지는 경우는 `nxio_lsa == flush_lsa` 하나뿐이다. 이전에는 바로 반환했고, 이제는 flush 한 번을 기다린다. 비동기 커밋(`async_commit=yes`)은 설계상 대기하지 않으므로 그대로고, 그룹 커밋은 같은 대기 루프를 공유하므로 함께 고쳐진다.

## 3. 대기가 멈추지 않는다는 증명 (호출자 전수 점검)

조건을 `<`에서 `<=`로 강화할 때 가장 먼저 의심해야 할 것은 **hang 가능성**이다. 호출자 중 하나라도 prior list에 넣지 않은 미래 LSA를 `flush_lsa`로 넘기면 대기가 끝나지 않는다.

`test/audit_flush_callers.py`로 `logpb_flush_pages()` 호출 지점을 전부 점검했다(`develop` 8곳 + release 라인 전용 `log_append_commit_postpone` 1곳).

| 호출 위치 | 기다리는 레코드 | 넘기는 LSA |
| --- | --- | --- |
| `log_change_tran_as_completed` (커밋) | `LOG_COMMIT` | `log_append_commit_log` / `log_append_repl_info_and_commit_log`의 `prior_lsa_next_record` 반환값 |
| `log_change_tran_as_completed` (체크포인트 중 abort) | `LOG_ABORT` | `log_append_abort_log`의 `prior_lsa_next_record` 반환값 |
| `log_append_ha_server_state` | `LOG_DUMMY_HA_SERVER_STATE` | `prior_lsa_next_record` 반환값 |
| `log_append_commit_postpone_obsolete` | `LOG_COMMIT_WITH_POSTPONE_OBSOLETE` | `prior_lsa_next_record` 반환값 |
| `log_complete_for_2pc` (2곳) | `LOG_2PC_COMMIT_INFORM_PARTICPS`, `LOG_2PC_ABORT_INFORM_PARTICPS` | `prior_lsa_next_record` 반환값 |
| `log_2pc_prepare_global_tran` | `LOG_2PC_PREPARE` | `prior_lsa_next_record` 반환값 |
| `log_2pc_append_start` | `LOG_2PC_START` | `prior_lsa_next_record` 반환값 |
| `log_2pc_append_decision` | `LOG_2PC_COMMIT_DECISION` | `prior_lsa_next_record` 반환값 |
| `log_append_commit_postpone` (release 라인만) | `LOG_COMMIT_WITH_POSTPONE` | `prior_lsa_next_record` 반환값 |

모든 호출자가 방금 prior list에 넣은 레코드의 시작 LSA를 넘긴다. 노드 할당 실패 시 LSA가 `NULL`이 되는 경우는 함수 앞부분의 `LSA_ISNULL` 분기에서 직접 flush하고 돌아가므로 대기 루프에 들어오지 않는다.

다른 스레드가 flush하지 않아도 대기는 다음 순서로 반드시 끝난다.

1. 호출자는 `prior_lsa_next_record`로 레코드를 prior list에 연결한 뒤 `logpb_flush_pages()`를 부른다.
2. 일반 커밋은 첫 반복부터, 그룹 커밋은 두 번째 반복(최대 1초 뒤)부터 `need_wakeup_LFT`가 참이다. 반복마다 `gc_mutex` 안에서 조건을 다시 확인하고 `log_wakeup_log_flush_daemon()`으로 flush를 요청한다. 요청이 서 있으면 데몬 주기는 0이다.
3. 데몬의 `log_flush_execute()`는 `logpb_flush_pages_direct()`로 prior list 전체를 로그 버퍼에 붙이고 flush한다. 레코드가 완성되어 있으므로 `nxio_lsa`는 대기 레코드 끝 뒤(`append_lsa`)로 전진하고, `gc_mutex` 안에서 `gc_cond`를 broadcast한다.
4. 대기자는 조건 확인부터 `pthread_cond_timedwait` 진입까지 `gc_mutex`를 쥐므로 broadcast를 놓치지 않는다. 대기 레코드가 prior list에 들어가기 전에 시작한 flush가 플래그를 지워도 다음 반복(최대 1초 뒤)이 다시 요청한다.
5. 서버 기동 전이거나 데몬이 없으면 처음부터 직접 flush하고 기다리지 않는다.

## 4. 재현 및 수정 전후 결과

모든 재현은 `cub_server`에 `SIGKILL`을 보낸 뒤 재시작하여 응답받은 커밋이 살아 있는지 확인했다. 표의 숫자는 **커밋 유실 횟수 / 서버 종료 횟수**다.

| 라인 | 빌드 | 결정적 재현 base | 결정적 재현 fix | 무작위 재현 base | 무작위 재현 fix | 2PC base | 2PC fix |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `develop` (`86b3c49c10`) | debug | 20 / 20 | 0 / 20 | 1 / 20 | 0 / 20 | 5 / 5 | 0 / 5 |
| `develop` (`86b3c49c10`) | release | 20 / 20 | 0 / 20 | - | - | - | - |
| `release/11.4` (`28b98c3496`) | debug | 20 / 20 | 0 / 20 | - | - | - | - |
| `release/11.3` (`15360995b5`) | debug | 20 / 20 | 0 / 20 | - | - | - | - |
| `release/10.2` (`45e25f1d35`) | debug | 16 / 20 | 0 / 20 | - | - | - | - |

- **결정적 재현**: 위 2세션 시나리오를 인덱스가 없는 표에서 실행했다. `develop`은 debug·release 모두 20/20 유실되었고 수정 후 0/20이었다.
- **무작위 재현**: 8개 세션이 자기 행에 `UPDATE`와 `COMMIT`을 반복하는 중 3~12초 뒤 서버를 죽였다. 수정 전 20번 중 1번, 세션 하나가 `16565`를 응답받았지만 재시작 뒤 `16564`로 되돌아가 있었다.
- **2PC 재현**: C API로 트랜잭션을 `PREPARE`한 뒤 서버를 죽이고, 다른 클라이언트가 붙어 `COMMIT`하고 다시 죽였다. 수정 전에는 5/5로 커밋 완료된 트랜잭션이 다시 `PREPARED` 상태로 살아났다.

## 5. 성능 측정: 노이즈를 숨기지 않고 답을 찾는 법

NVMe 볼륨(4 KiB 동기 쓰기 300회 기준 1.5~1.8초)에서 release 빌드 `base`와 `fix`를 라운드마다 순서를 바꿔가며 6라운드 번갈아 측정했다. 표는 6라운드 중앙값(최소–최대)이다.

| 세션 수 | 빌드 | 커밋 p50 (µs) | 커밋 평균 (µs) | 커밋 p99 (µs) | 커밋/초 | 커밋당 fsync |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 1 | base | 2060.5 (1216–3432) | 2044.85 (1662.1–3999.1) | 6303 (3793–10826) | 344.8 (201.5–433.6) | 0.999 (0.999–0.999) |
| 1 | fix | 1319 (1211–4162) | 1984.2 (1501–4770.2) | 7061 (3056–13922) | 396 (175.9–452.1) | 0.999 (0.999–0.999) |
| 8 | base | 3427.5 (2290–7434) | 3494.5 (2153–7691.5) | 9639 (4521–18403) | 1943.15 (867.6–2625.3) | 0.2575 (0.252–0.291) |
| 8 | fix | 3649 (2288–5057) | 4063.85 (2104.9–6591.8) | 11181 (3717–18202) | 1653.75 (1016.9–2751.6) | 0.255 (0.251–0.272) |

두 가지 사실이 보인다.

1. **커밋당 `fsync` 횟수는 같다**: 1세션 `0.999`, 8세션 약 `0.255`. 이 수정은 flush 횟수를 늘리지 않는다.
2. **원시 처리량/지연으로는 두 빌드를 구분할 수 없다**: 측정 동안 공용 호스트의 1분 load average가 35~143을 오갔고, 같은 빌드 내 라운드 편차(8세션 base `868–2625` 커밋/초)가 빌드 간 차이보다 컸다.

그래서 "평균 지연이 몇 % 바뀌는가"를 노이즈 속에서 추측하는 대신, **동작이 실제로 바뀌는 커밋(`nxio_lsa == flush_lsa`)을 직접 세는** 임시 계측을 넣었다.

- 1세션 × 3,000커밋: 2회 모두 **0건 (0%)**
- 8세션 × 8,000커밋: **184건 (2.3%)**, **228건 (2.9%)**

이 숫자는 두 가지 의미를 동시에 가진다. 수정 후에는 8세션 부하에서도 커밋의 2.3~2.9%만 flush 한 번을 더 기다리므로 평균 지연 영향은 추정 1~3% 이내로 위 측정 잡음보다 작다. 동시에, **수정 전에는 8세션에서 응답받은 커밋의 2~3%가 응답 시점에 아직 디스크에 없었다**는 뜻이기도 하다.

## 6. 정리와 링크

- 경계 불변식(`L < nxio_lsa` vs `nxio_lsa <= L`)을 호출 지점마다 손으로 비교하지 말고 `logpb_need_wal()` 같은 단일 함수로 모아야 한다.
- 대기 조건을 강화할 때는 호출자 전수 점검과 wakeup/broadcast 경로 추적으로 hang 가능성을 먼저 배제해야 한다.
- 원시 벤치마크의 노이즈가 예상 효과보다 클 때는, 동작이 갈리는 경로의 발생 빈도를 직접 계측하는 편이 훨씬 정직하고 정확하다.
- 제한 사항: `release/11.2`는 대상 버전이 아니라 수정하지 않았으며, 백포트 라인은 결정적 재현으로 검증했다. HA 복제(`applylogdb`) 영향은 별도로 시험하지 않았다.

원본 PR과 전체 검증 기록:
- PR: [CUBRID/cubrid#8642](https://github.com/CUBRID/cubrid/pull/8642)
- 상세 검증 및 스크립트: [my-cubrid-docs/cbrd-28065/verification.md](https://github.com/vimkim/my-cubrid-docs/blob/main/cbrd-28065/verification.md)
