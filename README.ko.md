<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/hero-light.svg">
    <img src="./assets/readme/hero-light.svg" width="100%" alt="vimkim's blog: Astro 5 기반 한영 기술 블로그">
  </picture>
</p>

<p align="center"><a href="./README.md">English</a> · <strong>한국어</strong></p>

Astro 5로 빌드해 GitHub Pages에 배포하는 [blog.vimkim.dev](https://blog.vimkim.dev)의 소스 저장소입니다. 데이터베이스 엔진, C/C++, Rust, Linux 디버깅과 성능, 개발 도구에 관한 글을 한국어와 영어로 발행합니다.

## 동작 방식

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/how-it-works-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/how-it-works-light.svg">
    <img src="./assets/readme/how-it-works-light.svg" width="100%" alt="vimkim/blog 빌드, 검증, 배포 워크플로 다이어그램">
  </picture>
</p>

글은 `src/data/blog/`(한국어 46편)와 `src/data/blog/en/`(영어 9편)에 Markdown으로 저장하고, 로컬 이미지 133개는 `public/images/posts/`에 둡니다. `just build`는 `astro build`로 언어별 페이지, RSS, 사이트맵, Satori 및 `@resvg/resvg-js` 기반 Pretendard OG PNG를 생성한 뒤 `dist/`에 Pagefind 검색 인덱스를 만듭니다. 배포 전 `just check`가 `astro check`와 `scripts/verify-build.py`로 글 수, 로컬 이미지, RSS, 사이트맵, Pagefind 자산, OG PNG, `CNAME`을 검사하며, `utils/publish.sh`는 깨끗한 `main`이 `origin/main`과 일치할 때만 `.github/workflows/deploy.yml`을 수동 실행합니다.

## 빠른 시작

의존성을 설치하고 로컬 개발 서버를 띄웁니다(`just --choose`로 전체 레시피를 선택할 수 있습니다).

```sh
just --choose
just install
just dev
```

Pagefind 검색 인덱스를 포함한 정적 빌드와 전체 검증은 다음 명령으로 실행합니다.

```sh
just build
just check
```

## 주요 기능

- **한영 이중 언어 라우팅**: 한국어는 기본 로케일(`prefixDefaultLocale: false`)로 `/`에서, 영어는 `/en/`에서 제공합니다. 번역 글은 `translationKey` 또는 `translationOf`로 연결합니다.
- **정적 전문 검색**: `npm run build` 과정에서 Pagefind가 `dist/`를 인덱싱해 `/search/`와 `/en/search/`를 지원합니다.
- **OG 카드 자동 생성**: `src/utils/og.ts`가 Pretendard 폰트로 1200x630 PNG를 `/og/default.png`, `/og/<slug>.png`, `/og/en/default.png`, `/og/en/<slug>.png`에 생성합니다.
- **피드와 사이트맵**: `/rss.xml`과 `/en/rss.xml`을 따로 내보내고, `@astrojs/sitemap`으로 `hreflang` 항목을 생성합니다.
- **코드 하이라이트와 댓글**: Shiki 듀얼 테마(`github-light` / `one-dark-pro`)와 `vimkim/blog` Discussions(`Announcements`) 기반 Giscus 댓글을 사용합니다.

## 명령어와 설정

### `justfile` 레시피

| 명령어 | 설명 |
| --- | --- |
| `just install` | `package-lock.json` 기준으로 `npm ci` 실행 |
| `just dev` | `HOST`(기본 `0.0.0.0`), `PORT`(기본 `4321`)에서 `astro dev` 실행 |
| `just dev-dev2` | `192.168.4.2`에 바인딩해 `astro dev` 실행 |
| `just build` | `astro build`와 `npx pagefind --site dist` 실행 |
| `just serve` | 빌드된 `dist/`를 `HOST`, `PORT`에서 미리보기 |
| `just serve-dev2` | 빌드된 `dist/`를 `192.168.4.2`에서 미리보기 |
| `just check` | `astro check`와 `python3 scripts/verify-build.py` 실행 |
| `just migrate` | `scripts/migrate-velog.py`로 공개 Velog 글(`@dkvlg`)과 이미지 재수집 |
| `just publish` | `utils/publish.sh`로 가드 확인, 빌드, 검증 후 `deploy.yml` 실행 |

### 환경 변수

| 변수 | 기본값 | 사용 레시피 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | `just dev`, `just serve` |
| `PORT` | `4321` | `just dev`, `just dev-dev2`, `just serve`, `just serve-dev2` |

### 콘텐츠 스키마와 디렉터리 구조

모든 글은 `src/content.config.ts`의 Zod 스키마를 통과해야 합니다. 필수 필드는 `title`, `slug`, `pubDate`이며, 선택 필드는 `description`, `updatedDate`, `tags`, `series`, `heroImage`, `velogUrl`, `draft`, `lang`(`"ko"` 또는 `"en"`), `translationOf`, `translationKey`입니다.

```text
blog/
├── .github/workflows/deploy.yml   # Manual workflow_dispatch build & GitHub Pages deploy (Node 22)
├── public/
│   ├── CNAME                      # blog.vimkim.dev
│   └── images/posts/              # 133 localized post images
├── scripts/
│   ├── migrate-velog.py           # GraphQL importer for public Velog posts (@dkvlg)
│   └── verify-build.py            # Build auditor for counts, images, RSS, sitemap, OG PNGs
├── src/
│   ├── config.ts                  # Site metadata and Giscus IDs
│   ├── content.config.ts          # Astro Content Layer glob loader and Zod schema
│   ├── data/blog/                 # 46 KO Markdown posts + en/ (9 EN Markdown posts)
│   ├── i18n.ts                    # Locale paths and UI strings
│   ├── pages/                     # Route entrypoints (/, /en/, /rss.xml, /og/*.png)
│   ├── utils/                     # posts.ts helpers and Satori/resvg og.ts renderer
│   └── views/                     # Shared Astro page templates
└── utils/publish.sh               # Clean-main guard and gh workflow run wrapper
```

### 배포

`.github/workflows/deploy.yml`은 `workflow_dispatch`로만 실행되며 푸시 시 자동 배포되지 않습니다. `origin/main`과 커밋이 같은 깨끗한 `main` 체크아웃에서 `just publish`를 실행합니다(`bash`와 인증된 `gh` CLI 필요). 스크립트가 빌드와 `just check`를 마친 뒤 `gh workflow run deploy.yml --ref main`을 호출합니다.

## 개발과 라이선스

글, 이미지, 템플릿, `src/utils/og.ts`를 수정하면 `just build`를 먼저 돌린 뒤 `just check`를 실행합니다. `scripts/verify-build.py`는 한국어 글 최소 44편, `translationOf` 대상 존재 여부, 본문 첫 H1 중복이나 `velog.velcdn.com` 잔여 URL 여부, 생성된 OG PNG 크기(10 KB 초과)를 확인합니다.

`assets/readme/source/how-it-works.json`에서 워크플로 다이어그램을 다시 만들 때는 저장소 루트에서 Archify `finalize`와 `export-svg.mjs`를 실행합니다.

이 저장소에는 별도의 라이선스 파일이 없습니다.
