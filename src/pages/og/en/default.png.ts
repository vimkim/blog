import type { APIRoute } from "astro";
import { SITE_I18N } from "../../../i18n";
import { renderOgPng } from "../../../utils/og";

export const GET: APIRoute = async () => {
  const meta = SITE_I18N.en;
  const png = await renderOgPng({
    title: meta.title,
    subtitle: meta.description,
    meta: "vimkim.dev · EN",
    tags: ["Systems", "Database", "Rust", "Linux"],
  });

  return new Response(Buffer.from(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};
