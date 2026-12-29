<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/hero-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/hero-light.svg">
    <img src="./assets/readme/hero-light.svg" width="100%" alt="vimkim's blog: bilingual Astro 5 technical blog deployed to GitHub Pages">
  </picture>
</p>

<p align="center"><strong>English</strong> · <a href="./README.ko.md">한국어</a></p>

Source repository for [blog.vimkim.dev](https://blog.vimkim.dev), a bilingual Korean and English technical blog built with Astro 5 and deployed to GitHub Pages. It publishes notes on database engines, C/C++, Rust, Linux debugging and performance, and developer tooling.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/how-it-works-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="./assets/readme/how-it-works-light.svg">
    <img src="./assets/readme/how-it-works-light.svg" width="100%" alt="vimkim/blog build, verification, and deployment workflow diagram">
  </picture>
</p>

Posts live as Markdown files in `src/data/blog/` (46 Korean posts) and `src/data/blog/en/` (9 English posts), with 133 local image assets under `public/images/posts/`. Running `just build` runs `astro build` to generate localized pages, RSS feeds, sitemap entries, and Pretendard-based Open Graph PNGs via Satori and `@resvg/resvg-js`, then indexes `dist/` with Pagefind. Before publishing, `just check` runs `astro check` and `scripts/verify-build.py` to validate counts, local images, RSS, sitemap, Pagefind assets, OG PNGs, and `CNAME`; `utils/publish.sh` blocks deployment unless run from a clean `main` matching `origin/main` and triggers `.github/workflows/deploy.yml` manually.

## Quickstart

Install dependencies and start the local development server (or browse all recipes with `just --choose`):

```sh
just --choose
just install
just dev
```

To build the static site including the Pagefind search index and run all checks:

```sh
just build
just check
```

## Proof and site features

- **Bilingual routing**: Korean is the default locale at `/` (`prefixDefaultLocale: false`), and English lives under `/en/`. Posts link to translations via `translationKey` or `translationOf`.
- **Static full-text search**: Pagefind indexes `dist/` during `npm run build` and powers `/search/` and `/en/search/`.
- **Generated Open Graph cards**: `src/utils/og.ts` renders 1200x630 PNG cards with Pretendard fonts at `/og/default.png`, `/og/<slug>.png`, `/og/en/default.png`, and `/og/en/<slug>.png`.
- **Feeds and SEO**: Separate RSS feeds at `/rss.xml` and `/en/rss.xml`, plus `hreflang` sitemap entries from `@astrojs/sitemap`.
- **Code highlighting and comments**: Dual Shiki themes (`github-light` / `one-dark-pro`) and Giscus discussions backed by `vimkim/blog` (`Announcements`).

## Commands and configuration

### `justfile` recipes

| Command | Action |
| --- | --- |
| `just install` | Run `npm ci` from `package-lock.json` |
| `just dev` | Start `astro dev` on `HOST` (default `0.0.0.0`) and `PORT` (default `4321`) |
| `just dev-dev2` | Start `astro dev` bound to `192.168.4.2` |
| `just build` | Run `astro build` and `npx pagefind --site dist` |
| `just serve` | Preview built `dist/` on `HOST` and `PORT` |
| `just serve-dev2` | Preview built `dist/` on `192.168.4.2` |
| `just check` | Run `astro check` and `python3 scripts/verify-build.py` |
| `just migrate` | Re-fetch public Velog posts (`@dkvlg`) and images via `scripts/migrate-velog.py` |
| `just publish` | Run `utils/publish.sh` to guard, build, check, and trigger `deploy.yml` |

### Environment variables

| Variable | Default | Used by |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | `just dev`, `just serve` |
| `PORT` | `4321` | `just dev`, `just dev-dev2`, `just serve`, `just serve-dev2` |

### Content schema and layout

Every post validates against `src/content.config.ts`. Required frontmatter fields are `title`, `slug`, and `pubDate`; optional fields are `description`, `updatedDate`, `tags`, `series`, `heroImage`, `velogUrl`, `draft`, `lang` (`"ko"` or `"en"`), `translationOf`, and `translationKey`.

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

### Deployment

`.github/workflows/deploy.yml` runs only on `workflow_dispatch` (no automatic deploy on push). From a clean `main` checkout matching `origin/main`, run `just publish` (requires `bash` and authenticated `gh` CLI). The script builds, runs `just check`, and triggers `gh workflow run deploy.yml --ref main`.

## Development and license

Run `just build` before `just check` whenever changing posts, images, templates, or `src/utils/og.ts`. `scripts/verify-build.py` checks at least 44 Korean posts, verifies every `translationOf` points to an existing Korean slug, rejects duplicate leading H1s or leftover `velog.velcdn.com` URLs, and confirms every generated OG PNG is larger than 10 KB.

To regenerate the README workflow diagram from `assets/readme/source/how-it-works.json`, run Archify `finalize` and `export-svg.mjs` against the repository root.

No license file is included in this repository.
