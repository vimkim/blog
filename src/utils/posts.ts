import { getCollection, type CollectionEntry } from "astro:content";
import { otherLocale, type Locale } from "../i18n";

export type BlogPost = CollectionEntry<"blog">;

export function getPostLang(post: BlogPost): Locale {
  return post.data.lang === "en" || post.id.startsWith("en/") ? "en" : "ko";
}

export async function getAllPublishedPosts(): Promise<BlogPost[]> {
  const posts = await getCollection("blog", ({ data }) => !data.draft);
  return posts.sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
  );
}

export async function getPublishedPosts(locale: Locale = "ko"): Promise<BlogPost[]> {
  const posts = await getAllPublishedPosts();
  return posts.filter((post) => getPostLang(post) === locale);
}

export function getPostTranslationKey(post: BlogPost): string {
  return post.data.translationKey ?? post.data.translationOf ?? post.data.slug;
}

export function findTranslatedPost(
  post: BlogPost,
  allPosts: BlogPost[],
): BlogPost | null {
  const targetLang = otherLocale(getPostLang(post));
  const selfKey = getPostTranslationKey(post);

  for (const candidate of allPosts) {
    if (getPostLang(candidate) !== targetLang) continue;
    if (
      getPostTranslationKey(candidate) === selfKey ||
      candidate.data.translationOf === post.data.slug ||
      post.data.translationOf === candidate.data.slug
    ) {
      return candidate;
    }
  }
  return null;
}

export function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}.${month}.${day}`;
}

export function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function countTextUnits(body: string | undefined): {
  hangulChars: number;
  nonHangulWords: number;
} {
  if (!body) return { hangulChars: 0, nonHangulWords: 0 };
  const plain = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/<[^>]+>/g, " ");

  const hangulChars = (plain.match(/[\uAC00-\uD7A3]/g) ?? []).length;
  const nonHangulWords = plain
    .replace(/[\uAC00-\uD7A3]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  return { hangulChars, nonHangulWords };
}

export function getPostContentLength(body: string | undefined): number {
  const { hangulChars, nonHangulWords } = countTextUnits(body);
  return hangulChars + nonHangulWords * 4;
}

export function getReadingTimeMinutes(body: string | undefined): number {
  const { hangulChars, nonHangulWords } = countTextUnits(body);
  if (hangulChars === 0 && nonHangulWords === 0) return 1;
  const minutes = hangulChars / 500 + nonHangulWords / 200;
  return Math.max(1, Math.ceil(minutes));
}

export interface YearCount {
  year: number;
  count: number;
}

export function getYearCounts(posts: BlogPost[]): YearCount[] {
  const map = new Map<number, number>();
  for (const post of posts) {
    const year = post.data.pubDate.getFullYear();
    map.set(year, (map.get(year) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([year, count]) => ({ year, count }))
    .sort((a, b) => b.year - a.year);
}

export interface TagCount {
  tag: string;
  slug: string;
  count: number;
}

export function slugifyKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[/?#%]+/g, "-");
}

export function getTagCounts(
  posts: BlogPost[],
  locale: Locale = "ko",
): TagCount[] {
  const map = new Map<string, { tag: string; count: number }>();
  for (const post of posts) {
    for (const tag of post.data.tags) {
      const slug = slugifyKey(tag);
      const existing = map.get(slug);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(slug, { tag, count: 1 });
      }
    }
  }
  return Array.from(map.entries())
    .map(([slug, { tag, count }]) => ({ tag, slug, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, locale));
}

export interface SeriesGroup {
  name: string;
  slug: string;
  posts: BlogPost[];
  latestDate: Date;
}

export function getSeriesGroups(posts: BlogPost[]): SeriesGroup[] {
  const map = new Map<string, BlogPost[]>();
  for (const post of posts) {
    if (!post.data.series) continue;
    const list = map.get(post.data.series) ?? [];
    list.push(post);
    map.set(post.data.series, list);
  }
  return Array.from(map.entries())
    .map(([name, groupPosts]) => {
      const chronological = [...groupPosts].sort(
        (a, b) => a.data.pubDate.valueOf() - b.data.pubDate.valueOf(),
      );
      return {
        name,
        slug: slugifyKey(name),
        posts: chronological,
        latestDate: chronological[chronological.length - 1].data.pubDate,
      };
    })
    .sort((a, b) => b.latestDate.valueOf() - a.latestDate.valueOf());
}

export function getPostThumbnail(post: BlogPost): string | undefined {
  if (post.data.heroImage) return post.data.heroImage;
  if (!post.body) return undefined;

  const stripped = post.body
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/```[\s\S]*?```/g, " ");

  const candidates: Array<{ index: number; url: string }> = [];

  for (const match of stripped.matchAll(/!\[[^\]]*\]\(([^)\s]+)(?:\s+(?:"[^"]*"|'[^']*'))?\)/g)) {
    const url = match[1]?.trim();
    if (url && !url.startsWith("blob:") && !url.startsWith("data:")) {
      candidates.push({ index: match.index ?? 0, url });
    }
  }

  for (const match of stripped.matchAll(/<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)) {
    const url = match[1]?.trim();
    if (url && !url.startsWith("blob:") && !url.startsWith("data:")) {
      candidates.push({ index: match.index ?? 0, url });
    }
  }

  if (candidates.length === 0) return undefined;
  candidates.sort((a, b) => a.index - b.index);
  return candidates[0].url;
}
