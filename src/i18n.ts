import { SITE } from "./config";

export type Locale = "ko" | "en";

export const DEFAULT_LOCALE: Locale = "ko";
export const LOCALES = ["ko", "en"] as const;

export function otherLocale(locale: Locale): Locale {
  return locale === "ko" ? "en" : "ko";
}

export const SITE_I18N: Record<
  Locale,
  {
    title: string;
    description: string;
    heroDesc: string;
    ogLocale: string;
    rssLang: string;
    giscusLang: string;
    collatorLocale: string;
  }
> = {
  ko: {
    title: SITE.title,
    description: SITE.description,
    heroDesc:
      "Systems & Database Software Engineer 김대현(vimkim)의 기술 블로그입니다. 데이터베이스 엔진, Rust, Linux 개발 환경과 문제 해결 과정을 기록합니다.",
    ogLocale: "ko_KR",
    rssLang: "ko",
    giscusLang: "ko",
    collatorLocale: "ko",
  },
  en: {
    title: SITE.title,
    description:
      "Engineering notes on database internals, C/C++, Rust, Linux debugging & performance, and CLI/TUI tooling by Daehyun Kim (vimkim).",
    heroDesc:
      "Engineering notes by Daehyun Kim (vimkim), Systems & Database Software Engineer. Writing on database internals, C/C++, Rust, Linux debugging, and developer tooling.",
    ogLocale: "en_US",
    rssLang: "en",
    giscusLang: "en",
    collatorLocale: "en",
  },
};

export function localePrefix(locale: Locale): string {
  return locale === "en" ? "/en" : "";
}

export function localePath(locale: Locale, path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (locale === "ko") {
    return normalized;
  }
  if (normalized === "/") {
    return "/en/";
  }
  return `/en${normalized}`;
}

export function postPath(locale: Locale, slug: string): string {
  return `${localePrefix(locale)}/posts/${encodeURIComponent(slug)}/`;
}

export function tagPath(locale: Locale, tagSlug: string): string {
  return `${localePrefix(locale)}/tags/${encodeURIComponent(tagSlug)}/`;
}

export function seriesPath(locale: Locale, seriesSlug: string): string {
  return `${localePrefix(locale)}/series/${encodeURIComponent(seriesSlug)}/`;
}

export function rssPath(locale: Locale): string {
  return locale === "en" ? "/en/rss.xml" : "/rss.xml";
}

export function ogDefaultPath(locale: Locale): string {
  return locale === "en" ? "/og/en/default.png" : "/og/default.png";
}

export function ogPostPath(locale: Locale, slug: string): string {
  return locale === "en"
    ? `/og/en/${encodeURIComponent(slug)}.png`
    : `/og/${encodeURIComponent(slug)}.png`;
}

export function formatDateLocale(date: Date, locale: Locale): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return locale === "en" ? `${year}-${month}-${day}` : `${year}.${month}.${day}`;
}

export function formatReadingTime(locale: Locale, minutes: number): string {
  return locale === "en" ? `${minutes} min read` : `${minutes}분 읽기`;
}

export function formatReadingShort(locale: Locale, minutes: number): string {
  return locale === "en" ? `${minutes}m` : `${minutes}분`;
}

export function formatPostCount(locale: Locale, count: number): string {
  if (locale === "en") {
    return `${count} ${count === 1 ? "post" : "posts"}`;
  }
  return `${count}편`;
}

export const UI_TEXT = {
  ko: {
    nav: {
      posts: "Posts",
      tags: "Tags",
      series: "Series",
      search: "Search",
      about: "About",
      cv: "CV",
      ariaLabel: "Main navigation",
      langSwitchAria: "언어 선택",
      toggleThemeAria: "Toggle dark mode",
    },
    home: {
      summaryStat: (count: number, oldest: number, latest: number) =>
        `총 ${count}편의 글 (${oldest}\u2013${latest})`,
      allPostsCta: (count: number) => `전체 글 인덱스 (${count})`,
      recentPosts: "최근 글",
      sortFilterLink: "전체 글 정렬·필터",
      showingRecent: (shown: number, total: number) =>
        `최근 ${shown}편 표시 중 (전체 ${total}편)`,
      viewTableCta: "전체 글 표로 보기",
      sidebarAria: "아카이브 탐색",
      yearsHeading: "연도별 아카이브",
      seriesHeading: "시리즈",
      tagsHeading: "주요 태그",
      allLabel: "전체",
      yearLabel: (year: number) => `${year}년`,
      emptyTitle: "아직 게시된 글이 없습니다",
      emptyBody: "곧 새로운 글이 게시됩니다.",
    },
    postsIndex: {
      pageTitle: "Posts",
      pageDescription:
        "전체 블로그 글 인덱스 — 제목, 날짜, 분량, 태그, 시리즈별 정렬 및 필터",
      heading: "전체 글",
      initialStatus: (count: number) => `총 ${count}편 · 작성일 최신순`,
      viewAria: "목록 보기 방식",
      viewTable: "표 보기",
      viewList: "요약 보기",
      toolbarAria: "글 필터 및 정렬",
      searchPlaceholder: "제목, 설명, 태그 필터...",
      searchAria: "제목, 설명, 태그 필터",
      yearAria: "연도 필터",
      allYears: "모든 연도",
      tagAria: "태그 필터",
      allTags: "모든 태그",
      seriesAria: "시리즈 필터",
      allSeries: "모든 시리즈",
      sortAria: "정렬 기준",
      sortLabels: {
        "date-desc": "작성일 최신순",
        "date-asc": "작성일 오래된순",
        "updated-desc": "최근 수정순",
        "title-asc": "제목 가나다순",
        "title-desc": "제목 역순",
        "length-desc": "분량 긴 글 먼저",
        "length-asc": "분량 짧은 글 먼저",
      },
      reset: "초기화",
      colDate: "작성일",
      colTitle: "제목",
      colTags: "태그",
      colLength: "분량",
      emptyFiltered: "조건에 맞는 글이 없습니다.",
      emptyReset: "필터 초기화",
      emptyArchiveTitle: "아직 게시된 글이 없습니다",
      emptyArchiveBody: "새로운 글이 추가되면 이곳에서 정렬·필터링할 수 있습니다.",
      statusTotalPrefix: "총 ",
      statusTotalSuffix: "편",
      statusShownPrefix: "표시 ",
      statusShownSep: " / ",
      statusShownSuffix: "편",
    },
    postDetail: {
      updatedPrefix: "수정",
      seriesNavAria: "Series navigation",
      seriesPrefix: "시리즈:",
      currentPost: "현재 글",
      velogNoticePrefix: "이 글은 과거 Velog(",
      velogNoticeSuffix: ")에서 이전되었습니다.",
      postNavAria: "Post navigation",
      newerLabel: "다음 글",
      olderLabel: "이전 글",
      railAria: "글 보조 탐색",
      backToTop: "맨 위로",
      allPostsLink: "전체 글 인덱스",
      translationPrefix: "English version:",
    },
    toc: {
      title: "목차",
      ariaLabel: "목차",
    },
    tags: {
      pageTitle: "Tags",
      pageDescription: "태그별 글 모음",
      heading: "태그",
      totalCount: (count: number) => `총 ${count}개의 태그`,
      filterPlaceholder: "태그 이름 필터...",
      filterAria: "태그 이름 필터",
      sortAria: "태그 정렬 기준",
      sortCount: "글 많은순",
      sortAlpha: "가나다순",
      statusPrefixTotal: "총 ",
      statusPrefixShown: "표시 ",
      statusSep: " / ",
      statusSuffix: "개의 태그",
      emptyTitle: "아직 등록된 태그가 없습니다",
      emptyBody: "글이 게시되면 태그 목록이 표시됩니다.",
      detailDescription: (tag: string) => `#${tag} 태그 글 목록`,
      detailAllTags: "전체 태그 보기",
      detailInIndex: "전체 인덱스에서 정렬/필터",
      detailCount: (count: number) => `${count}개의 글`,
    },
    series: {
      pageTitle: "Series",
      pageDescription: "연재 시리즈 목록",
      heading: "시리즈",
      totalCount: (count: number) => `총 ${count}개의 시리즈`,
      latestUpdated: "최근 업데이트",
      emptyTitle: "아직 등록된 시리즈가 없습니다",
      emptyBody: "시리즈 글이 게시되면 이곳에 모아 보여집니다.",
      detailDescription: (name: string) => `시리즈: ${name}`,
      detailCount: (count: number) => `총 ${count}편 (작성순)`,
      detailAllSeries: "전체 시리즈 보기",
      detailInIndex: "전체 인덱스에서 보기",
    },
    search: {
      pageTitle: "Search",
      pageDescription: "블로그 전체 글 검색",
      heading: "검색",
      introPrefix:
        "제목과 본문 전체를 검색합니다. 날짜·제목·태그 기준으로 정렬해 훑어보려면 ",
      introLink: "전체 글 인덱스",
      introSuffix: "를 이용하세요.",
      pagefind: {
        placeholder: "검색어를 입력하세요...",
        zero_results: "\"[SEARCH_TERM]\"에 대한 검색 결과가 없습니다.",
        many_results: "\"[SEARCH_TERM]\" 검색 결과 [COUNT]건",
        one_result: "\"[SEARCH_TERM]\" 검색 결과 1건",
        searching: "검색 중...",
      },
      devNotice:
        "검색 인덱스는 프로덕션 빌드(<code>just build</code> / <code>npm run build</code>) 후에 생성됩니다. 개발 서버에서는 빌드 후 <code>just serve</code>로 확인해 주세요.",
      emptyTitle: "아직 검색할 글이 없습니다",
      emptyBody: "글이 게시되고 빌드되면 전체 본문 검색이 활성화됩니다.",
    },
    about: {
      pageTitle: "About",
      pageDescription: "김대현(vimkim) 소개 및 링크",
    },
  },
  en: {
    nav: {
      posts: "Posts",
      tags: "Tags",
      series: "Series",
      search: "Search",
      about: "About",
      cv: "CV",
      ariaLabel: "Main navigation",
      langSwitchAria: "Language switcher",
      toggleThemeAria: "Toggle dark mode",
    },
    home: {
      summaryStat: (count: number, oldest: number, latest: number) =>
        `${count} ${count === 1 ? "post" : "posts"} (${oldest}\u2013${latest})`,
      allPostsCta: (count: number) => `All English posts (${count})`,
      recentPosts: "Recent Posts",
      sortFilterLink: "Browse & filter all",
      showingRecent: (shown: number, total: number) =>
        `Showing ${shown} of ${total} ${total === 1 ? "post" : "posts"}`,
      viewTableCta: "Open full index",
      sidebarAria: "Archive navigation",
      yearsHeading: "Archive by Year",
      seriesHeading: "Series",
      tagsHeading: "Top Tags",
      allLabel: "All",
      yearLabel: (year: number) => `${year}`,
      emptyTitle: "English edition is being curated",
      emptyBody:
        "Selected deep dives on database internals, Linux debugging, Rust, and developer tooling are being transcreated into English.",
    },
    postsIndex: {
      pageTitle: "Posts",
      pageDescription:
        "Full English post index — sort and filter by title, date, length, tag, or series",
      heading: "All Posts",
      initialStatus: (count: number) =>
        `${count} ${count === 1 ? "post" : "posts"} · Newest first`,
      viewAria: "List view mode",
      viewTable: "Table",
      viewList: "Summary",
      toolbarAria: "Filter and sort posts",
      searchPlaceholder: "Filter by title, summary, tag...",
      searchAria: "Filter by title, summary, or tag",
      yearAria: "Filter by year",
      allYears: "All years",
      tagAria: "Filter by tag",
      allTags: "All tags",
      seriesAria: "Filter by series",
      allSeries: "All series",
      sortAria: "Sort order",
      sortLabels: {
        "date-desc": "Newest first",
        "date-asc": "Oldest first",
        "updated-desc": "Recently updated",
        "title-asc": "Title A–Z",
        "title-desc": "Title Z–A",
        "length-desc": "Longest first",
        "length-asc": "Shortest first",
      },
      reset: "Reset",
      colDate: "Date",
      colTitle: "Title",
      colTags: "Tags",
      colLength: "Read",
      emptyFiltered: "No posts match the current filters.",
      emptyReset: "Reset filters",
      emptyArchiveTitle: "No English posts published yet",
      emptyArchiveBody:
        "Selected Korean engineering posts are being transcreated here. Meanwhile, you can browse the Korean archive or read the About page.",
      statusTotalPrefix: "",
      statusTotalSuffix: " posts",
      statusShownPrefix: "Showing ",
      statusShownSep: " / ",
      statusShownSuffix: " posts",
    },
    postDetail: {
      updatedPrefix: "Updated",
      seriesNavAria: "Series navigation",
      seriesPrefix: "Series:",
      currentPost: "current",
      velogNoticePrefix: "Originally written in Korean on Velog (",
      velogNoticeSuffix: ").",
      postNavAria: "Post navigation",
      newerLabel: "Newer",
      olderLabel: "Older",
      railAria: "Article navigation",
      backToTop: "Back to top",
      allPostsLink: "All English posts",
      translationPrefix: "한국어 원문:",
    },
    toc: {
      title: "Contents",
      ariaLabel: "Table of contents",
    },
    tags: {
      pageTitle: "Tags",
      pageDescription: "Posts grouped by tag",
      heading: "Tags",
      totalCount: (count: number) =>
        `${count} ${count === 1 ? "tag" : "tags"}`,
      filterPlaceholder: "Filter tags...",
      filterAria: "Filter tags",
      sortAria: "Tag sort order",
      sortCount: "Most posts",
      sortAlpha: "A–Z",
      statusPrefixTotal: "",
      statusPrefixShown: "Showing ",
      statusSep: " / ",
      statusSuffix: " tags",
      emptyTitle: "No English tags yet",
      emptyBody: "Tags will appear here once English posts are published.",
      detailDescription: (tag: string) => `English posts tagged #${tag}`,
      detailAllTags: "All tags",
      detailInIndex: "Filter in full index",
      detailCount: (count: number) =>
        `${count} ${count === 1 ? "post" : "posts"}`,
    },
    series: {
      pageTitle: "Series",
      pageDescription: "Multi-part engineering series",
      heading: "Series",
      totalCount: (count: number) =>
        `${count} ${count === 1 ? "series" : "series"}`,
      latestUpdated: "Latest",
      emptyTitle: "No English series yet",
      emptyBody: "Series will appear here once English series posts are published.",
      detailDescription: (name: string) => `Series: ${name}`,
      detailCount: (count: number) =>
        `${count} ${count === 1 ? "part" : "parts"} (chronological)`,
      detailAllSeries: "All series",
      detailInIndex: "View in full index",
    },
    search: {
      pageTitle: "Search",
      pageDescription: "Full-text search across English blog posts",
      heading: "Search",
      introPrefix:
        "Search across English titles and full post bodies. Prefer browsing by date, tag, or length? Open the ",
      introLink: "full posts index",
      introSuffix: ".",
      pagefind: {
        placeholder: "Search English posts...",
        zero_results: "No results for \"[SEARCH_TERM]\".",
        many_results: "[COUNT] results for \"[SEARCH_TERM]\"",
        one_result: "1 result for \"[SEARCH_TERM]\"",
        searching: "Searching...",
      },
      devNotice:
        "The search index is generated after a production build (<code>just build</code> / <code>npm run build</code>). Run <code>just serve</code> to test search locally.",
      emptyTitle: "English search activates with the first English post",
      emptyBody:
        "No English posts are published yet. Search is available on the Korean edition in the meantime.",
    },
    about: {
      pageTitle: "About",
      pageDescription:
        "About Daehyun Kim (vimkim) — Systems & Database Software Engineer",
    },
  },
} as const;
