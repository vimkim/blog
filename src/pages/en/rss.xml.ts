import rss from "@astrojs/rss";
import type { APIContext } from "astro";
import { SITE } from "../../config";
import { postPath, SITE_I18N } from "../../i18n";
import { getPublishedPosts } from "../../utils/posts";

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts("en");
  const meta = SITE_I18N.en;
  return rss({
    title: `${meta.title} (English)`,
    description: meta.description,
    site: context.site ?? SITE.siteUrl,
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: postPath("en", post.data.slug),
      categories: post.data.tags,
    })),
    customData: `<language>${meta.rssLang}</language>`,
  });
}
