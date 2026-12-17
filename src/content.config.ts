import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const blog = defineCollection({
  loader: glob({
    pattern: "**/*.md",
    base: "./src/data/blog",
    generateId: ({ entry, data }) => {
      const lang = data.lang === "en" || entry.startsWith("en/") ? "en" : "ko";
      const slug =
        typeof data.slug === "string" && data.slug.length > 0
          ? data.slug
          : entry.replace(/\.md$/i, "");
      return `${lang}/${slug}`;
    },
  }),
  schema: z.object({
    title: z.string(),
    description: z.string().default(""),
    slug: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    tags: z.array(z.string()).default([]),
    series: z.string().optional(),
    heroImage: z.string().optional(),
    velogUrl: z.string().optional(),
    draft: z.boolean().default(false),
    lang: z.enum(["ko", "en"]).default("ko"),
    translationOf: z.string().optional(),
    translationKey: z.string().optional(),
  }),
});

export const collections = { blog };
