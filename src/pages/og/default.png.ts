import type { APIRoute } from "astro";
import { SITE } from "../../config";
import { renderOgPng } from "../../utils/og";

export const GET: APIRoute = async () => {
  const png = await renderOgPng({
    title: SITE.title,
    subtitle: SITE.description,
    meta: "vimkim.dev",
    tags: ["Systems", "Database", "Rust", "Linux"],
  });

  return new Response(Buffer.from(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
