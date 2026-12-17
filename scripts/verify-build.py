#!/usr/bin/env python3
"""Verify Astro build output in dist/ against migration and bilingual site invariants."""

from __future__ import annotations

import hashlib
import json
import re
import sys
import urllib.parse
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = ROOT_DIR / "dist"
BLOG_DIR = ROOT_DIR / "src" / "data" / "blog"
EN_BLOG_DIR = BLOG_DIR / "en"
PUBLIC_DIR = ROOT_DIR / "public"
MIN_KO_POST_COUNT = 44

IMG_SRC_RE = re.compile(r'src=["\'](/images/posts/[^"\']+)["\']')
SLUG_LINE_RE = re.compile(r'^slug:\s*(.+)$', re.MULTILINE)
LANG_LINE_RE = re.compile(r'^lang:\s*(.+)$', re.MULTILINE)
DRAFT_LINE_RE = re.compile(r'^draft:\s*true\s*$', re.MULTILINE)
TRANSLATION_OF_RE = re.compile(r'^translationOf:\s*(.+)$', re.MULTILINE)
HERO_LINE_RE = re.compile(r'^heroImage:\s*(.+)$', re.MULTILINE)
BODY_LOCAL_IMG_RE = re.compile(
    r'!\[[^\]]*\]\((/images/posts/[^)\s]+)|<img\b[^>]*\bsrc=["\'](/images/posts/[^"\']+)["\']',
    re.IGNORECASE,
)


def fail(msg: str) -> None:
    print(f"FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def parse_yaml_scalar(raw: str) -> str:
    val = raw.strip()
    if (val.startswith('"') and val.endswith('"')) or (
        val.startswith("'") and val.endswith("'")
    ):
        if val.startswith('"'):
            return json.loads(val)
        return val[1:-1]
    return val


def verify_png(path: Path) -> None:
    if not path.is_file():
        fail(f"Missing OG PNG: {path}")
    data = path.read_bytes()
    if not data.startswith(b"\x89PNG"):
        fail(f"Invalid PNG header in {path}")
    if len(data) <= 10 * 1024:
        fail(f"OG PNG unexpectedly small ({len(data)} bytes): {path}")


def verify_post_html(html_file: Path, expected_lang: str) -> None:
    if not html_file.is_file():
        fail(f"Missing index.html: {html_file}")
    text = html_file.read_text(encoding="utf-8")
    if f'<html lang="{expected_lang}">' not in text:
        fail(f"Expected <html lang=\"{expected_lang}\"> in {html_file}")
    if "velog.velcdn.com" in text:
        fail(f"Found leftover velog.velcdn.com reference in {html_file}")
    if "blob:https://velog.io" in text:
        fail(f"Found leftover blob:https://velog.io reference in {html_file}")


def inspect_markdown_posts(
    md_files: list[Path], expected_lang: str
) -> tuple[list[str], list[tuple[Path, str]]]:
    slugs: list[str] = []
    seen_slugs: set[str] = set()
    translation_refs: list[tuple[Path, str]] = []

    for md in md_files:
        md_text = md.read_text(encoding="utf-8")
        fm_match = re.match(r"^---\n(.*?)\n---\n(.*)$", md_text, re.S)
        if not fm_match:
            fail(f"Invalid frontmatter in {md}")
        fm, body = fm_match.group(1), fm_match.group(2)

        if DRAFT_LINE_RE.search(fm):
            continue

        m = SLUG_LINE_RE.search(fm)
        if not m:
            fail(f"Missing slug in {md}")
        slug = parse_yaml_scalar(m.group(1))
        if slug in seen_slugs:
            fail(f"Duplicate {expected_lang} slug '{slug}' in {md}")
        seen_slugs.add(slug)
        slugs.append(slug)

        if expected_lang == "en":
            lang_m = LANG_LINE_RE.search(fm)
            if not lang_m or parse_yaml_scalar(lang_m.group(1)) != "en":
                fail(f"English post {md} must declare lang: \"en\" in frontmatter")
            tr_m = TRANSLATION_OF_RE.search(fm)
            if tr_m:
                translation_refs.append((md, parse_yaml_scalar(tr_m.group(1))))

        hero_m = HERO_LINE_RE.search(fm)
        if hero_m:
            hero_rel = parse_yaml_scalar(hero_m.group(1)).lstrip("/")
            hero_path = PUBLIC_DIR / hero_rel
            if not hero_path.is_file():
                fail(f"Missing heroImage asset for {md.name}: /{hero_rel}")
            hero_hash = hashlib.sha256(hero_path.read_bytes()).hexdigest()
            for g1, g2 in BODY_LOCAL_IMG_RE.findall(body):
                img_rel = (g1 or g2).lstrip("/")
                img_path = PUBLIC_DIR / img_rel
                if (
                    img_path.is_file()
                    and hashlib.sha256(img_path.read_bytes()).hexdigest() == hero_hash
                ):
                    fail(
                        f"Duplicate heroImage matches body image in {md.name}: /{img_rel}"
                    )

        non_empty = [line for line in body.splitlines() if line.strip()]
        if non_empty:
            if re.match(r"^#\s+", non_empty[0]):
                fail(f"Duplicate leading H1 in {md.name}: {non_empty[0]}")
            if (
                re.match(r"^!\[[^\]]*\]\([^)]+\)\s*$", non_empty[0].strip())
                and len(non_empty) > 1
                and re.match(r"^#\s+", non_empty[1])
            ):
                fail(f"Duplicate leading H1 after cover image in {md.name}: {non_empty[1]}")

    return slugs, translation_refs


def main() -> int:
    if not DIST_DIR.is_dir():
        fail(f"dist directory missing: {DIST_DIR}")

    ko_md_files = sorted(BLOG_DIR.glob("*.md"))
    if len(ko_md_files) < MIN_KO_POST_COUNT:
        fail(f"Expected at least {MIN_KO_POST_COUNT} Korean markdown files, found {len(ko_md_files)}")

    ko_slugs, _ = inspect_markdown_posts(ko_md_files, "ko")
    ko_slug_set = set(ko_slugs)

    en_md_files = sorted(EN_BLOG_DIR.glob("*.md")) if EN_BLOG_DIR.is_dir() else []
    en_slugs, en_translation_refs = inspect_markdown_posts(en_md_files, "en")

    for md, ref_slug in en_translation_refs:
        if ref_slug not in ko_slug_set:
            fail(f"English post {md.name} has translationOf='{ref_slug}' matching no Korean slug")

    # Verify Korean posts output
    ko_posts_dir = DIST_DIR / "posts"
    if not ko_posts_dir.is_dir():
        fail("dist/posts directory missing")
    ko_post_dirs = [p for p in ko_posts_dir.iterdir() if p.is_dir() and not p.name.isdigit()]
    if len(ko_post_dirs) != len(ko_slugs):
        fail(f"Expected {len(ko_slugs)} Korean post dirs in dist/posts/, found {len(ko_post_dirs)}")
    for pdir in ko_post_dirs:
        verify_post_html(pdir / "index.html", "ko")

    # Verify English static pages and posts output
    en_static_pages = (
        DIST_DIR / "en" / "index.html",
        DIST_DIR / "en" / "posts" / "index.html",
        DIST_DIR / "en" / "tags" / "index.html",
        DIST_DIR / "en" / "series" / "index.html",
        DIST_DIR / "en" / "search" / "index.html",
        DIST_DIR / "en" / "about" / "index.html",
    )
    for page in en_static_pages:
        if not page.is_file():
            fail(f"Missing English static page: {page}")
        if '<html lang="en">' not in page.read_text(encoding="utf-8"):
            fail(f'Expected <html lang="en"> in {page}')

    en_posts_dir = DIST_DIR / "en" / "posts"
    en_post_dirs = [p for p in en_posts_dir.iterdir() if p.is_dir() and not p.name.isdigit()]
    if len(en_post_dirs) != len(en_slugs):
        fail(f"Expected {len(en_slugs)} English post dirs in dist/en/posts/, found {len(en_post_dirs)}")
    for slug in en_slugs:
        verify_post_html(en_posts_dir / slug / "index.html", "en")

    # Verify local images referenced by built HTML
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

    # Verify Korean RSS
    ko_rss_path = DIST_DIR / "rss.xml"
    if not ko_rss_path.is_file():
        fail("dist/rss.xml missing")
    ko_rss_root = ET.fromstring(ko_rss_path.read_text(encoding="utf-8"))
    ko_rss_items = ko_rss_root.findall("./channel/item")
    if len(ko_rss_items) != len(ko_slugs):
        fail(f"Expected {len(ko_slugs)} Korean RSS items, found {len(ko_rss_items)}")

    # Verify English RSS
    en_rss_path = DIST_DIR / "en" / "rss.xml"
    if not en_rss_path.is_file():
        fail("dist/en/rss.xml missing")
    en_rss_root = ET.fromstring(en_rss_path.read_text(encoding="utf-8"))
    en_rss_lang = en_rss_root.findtext("./channel/language")
    if en_rss_lang != "en":
        fail(f"Expected <language>en</language> in dist/en/rss.xml, found {en_rss_lang!r}")
    en_rss_items = en_rss_root.findall("./channel/item")
    if len(en_rss_items) != len(en_slugs):
        fail(f"Expected {len(en_slugs)} English RSS items, found {len(en_rss_items)}")

    # Verify Sitemap
    sitemap_index = DIST_DIR / "sitemap-index.xml"
    sitemap_0 = DIST_DIR / "sitemap-0.xml"
    if not sitemap_index.is_file() or not sitemap_0.is_file():
        fail("dist/sitemap-index.xml or dist/sitemap-0.xml missing")
    if "https://blog.vimkim.dev/" not in sitemap_index.read_text(encoding="utf-8"):
        fail("dist/sitemap-index.xml does not reference https://blog.vimkim.dev/")
    sitemap_0_text = sitemap_0.read_text(encoding="utf-8")
    if "https://blog.vimkim.dev/" not in sitemap_0_text:
        fail("dist/sitemap-0.xml does not reference https://blog.vimkim.dev/")
    if "https://blog.vimkim.dev/en/" not in sitemap_0_text:
        fail("dist/sitemap-0.xml does not reference https://blog.vimkim.dev/en/")

    # Verify Pagefind
    for pf in ("pagefind/pagefind.js", "pagefind/pagefind-ui.js"):
        pf_path = DIST_DIR / pf
        if not pf_path.is_file():
            fail(f"Missing Pagefind asset: {pf_path}")

    # Verify OG images
    og_paths = (
        [DIST_DIR / "og" / "default.png", DIST_DIR / "og" / "en" / "default.png"]
        + [DIST_DIR / "og" / f"{s}.png" for s in ko_slugs]
        + [DIST_DIR / "og" / "en" / f"{s}.png" for s in en_slugs]
    )
    for og_path in og_paths:
        verify_png(og_path)

    # Verify CNAME
    cname_path = DIST_DIR / "CNAME"
    if not cname_path.is_file() or cname_path.read_text(encoding="utf-8").strip() != "blog.vimkim.dev":
        fail("dist/CNAME missing or does not equal blog.vimkim.dev")

    print(
        f"OK: verified {len(ko_post_dirs)} KO posts, {len(en_post_dirs)} EN posts, "
        f"{len(checked_images)} local images, {len(ko_rss_items)} KO RSS items, "
        f"{len(en_rss_items)} EN RSS items, {len(og_paths)} OG PNGs, Pagefind, Sitemap, CNAME."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
