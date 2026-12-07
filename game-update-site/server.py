#!/usr/bin/env python3
"""
Game Pulse local server
- Serves the website
- Proxies official feeds (avoids browser CORS)
"""

from __future__ import annotations

import json
import re
import urllib.request
import urllib.error
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parent
PORT = 8765
UA = "GamePulse/1.0 (+local; update-notifier)"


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
        # Minecraft RSS is often UTF-16
        if raw.startswith(b"\xff\xfe") or raw.startswith(b"\xfe\xff"):
            return raw.decode("utf-16", errors="replace")
        if raw.startswith(b"\xef\xbb\xbf"):
            return raw.decode("utf-8-sig", errors="replace")
        # Try utf-8 first, then utf-16
        try:
            return raw.decode("utf-8")
        except UnicodeDecodeError:
            return raw.decode("utf-16", errors="replace")


def parse_minecraft_rss(xml_text: str) -> list[dict]:
    items: list[dict] = []
    # Strip BOM / nulls from utf-16 mis-decodes
    cleaned = xml_text.replace("\x00", "")
    try:
        root = ET.fromstring(cleaned)
    except ET.ParseError:
        # last resort: regex on cleaned text
        root = None

    def local(tag: str) -> str:
        return tag.rsplit("}", 1)[-1].lower()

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
                    # atom-style: href attribute, or text content
                    href = c.attrib.get("href") or c.attrib.get("{http://www.w3.org/2005/Atom}href")
                    link = (href or (c.text or "")).strip()
                elif name == "guid":
                    guid = (c.text or "").strip()
                elif name == "pubdate":
                    pub = (c.text or "").strip()
            if not title:
                continue
            if not link:
                # search any child with href
                for c in list(el):
                    href = c.attrib.get("href")
                    if href and "minecraft.net" in href:
                        link = href
                        break
            url = link or "https://www.minecraft.net/en-us/article"
            item_id = guid or link or title
            date = datetime.now(timezone.utc).isoformat()
            if pub:
                try:
                    from email.utils import parsedate_to_datetime
                    date = parsedate_to_datetime(pub).astimezone(timezone.utc).isoformat()
                except Exception:
                    pass
            items.append(
                {
                    "id": item_id,
                    "title": title.replace("&amp;", "&"),
                    "url": url,
                    "date": date,
                    "game": "minecraft",
                }
            )
            if len(items) >= 15:
                break

    if items:
        return items

    # Regex fallback (works on utf-16 decoded text with possible spaces)
    compact = cleaned
    for block in re.findall(r"<item>([\s\S]*?)</item>", compact, re.I)[:15]:
        title_m = re.search(r"<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?</title>", block, re.I)
        href_m = re.search(r'href="(https?://[^"]+)"', block, re.I)
        link_m = re.search(r"<link>(https?://[^<]+)</link>", block, re.I)
        pub_m = re.search(r"<pubDate>(.*?)</pubDate>", block, re.I)
        if not title_m:
            continue
        title = re.sub(r"<[^>]+>", "", title_m.group(1)).strip()
        link = (href_m.group(1) if href_m else None) or (link_m.group(1).strip() if link_m else "")
        date = datetime.now(timezone.utc).isoformat()
        if pub_m:
            try:
                from email.utils import parsedate_to_datetime
                date = parsedate_to_datetime(pub_m.group(1)).astimezone(timezone.utc).isoformat()
            except Exception:
                pass
        items.append(
            {
                "id": link or title,
                "title": title.replace("&amp;", "&"),
                "url": link or "https://www.minecraft.net/en-us/article",
                "date": date,
                "game": "minecraft",
            }
        )
    return items


def get_minecraft() -> list[dict]:
    urls = [
        "https://www.minecraft.net/en-us/feeds/community-content/rss",
        "https://minecraft.net/en-us/feeds/community-content/rss",
    ]
    last_err = None
    for url in urls:
        try:
            xml = fetch_url(url)
            items = parse_minecraft_rss(xml)
            if items:
                return items
        except Exception as e:
            last_err = e
    # page scrape fallback
    try:
        html = fetch_url("https://www.minecraft.net/en-us/article")
        items = []
        seen = set()
        for m in re.finditer(
            r'href="(/en-us/article/[^"]+)"[^>]*>([^<]{8,140})<',
            html,
            re.I,
        ):
            path, title = m.group(1), m.group(2).strip()
            url = "https://www.minecraft.net" + path
            if url in seen:
                continue
            seen.add(url)
            items.append(
                {
                    "id": url,
                    "title": title,
                    "url": url,
                    "date": datetime.now(timezone.utc).isoformat(),
                    "game": "minecraft",
                }
            )
            if len(items) >= 12:
                break
        if items:
            return items
    except Exception as e:
        last_err = e
    return [
        {
            "id": "mc-error",
            "title": f"Could not load Minecraft feed ({last_err})",
            "url": "https://www.minecraft.net/en-us/article",
            "date": datetime.now(timezone.utc).isoformat(),
            "game": "minecraft",
        }
    ]


def get_roblox() -> list[dict]:
    items: list[dict] = []
    # DevForum announcements JSON
    try:
        raw = fetch_url("https://devforum.roblox.com/c/updates/announcements/45.json?order=created")
        data = json.loads(raw)
        for t in (data.get("topic_list") or {}).get("topics") or []:
            tid = t.get("id")
            slug = t.get("slug") or "topic"
            items.append(
                {
                    "id": f"devforum-{tid}",
                    "title": t.get("title") or "Roblox announcement",
                    "url": f"https://devforum.roblox.com/t/{slug}/{tid}",
                    "date": t.get("created_at") or datetime.now(timezone.utc).isoformat(),
                    "game": "roblox",
                }
            )
            if len(items) >= 12:
                break
    except Exception as e:
        items.append(
            {
                "id": "rb-forum-err",
                "title": f"DevForum fetch issue — open announcements page",
                "url": "https://devforum.roblox.com/c/updates/announcements/45",
                "date": datetime.now(timezone.utc).isoformat(),
                "game": "roblox",
            }
        )

    # Newsroom scrape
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
                {
                    "id": url,
                    "title": title,
                    "url": url,
                    "date": datetime.now(timezone.utc).isoformat(),
                    "game": "roblox",
                }
            )
            if len(items) >= 18:
                break
    except Exception:
        pass

    if not items:
        items.append(
            {
                "id": "rb-fallback",
                "title": "Roblox Newsroom",
                "url": "https://about.roblox.com/newsroom",
                "date": datetime.now(timezone.utc).isoformat(),
                "game": "roblox",
            }
        )
    return items[:15]


def get_fortnite() -> list[dict]:
    items: list[dict] = []
    seen: set[str] = set()

    def add(title: str, url: str, date: str | None = None):
        if url in seen or not title or len(title) < 6:
            return
        seen.add(url)
        items.append(
            {
                "id": url,
                "title": title.strip(),
                "url": url,
                "date": date or datetime.now(timezone.utc).isoformat(),
                "game": "fortnite",
            }
        )

    pages = [
        "https://www.fortnite.com/news",
        "https://www.fortnite.com/news?lang=en-US",
        "https://www.fortnite.com/@epic",
    ]
    for page in pages:
        try:
            html = fetch_url(page)
            # common link patterns
            for m in re.finditer(
                r'href="((?:https://www\.fortnite\.com)?/news/[^"?#]+)"[^>]*>([^<]{6,180})<',
                html,
                re.I,
            ):
                path, title = m.group(1), re.sub(r"\s+", " ", m.group(2)).strip()
                url = path if path.startswith("http") else "https://www.fortnite.com" + path
                add(title, url)
            for m in re.finditer(
                r'href="(https://www\.fortnite\.com/news/[^"]+)"',
                html,
                re.I,
            ):
                url = m.group(1).split("?")[0]
                # try nearby title later; at least list unique news URLs
                slug = url.rstrip("/").split("/")[-1].replace("-", " ")
                if len(slug) > 8:
                    add(slug.title(), url)
            if len(items) >= 10:
                break
        except Exception:
            continue

    # Always include official hubs
    add("Fortnite News — official patch notes & announcements", "https://www.fortnite.com/news")
    add("Epic Games status (outages & maintenance)", "https://status.epicgames.com/")

    return items[:12]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt: str, *args):
        print(f"[GamePulse] {args[1]} {args[0]}")

    def end_headers(self):
        # Allow local fetch from same origin; add CORS for flexibility
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]

        if path == "/api/health":
            return self._json({"ok": True, "service": "game-pulse"})

        if path == "/api/minecraft":
            return self._json({"items": get_minecraft()})

        if path == "/api/roblox":
            return self._json({"items": get_roblox()})

        if path == "/api/fortnite":
            return self._json({"items": get_fortnite()})

        if path == "/api/all":
            data = {
                "minecraft": get_minecraft(),
                "roblox": get_roblox(),
                "fortnite": get_fortnite(),
                "fetchedAt": datetime.now(timezone.utc).isoformat(),
            }
            return self._json(data)

        # static files
        return super().do_GET()

    def _json(self, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def main():
    # Kill note: if port busy, user can change PORT
    server = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"Game Pulse running at http://127.0.0.1:{PORT}")
    print(f"  API: /api/all  /api/minecraft  /api/roblox  /api/fortnite")
    print("Press Ctrl+C to stop")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
        server.server_close()


if __name__ == "__main__":
    main()
