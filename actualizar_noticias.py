#!/usr/bin/env python3
"""Genera el JSON estático de Noticias desde los artículos y rankings de OneSource."""
import json
import os
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import script_generator as api


DAYS = int(os.environ.get("NEWS_DAYS", "30"))
HISTORY_START = date.fromisoformat(os.environ.get("NEWS_HISTORY_START", "2026-08-01"))
PAGE_SIZE = 300
RANK_LIMIT = int(os.environ.get("NEWS_RANK_LIMIT", "50"))
API_ORIGIN = os.environ.get("NEWS_API_ORIGIN", "http://192.168.1.22").rstrip("/")
ARTICLES_API = os.environ.get("NEWS_ARTICLES_API", api.BASE.rstrip("/")).rstrip("/")
SOURCES = [(82, "Emol"), (107, "Radio Bío-Bío"), (139, "Diario Financiero"),  ( 130 , "TN"),(108, "Infobae"), ( 132, "ABC Color"),
( 133, "La Nación PY"), ( 134, "El Comercio"), ( 135, "La República"), ( 83, "Mercado Público"),
(62 , "ChileTrabajos"), (112, "El Rastro")]

OUTPUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "noticias", "data.json")


def get_articles(day, domain_id):
    params = {"domain": domain_id, "page_size": PAGE_SIZE, "created_at__date": day.isoformat()}
    url = f"{ARTICLES_API}/articles/?{urllib.parse.urlencode(params)}"
    items = []
    while url:
        req = urllib.request.Request(url, headers={"Authorization": f"Token {api.TOKEN}"})
        with urllib.request.urlopen(req, timeout=90) as response:
            payload = json.load(response)
        items.extend(payload if isinstance(payload, list) else payload.get("results", []))
        url = None if isinstance(payload, list) else payload.get("next")
    return items


def get_ranking(items, domain_id):
    if not items:
        return {"ranking_entidades": [], "ranking_relaciones": []}
    ids = [item["id"] for item in items if item.get("id") is not None]
    body = json.dumps({
        "noticia_ids": ids,
        "origen": domain_id,
        "limit_entidades": RANK_LIMIT,
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{API_ORIGIN}/api-ranking/ranking-por-noticias/",
        data=body,
        headers={
            "Authorization": f"Token {api.TOKEN}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.load(response)


def created_at(item):
    value = item.get("created_at") or item.get("published")
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except (TypeError, ValueError):
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=ZoneInfo("America/Santiago"))
    return parsed


def compact_article(item):
    compact = {key: item.get(key) for key in ("id", "title", "link", "created_at", "published") if item.get(key) is not None}
    data = item.get("data") or {}
    predicted = data.get("sentimiento") or {}
    if data.get("score_sentimiento") is not None:
        compact["score_sentimiento"] = data["score_sentimiento"]
    if predicted.get("sentimiento_predicho"):
        compact["sentimiento_predicho"] = predicted["sentimiento_predicho"]
    if predicted.get("probabilidades"):
        compact["probabilidades_sentimiento"] = predicted["probabilidades"]
    return compact


def window_snapshot(items, start, end, domain_id):
    window_items = [item for item in items if (stamp := created_at(item)) and start <= stamp <= end]
    ranking = get_ranking(window_items, domain_id)
    return {
        "from": start.isoformat(),
        "to": end.isoformat(),
        "count": len(window_items),
        "articles": window_items,
        "ranking_entidades": ranking.get("ranking_entidades", []),
        "ranking_relaciones": ranking.get("ranking_relaciones", []),
    }


def build_source(source, today, as_of):
    domain_id, name = source
    recent_start = today - timedelta(days=DAYS - 1)
    days = []
    articles_by_month = {}
    articles_by_week = {}
    target = HISTORY_START
    while target <= today:
        articles = get_articles(target, domain_id)
        month = target.strftime("%Y-%m")
        articles_by_month.setdefault(month, []).extend(articles)
        week_start = target - timedelta(days=target.weekday())
        articles_by_week.setdefault(week_start, []).extend(articles)
        if target >= recent_start:
            ranking = get_ranking(articles, domain_id)
            compact_articles = [compact_article(article) for article in articles]
            days.append({
                "date": target.isoformat(),
                "count": len(articles),
                "articles": compact_articles,
                "ranking_entidades": ranking.get("ranking_entidades", []),
                "ranking_relaciones": ranking.get("ranking_relaciones", []),
            })
            print(f"{name} {target}: {len(articles)} artículos, {len(days[-1]['ranking_entidades'])} entidades", flush=True)
        target += timedelta(days=1)

    months = []
    for month, articles in sorted(articles_by_month.items()):
        ranking = get_ranking(articles, domain_id)
        months.append({
            "month": month,
            "count": len(articles),
            "ranking_entidades": ranking.get("ranking_entidades", []),
            "ranking_relaciones": ranking.get("ranking_relaciones", []),
        })
        print(f"{name} {month}: {len(articles)} artículos, {len(months[-1]['ranking_entidades'])} entidades", flush=True)

    weeks = []
    for week_start, articles in sorted(articles_by_week.items()):
        week_end = min(week_start + timedelta(days=6), today)
        ranking = get_ranking(articles, domain_id)
        weeks.append({
            "week_start": week_start.isoformat(),
            "from": max(week_start, HISTORY_START).isoformat(),
            "to": week_end.isoformat(),
            "count": len(articles),
            "complete": week_start >= HISTORY_START and week_end == week_start + timedelta(days=6),
            "ranking_entidades": ranking.get("ranking_entidades", []),
            "ranking_relaciones": ranking.get("ranking_relaciones", []),
        })
        print(f"{name} semana {week_start}: {len(articles)} artículos, {len(weeks[-1]['ranking_entidades'])} entidades", flush=True)

    all_articles = [article for day in days for article in day["articles"]]
    return {
        "source": name,
        "domain_id": domain_id,
        "rolling_24h": window_snapshot(all_articles, as_of-timedelta(hours=24), as_of, domain_id),
        "previous_24h": window_snapshot(all_articles, as_of-timedelta(hours=48), as_of-timedelta(hours=24), domain_id),
        "days": days,
        "months": months,
        "weeks": weeks,
        "history_start": HISTORY_START.isoformat(),
        "count": sum(day["count"] for day in days),
    }


def main():
    if not api.TOKEN:
        raise SystemExit("Falta ONESOURCE_TOKEN en .env o en el entorno.")
    as_of = datetime.now(ZoneInfo("America/Santiago"))
    today = as_of.date()
    with ThreadPoolExecutor(max_workers=len(SOURCES)) as executor:
        source_data = list(executor.map(lambda source: build_source(source, today, as_of), SOURCES))
    payload = {"generated_at": as_of.isoformat(), "sources": source_data}
    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)
    temp = OUTPUT + ".tmp"
    with open(temp, "w", encoding="utf-8") as output:
        json.dump(payload, output, ensure_ascii=False, separators=(",", ":"))
    os.replace(temp, OUTPUT)
    print(f"Guardado {OUTPUT}: {len(source_data)} fuentes; {sum(source['count'] for source in source_data)} artículos recientes")


if __name__ == "__main__":
    main()
