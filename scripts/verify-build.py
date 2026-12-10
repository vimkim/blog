#!/usr/bin/env python3
"""Verify Astro build output in dist/ against migration and site invariants."""

from __future__ import annotations

import hashlib
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"
BLOG_DIR = ROOT_DIR / "src" / "data" / "blog"
MIN_POST_COUNT = 44

IMG_SRC_RE = re.compile(r'src=["\'](/images/posts/[^"\']+)["\']')
SLUG_LINE_RE = re.compile(r'^slug:\s*(.+)$', re.MULTILINE)
HERO_LINE_RE = re.compile(r'^heroImage:\s*(.+)$', re.MULTILINE)
BODY_LOCAL_IMG_RE = re.compile(
    r'!\[[^\]]*\]\((/images/posts/[^)\s]+)|<img\b[^>]*\bsrc=["\'](/images/posts/[^"\']+)["\']',
    re.IGNORECASE,
)


def fail(msg: str) -> None:
    print(f"FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> int:
    if not DIST_DIR.is_dir():
        fail(f"dist directory missing: {DIST_DIR}")

    posts_dir = DIST_DIR / "posts"
    if not posts_dir.is_dir():
        fail("dist/posts directory missing")

    md_files = sorted(BLOG_DIR.glob("*.md"))
    expected_post_count = len(md_files)
    if expected_post_count < MIN_POST_COUNT:
        fail(f"Expected at least {MIN_POST_COUNT} markdown files, found {expected_post_count}")

    post_dirs = [
        p
        for p in posts_dir.iterdir()
        if p.is_dir() and not p.name.isdigit()
    ]
    if len(post_dirs) != expected_post_count:
        fail(f"Expected {expected_post_count} post dirs in dist/posts/, found {len(post_dirs)}")

    for pdir in post_dirs:
        html_file = pdir / "index.html"
        if not html_file.is_file():
            fail(f"Missing index.html in {pdir}")
        text = html_file.read_text(encoding="utf-8")
        if "velog.velcdn.com" in text:
            fail(f"Found leftover velog.velcdn.com reference in {html_file}")
        if "blob:https://velog.io" in text:
            fail(f"Found leftover blob:https://velog.io reference in {html_file}")

    checked_images: set[str] = set()
    for html_file in DIST_DIR.rglob("*.html"):
        text = html_file.read_text(encoding="utf-8")
        for rel in IMG_SRC_RE.findall(text):
            decoded = urllib.parse.unquote(rel).lstrip("/")
            if decoded in checked_images:
                continue
            checked_images.add(decoded)
            img_path = DIST_DIR / decoded
            if not img_path.is_file() or img_path.stat().st_size == 0:
                fail(f"Missing or empty image referenced by {html_file}: {rel}")

    rss_path = DIST_DIR / "rss.xml"
    if not rss_path.is_file():
        fail("dist/rss.xml missing")
    rss_root = ET.fromstring(rss_path.read_text(encoding="utf-8"))
    rss_items = rss_root.findall("./channel/item")
    if len(rss_items) != expected_post_count:
        fail(f"Expected {expected_post_count} RSS items, found {len(rss_items)}")

    sitemap_index = DIST_DIR / "sitemap-index.xml"
    sitemap_0 = DIST_DIR / "sitemap-0.xml"
    if not sitemap_index.is_file() or not sitemap_0.is_file():
        fail("dist/sitemap-index.xml or dist/sitemap-0.xml missing")
    if "https://blog.vimkim.dev/" not in sitemap_index.read_text(encoding="utf-8"):
        fail("dist/sitemap-index.xml does not reference https://blog.vimkim.dev/")
    if "https://blog.vimkim.dev/" not in sitemap_0.read_text(encoding="utf-8"):
        fail("dist/sitemap-0.xml does not reference https://blog.vimkim.dev/")

    for pf in ("pagefind/pagefind.js", "pagefind/pagefind-ui.js"):
        pf_path = DIST_DIR / pf
        if not pf_path.is_file():
            fail(f"Missing Pagefind asset: {pf_path}")

    import json

    public_dir = ROOT_DIR / "public"
    slugs: list[str] = []
    for md in sorted(BLOG_DIR.glob("*.md")):
        md_text = md.read_text(encoding="utf-8")
        m = SLUG_LINE_RE.search(md_text)
        if not m:
            fail(f"Missing slug in {md}")
        slugs.append(json.loads(m.group(1)))

        fm_match = re.match(r"^---\n(.*?)\n---\n(.*)$", md_text, re.S)
        if not fm_match:
            fail(f"Invalid frontmatter in {md}")
        fm, body = fm_match.group(1), fm_match.group(2)

        hero_m = HERO_LINE_RE.search(fm)
        if hero_m:
            hero_rel = json.loads(hero_m.group(1).strip()).lstrip("/")
            hero_path = public_dir / hero_rel
            if not hero_path.is_file():
                fail(f"Missing heroImage asset for {md.name}: /{hero_rel}")
            hero_hash = hashlib.sha256(hero_path.read_bytes()).hexdigest()
            for g1, g2 in BODY_LOCAL_IMG_RE.findall(body):
                img_rel = (g1 or g2).lstrip("/")
                img_path = public_dir / img_rel
                if img_path.is_file() and hashlib.sha256(img_path.read_bytes()).hexdigest() == hero_hash:
                    fail(f"Duplicate heroImage matches body image in {md.name}: /{img_rel}")

        non_empty = [l for l in body.splitlines() if l.strip()]
        if non_empty:
            if re.match(r"^#\s+", non_empty[0]):
                fail(f"Duplicate leading H1 in {md.name}: {non_empty[0]}")
            if (
                re.match(r"^!\[[^\]]*\]\([^)]+\)\s*$", non_empty[0].strip())
                and len(non_empty) > 1
                and re.match(r"^#\s+", non_empty[1])
            ):
                fail(f"Duplicate leading H1 after cover image in {md.name}: {non_empty[1]}")

    og_paths = [DIST_DIR / "og" / "default.png"] + [
        DIST_DIR / "og" / f"{s}.png" for s in slugs
    ]
    for og_path in og_paths:
        if not og_path.is_file():
            fail(f"Missing OG PNG: {og_path}")
        data = og_path.read_bytes()
        if not data.startswith(b"\x89PNG"):
            fail(f"Invalid PNG header in {og_path}")
        if len(data) <= 10 * 1024:
            fail(f"OG PNG unexpectedly small ({len(data)} bytes): {og_path}")

    cname_path = DIST_DIR / "CNAME"
    if not cname_path.is_file() or cname_path.read_text(encoding="utf-8").strip() != "blog.vimkim.dev":
        fail("dist/CNAME missing or does not equal blog.vimkim.dev")

    print(
        f"OK: verified {len(post_dirs)} posts, {len(checked_images)} local images, "
        f"{len(rss_items)} RSS items, {len(og_paths)} OG PNGs, Pagefind, Sitemap, CNAME."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
