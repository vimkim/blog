#!/usr/bin/env python3
"""Migrate public posts and images from Velog (@dkvlg) into Astro Content Layer."""

from __future__ import annotations

import hashlib
import json
import mimetypes
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from pathlib import Path

USERNAME = "dkvlg"
GRAPHQL_ENDPOINT = "https://v2.velog.io/graphql"
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

ROOT_DIR = Path(__file__).resolve().parent.parent
BLOG_DIR = ROOT_DIR / "src" / "data" / "blog"
IMAGES_ROOT = ROOT_DIR / "public" / "images" / "posts"

QUERY_LIST = """
query Posts($cursor: ID, $username: String) {
  posts(cursor: $cursor, username: $username, limit: 50) {
    id
    url_slug
    released_at
  }
}
"""

QUERY_POST = """
query ReadPost($username: String, $url_slug: String) {
  post(username: $username, url_slug: $url_slug) {
    id
    url_slug
    title
    body
    released_at
    updated_at
    tags
    thumbnail
    short_description
    series {
      name
      url_slug
    }
  }
}
"""

IMG_MD_RE = re.compile(r'!\[([^\]]*)\]\(([^)\s]+)(\s+(?:"[^"]*"|\'[^\']*\'))?\)')
IMG_HTML_RE = re.compile(r'<img\b[^>]*\bsrc=["\']([^"\']+)["\'][^>]*>', re.IGNORECASE)

CONTENT_TYPE_EXT = {
    "image/png": "png",
    "image/jpeg": "jpg",
    "image/jpg": "jpg",
    "image/gif": "gif",
    "image/webp": "webp",
    "image/svg+xml": "svg",
    "image/avif": "avif",
}


def gql(query: str, variables: dict) -> dict:
    payload = json.dumps({"query": query, "variables": variables}).encode("utf-8")
    for attempt in range(1, 4):
        req = urllib.request.Request(
            GRAPHQL_ENDPOINT,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "User-Agent": USER_AGENT,
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if "errors" in data:
                    raise RuntimeError(f"GraphQL errors: {data['errors']}")
                return data["data"]
        except Exception as exc:
            if attempt == 3:
                raise RuntimeError(f"GraphQL request failed after 3 attempts: {exc}") from exc
            time.sleep(1.5 * attempt)
    raise AssertionError("Unreachable")


def fetch_all_posts() -> list[dict]:
    summaries: list[dict] = []
    cursor = None
    while True:
        batch = gql(QUERY_LIST, {"username": USERNAME, "cursor": cursor})["posts"]
        if not batch:
            break
        summaries.extend(batch)
        cursor = batch[-1]["id"]
        if len(batch) < 50:
            break

    full_posts: list[dict] = []
    for item in summaries:
        post = gql(QUERY_POST, {"username": USERNAME, "url_slug": item["url_slug"]})["post"]
        if post is None:
            raise RuntimeError(f"Post returned null for slug: {item['url_slug']}")
        full_posts.append(post)
    return full_posts


def normalize_title(raw: str) -> str:
    collapsed = re.sub(r"\s+", " ", raw.strip())
    if collapsed.startswith("# "):
        collapsed = collapsed[2:].strip()
    elif collapsed.startswith("#") and len(collapsed) > 1 and collapsed[1] == " ":
        collapsed = collapsed[2:].strip()
    return collapsed


def strip_markdown_for_description(body: str) -> str:
    text = re.sub(r"```[\s\S]*?```", " ", body)
    text = re.sub(r"!\[[^\]]*\]\([^)]+\)", " ", text)
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = re.sub(r"[#>*`~_\-\[\]]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= 160:
        return text
    return text[:157].rstrip() + "..."


def normalize_description(short_desc: str | None, body: str) -> str:
    if short_desc:
        cleaned = re.sub(r"\s+", " ", short_desc).strip()
        if cleaned:
            return cleaned
    return strip_markdown_for_description(body)


def infer_ext(url: str, content_type: str | None) -> str:
    if content_type:
        mime = content_type.split(";")[0].strip().lower()
        if mime in CONTENT_TYPE_EXT:
            return CONTENT_TYPE_EXT[mime]
    parsed = urllib.parse.urlparse(url)
    suffix = Path(urllib.parse.unquote(parsed.path)).suffix.lower().lstrip(".")
    if suffix in {"png", "jpg", "jpeg", "gif", "webp", "svg", "avif"}:
        return "jpg" if suffix == "jpeg" else suffix
    if content_type:
        guessed = mimetypes.guess_extension(content_type.split(";")[0].strip())
        if guessed:
            return guessed.lstrip(".")
    return "png"


def download_image(url: str, dest_dir: Path, stem: str) -> tuple[str, int]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    last_err: Exception | None = None
    for attempt in range(1, 4):
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Referer": "https://velog.io/",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                content_type = resp.headers.get("Content-Type")
                data = resp.read()
                if not data:
                    raise RuntimeError(f"Empty response body for {url}")
                ext = infer_ext(url, content_type)
                filename = f"{stem}.{ext}"
                out_path = dest_dir / filename
                out_path.write_bytes(data)
                return filename, len(data)
        except Exception as exc:
            last_err = exc
            if attempt < 3:
                time.sleep(1.5 * attempt)
    raise RuntimeError(f"Failed to download image {url}: {last_err}")


def strip_leading_h1(body: str) -> str:
    lines = body.splitlines()
    non_empty = [(i, l) for i, l in enumerate(lines) if l.strip()]
    if not non_empty:
        return body

    remove_idx: int | None = None
    first_i, first_l = non_empty[0]
    if re.match(r"^#\s+", first_l):
        remove_idx = first_i
    elif re.match(r"^!\[[^\]]*\]\([^)]+\)\s*$", first_l.strip()) and len(non_empty) > 1:
        second_i, second_l = non_empty[1]
        if re.match(r"^#\s+", second_l):
            remove_idx = second_i

    if remove_idx is None:
        return body
    del lines[remove_idx]
    return "\n".join(lines).lstrip("\n")


def parse_iso_dt(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def main() -> int:
    BLOG_DIR.mkdir(parents=True, exist_ok=True)
    IMAGES_ROOT.mkdir(parents=True, exist_ok=True)

    # Clear previously generated Velog posts so re-runs stay clean while keeping non-Velog posts
    for existing in BLOG_DIR.glob("*.md"):
        if "velogUrl:" in existing.read_text(encoding="utf-8"):
            existing.unlink()

    posts = fetch_all_posts()
    print(f"Fetched {len(posts)} posts from Velog (@{USERNAME}).")

    total_images = 0
    warnings: list[str] = []

    for post in posts:
        post_id = post["id"]
        url_slug = post["url_slug"]
        released_at = post["released_at"]
        updated_at = post.get("updated_at")
        date_prefix = released_at[:10]
        base_key = f"{date_prefix}-{post_id[:8]}"

        img_dir = IMAGES_ROOT / base_key
        img_web_prefix = f"/images/posts/{base_key}"
        url_cache: dict[str, str] = {}

        title = normalize_title(post["title"])
        body = post.get("body") or ""
        description = normalize_description(post.get("short_description"), body)

        tags_raw = post.get("tags") or []
        seen_tags: set[str] = set()
        tags: list[str] = []
        for tag in tags_raw:
            t = str(tag).strip()
            if t and t not in seen_tags:
                seen_tags.add(t)
                tags.append(t)

        series_name = post["series"]["name"].strip() if post.get("series") else None

        hero_image: str | None = None
        hero_file: Path | None = None
        hero_hash: str | None = None
        thumb = post.get("thumbnail")
        if thumb:
            if thumb.startswith("blob:"):
                warnings.append(f"[{url_slug}] Skipped broken blob thumbnail: {thumb}")
            else:
                fname, _ = download_image(thumb, img_dir, "cover")
                hero_file = img_dir / fname
                hero_hash = hashlib.sha256(hero_file.read_bytes()).hexdigest()
                hero_image = f"{img_web_prefix}/{fname}"
                total_images += 1

        img_counter = 0
        body_image_hashes: set[str] = set()

        def localize_url(url: str) -> str | None:
            nonlocal img_counter, total_images
            if url.startswith("blob:"):
                warnings.append(f"[{url_slug}] Omitted broken blob image: {url}")
                return None
            if url.startswith("data:"):
                return url
            if url in url_cache:
                return url_cache[url]
            img_counter += 1
            fname, _ = download_image(url, img_dir, f"img-{img_counter:02d}")
            local_file = img_dir / fname
            body_image_hashes.add(hashlib.sha256(local_file.read_bytes()).hexdigest())
            local_url = f"{img_web_prefix}/{fname}"
            url_cache[url] = local_url
            total_images += 1
            return local_url

        def replace_md_img(match: re.Match[str]) -> str:
            alt = match.group(1)
            url = match.group(2)
            title_part = match.group(3) or ""
            local_url = localize_url(url)
            if local_url is None:
                return "<!-- Broken Velog blob image omitted -->"
            return f"![{alt}]({local_url}{title_part})"

        def replace_html_img(match: re.Match[str]) -> str:
            tag = match.group(0)
            url = match.group(1)
            local_url = localize_url(url)
            if local_url is None:
                return "<!-- Broken Velog blob image omitted -->"
            return tag.replace(url, local_url, 1)

        body = IMG_MD_RE.sub(replace_md_img, body)
        body = IMG_HTML_RE.sub(replace_html_img, body)
        body = strip_leading_h1(body)

        if hero_file and hero_hash and hero_hash in body_image_hashes:
            hero_file.unlink(missing_ok=True)
            hero_image = None
            total_images -= 1

        include_updated = False
        if updated_at:
            delta_seconds = abs((parse_iso_dt(updated_at) - parse_iso_dt(released_at)).total_seconds())
            if delta_seconds > 86400:
                include_updated = True

        fm_lines = [
            "---",
            f"title: {json.dumps(title, ensure_ascii=False)}",
            f"description: {json.dumps(description, ensure_ascii=False)}",
            f"slug: {json.dumps(url_slug, ensure_ascii=False)}",
            f"pubDate: {json.dumps(released_at, ensure_ascii=False)}",
        ]
        if include_updated:
            fm_lines.append(f"updatedDate: {json.dumps(updated_at, ensure_ascii=False)}")
        fm_lines.append(f"tags: {json.dumps(tags, ensure_ascii=False)}")
        if series_name:
            fm_lines.append(f"series: {json.dumps(series_name, ensure_ascii=False)}")
        if hero_image:
            fm_lines.append(f"heroImage: {json.dumps(hero_image, ensure_ascii=False)}")
        fm_lines.append(
            f"velogUrl: {json.dumps(f'https://velog.io/@{USERNAME}/{url_slug}', ensure_ascii=False)}"
        )
        fm_lines.append("draft: false")
        fm_lines.append("---")

        md_content = "\n".join(fm_lines) + "\n\n" + body.lstrip("\n").rstrip() + "\n"
        out_file = BLOG_DIR / f"{base_key}.md"
        out_file.write_text(md_content, encoding="utf-8")

    print(f"Migrated {len(posts)} posts and downloaded {total_images} images.")
    if warnings:
        print(f"Warnings ({len(warnings)}):")
        for w in warnings:
            print(f"  - {w}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
