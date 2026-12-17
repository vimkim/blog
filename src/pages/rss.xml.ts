import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { SITE } from "../config";
import { postPath, SITE_I18N } from "../i18n";
import { getPublishedPosts } from "../utils/posts";

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts("ko");
  const meta = SITE_I18N.ko;
  return rss({
    title: meta.title,
    description: meta.description,
    site: context.site ?? SITE.siteUrl,
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: postPath("ko", post.data.slug),
      categories: post.data.tags,
    })),
    customData: `<language>${meta.rssLang}</language>`,
  });
}
