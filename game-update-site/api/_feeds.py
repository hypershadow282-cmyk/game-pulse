"""Shared feed fetchers for Vercel / local server."""
from __future__ import annotations

import json
import re
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree as ET

UA = "GamePulse/1.0 (+https://game-pulse.app)"


def fetch_url(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "application/rss+xml, application/xml, application/json, text/html, */*",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read()
    if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
        return raw.decode("utf-16", errors="replace")
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw.decode("utf-8-sig", errors="replace")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode("utf-16", errors="replace")


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_pub(pub: str | None) -> str:
    if not pub:
        return _now()
    try:
        return parsedate_to_datetime(pub).astimezone(timezone.utc).isoformat()
    except Exception:
        return _now()


def parse_minecraft_rss(xml_text: str) -> list[dict]:
    items: list[dict] = []
    cleaned = xml_text.replace("\x00", "")

    def local(tag: str) -> str:
        return tag.rsplit("}", 1)[-1].lower()

    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError:
        root = None

    if root is not None:
        for el in root.iter():
            if local(el.tag) != "item":
                continue
            title = link = guid = pub = ""
            for c in list(el):
                name = local(c.tag)
                if name == "title":
                    title = (c.text or "").strip()
                elif name == "link":
                    href = c.attrib.get("href") or ""
                    link = (href or (c.text or "")).strip()
                elif name == "guid":
                    guid = (c.text or "").strip()
                elif name == "pubdate":
                    pub = (c.text or "").strip()
            if not title:
                continue
            if not link:
                for c in list(el):
                    href = c.attrib.get("href")
                    if href and "minecraft.net" in href:
                        link = href
                        break
            url = link or "https://www.minecraft.net/en-us/article"
            items.append(
                {
                    "id": guid or link or title,
                    "title": title.replace("&amp;", "&"),
                    "url": url,
                    "date": _parse_pub(pub),
                    "game": "minecraft",
                }
            )
            if len(items) >= 15:
                break
        if items:
            return items

    for block in re.findall(r"<item>([\s\S]*?)</item>", cleaned, re.I)[:15]:
        title_m = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", block, re.I)
        href_m = re.search(r'href="(https?://[^"]+)"', block, re.I)
        pub_m = re.search(r"<pubDate>(.*?)</pubDate>", block, re.I)
        if not title_m:
            continue
        title = re.sub(r"<[^>]+>", "", title_m.group(1)).strip().replace("&amp;", "&")
        link = href_m.group(1) if href_m else "https://www.minecraft.net/en-us/article"
        items.append(
            {
                "id": link or title,
                "title": title,
                "url": link,
                "date": _parse_pub(pub_m.group(1) if pub_m else None),
                "game": "minecraft",
            }
        )
    return items


def get_minecraft() -> list[dict]:
    for url in (
        "https://www.minecraft.net/en-us/feeds/community-content/rss",
        "https://minecraft.net/en-us/feeds/community-content/rss",
    ):
        try:
            items = parse_minecraft_rss(fetch_url(url))
            if items:
                return items
        except Exception:
            continue
    try:
        html = fetch_url("https://www.minecraft.net/en-us/article")
        items, seen = [], set()
        for m in re.finditer(r'href="(/en-us/article/[^"]+)"[^>]*>([^<]{8,140})<', html, re.I):
            path, title = m.group(1), m.group(2).strip()
            u = "https://www.minecraft.net" + path
            if u in seen:
                continue
            seen.add(u)
            items.append(
                {"id": u, "title": title, "url": u, "date": _now(), "game": "minecraft"}
            )
            if len(items) >= 12:
                break
        if items:
            return items
    except Exception:
        pass
    return [
        {
            "id": "mc-fallback",
            "title": "Minecraft News (open official site)",
            "url": "https://www.minecraft.net/en-us/article",
            "date": _now(),
            "game": "minecraft",
        }
    ]


def get_roblox() -> list[dict]:
    items: list[dict] = []
    try:
        data = json.loads(
            fetch_url("https://devforum.roblox.com/c/updates/announcements/45.json?order=created")
        )
        for t in (data.get("topic_list") or {}).get("topics") or []:
            tid, slug = t.get("id"), t.get("slug") or "topic"
            items.append(
                {
                    "id": f"devforum-{tid}",
                    "title": t.get("title") or "Roblox announcement",
                    "url": f"https://devforum.roblox.com/t/{slug}/{tid}",
                    "date": t.get("created_at") or _now(),
                    "game": "roblox",
                }
            )
            if len(items) >= 12:
                break
    except Exception:
        items.append(
            {
                "id": "rb-forum",
                "title": "Roblox DevForum Announcements",
                "url": "https://devforum.roblox.com/c/updates/announcements/45",
                "date": _now(),
                "game": "roblox",
            }
        )
    try:
        html = fetch_url("https://about.roblox.com/newsroom")
        seen = {i["id"] for i in items}
        for m in re.finditer(
            r'href="(https://about\.roblox\.com/newsroom/[^"]+|(/newsroom/[^"]+))"[^>]*>([^<]{8,160})<',
            html,
            re.I,
        ):
            url = m.group(1)
            if url.startswith("/"):
                url = "https://about.roblox.com" + url
            title = re.sub(r"\s+", " ", m.group(3)).strip()
            if "read more" in title.lower() or url in seen:
                continue
            seen.add(url)
            items.append(
                {"id": url, "title": title, "url": url, "date": _now(), "game": "roblox"}
            )
            if len(items) >= 18:
                break
    except Exception:
        pass
    if not items:
        items.append(
            {
                "id": "rb-newsroom",
                "title": "Roblox Newsroom",
                "url": "https://about.roblox.com/newsroom",
                "date": _now(),
                "game": "roblox",
            }
        )
    return items[:15]


def get_fortnite() -> list[dict]:
    items: list[dict] = []
    seen: set[str] = set()

    def add(title: str, url: str, date: str | None = None):
        if not title or len(title) < 6 or url in seen:
            return
        seen.add(url)
        items.append(
            {
                "id": url,
                "title": title.strip(),
                "url": url,
                "date": date or _now(),
                "game": "fortnite",
            }
        )

    for page in (
        "https://www.fortnite.com/news",
        "https://www.fortnite.com/news?lang=en-US",
        "https://www.fortnite.com/@epic",
    ):
        try:
            html = fetch_url(page)
            for m in re.finditer(
                r'href="((?:https://www\.fortnite\.com)?/news/[^"?#]+)"[^>]*>([^<]{6,180})<',
                html,
                re.I,
            ):
                path, title = m.group(1), re.sub(r"\s+", " ", m.group(2)).strip()
                url = path if path.startswith("http") else "https://www.fortnite.com" + path
                add(title, url)
            for m in re.finditer(r'href="(https://www\.fortnite\.com/news/[^"]+)"', html, re.I):
                url = m.group(1).split("?")[0]
                slug = url.rstrip("/").split("/")[-1].replace("-", " ")
                if len(slug) > 8:
                    add(slug.title(), url)
            if len(items) >= 10:
                break
        except Exception:
            continue

    add("Fortnite News — official patch notes & announcements", "https://www.fortnite.com/news")
    add("Epic Games status (outages & maintenance)", "https://status.epicgames.com/")
    return items[:12]


def get_all() -> dict:
    return {
        "minecraft": get_minecraft(),
        "roblox": get_roblox(),
        "fortnite": get_fortnite(),
        "fetchedAt": _now(),
    }
