import type { APIRoute, GetStaticPaths } from "astro";
import { formatDateLocale } from "../../../i18n";
import { getPublishedPosts } from "../../../utils/posts";
import { renderOgPng } from "../../../utils/og";

export const getStaticPaths: GetStaticPaths = async () => {
  const posts = await getPublishedPosts("en");
  return posts.map((post) => ({
    params: { slug: post.data.slug },
    props: { post },
  }));
};

export const GET: APIRoute = async ({ props }) => {
  const { post } = props;
  const png = await renderOgPng({
    title: post.data.title,
    subtitle: post.data.description,
    meta: formatDateLocale(post.data.pubDate, "en"),
    tags: post.data.tags,
  });

  return new Response(Buffer.from(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
