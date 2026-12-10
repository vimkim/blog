import fs from "node:fs";
import path from "node:path";
import satori from "satori";
import { Resvg } from "@resvg/resvg-js";
import { SITE } from "../config";

const fontDir = path.resolve(
  process.cwd(),
  "node_modules/pretendard/dist/public/static",
);
const regularFont = fs.readFileSync(path.join(fontDir, "Pretendard-Regular.otf"));
const boldFont = fs.readFileSync(path.join(fontDir, "Pretendard-Bold.otf"));

export interface OgOptions {
  title: string;
  subtitle?: string;
  meta?: string;
  tags?: string[];
}

export async function renderOgPng({
  title,
  subtitle,
  meta,
  tags = [],
}: OgOptions): Promise<Uint8Array> {
  const displayTitle = title.length > 72 ? `${title.slice(0, 69)}...` : title;
  const titleFontSize = displayTitle.length > 42 ? 42 : 50;
  const shownTags = tags.slice(0, 4);

  const svg = await satori(
    {
      type: "div",
      props: {
        style: {
          width: "1200px",
          height: "630px",
          display: "flex",
          backgroundColor: "#f3f5f8",
          padding: "44px",
          fontFamily: "Pretendard",
        },
        children: {
          type: "div",
          props: {
            style: {
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              backgroundColor: "#ffffff",
              border: "2px solid #dce3ec",
              borderRadius: "16px",
              padding: "52px 58px",
            },
            children: [
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          alignItems: "center",
                          gap: "14px",
                        },
                        children: [
                          {
                            type: "div",
                            props: {
                              style: {
                                width: "14px",
                                height: "34px",
                                borderRadius: "4px",
                                backgroundColor: "#1e3a5f",
                              },
                            },
                          },
                          {
                            type: "span",
                            props: {
                              style: {
                                fontSize: "26px",
                                fontWeight: 700,
                                color: "#1e3a5f",
                              },
                              children: "blog.vimkim.dev",
                            },
                          },
                        ],
                      },
                    },
                    ...(meta
                      ? [
                          {
                            type: "span",
                            props: {
                              style: {
                                fontSize: "22px",
                                fontWeight: 400,
                                color: "#586679",
                              },
                              children: meta,
                            },
                          },
                        ]
                      : []),
                  ],
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    flexDirection: "column",
                    gap: "18px",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          fontSize: `${titleFontSize}px`,
                          fontWeight: 700,
                          color: "#0f172a",
                          lineHeight: 1.28,
                          letterSpacing: "-0.02em",
                        },
                        children: displayTitle,
                      },
                    },
                    ...(subtitle
                      ? [
                          {
                            type: "div",
                            props: {
                              style: {
                                fontSize: "24px",
                                fontWeight: 400,
                                color: "#586679",
                                lineHeight: 1.45,
                              },
                              children:
                                subtitle.length > 96
                                  ? `${subtitle.slice(0, 93)}...`
                                  : subtitle,
                            },
                          },
                        ]
                      : []),
                  ],
                },
              },
              {
                type: "div",
                props: {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    borderTop: "2px solid #edf2f8",
                    paddingTop: "24px",
                  },
                  children: [
                    {
                      type: "div",
                      props: {
                        style: {
                          display: "flex",
                          gap: "10px",
                          flexWrap: "wrap",
                        },
                        children: shownTags.map((tag) => ({
                          type: "span",
                          props: {
                            style: {
                              fontSize: "20px",
                              color: "#1e3a5f",
                              backgroundColor: "#edf2f8",
                              border: "1px solid rgba(30, 58, 95, 0.25)",
                              borderRadius: "8px",
                              padding: "6px 14px",
                            },
                            children: `#${tag}`,
                          },
                        })),
                      },
                    },
                    {
                      type: "span",
                      props: {
                        style: {
                          fontSize: "22px",
                          fontWeight: 700,
                          color: "#2d3a4b",
                        },
                        children: SITE.author,
                      },
                    },
                  ],
                },
              },
            ],
          },
        },
      },
    } as Parameters<typeof satori>[0],
    {
      width: 1200,
      height: 630,
      fonts: [
        {
          name: "Pretendard",
          data: regularFont,
          weight: 400,
          style: "normal",
        },
        {
          name: "Pretendard",
          data: boldFont,
          weight: 700,
          style: "normal",
        },
      ],
    },
  );

  const resvg = new Resvg(svg, {
    fitTo: {
      mode: "width",
      value: 1200,
    },
  });
  return resvg.render().asPng();
}
