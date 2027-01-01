#!/usr/bin/env python3
"""
Creator Workbench — Local SQLite database & real local data seeder.
Zero external dependencies (Python 3 stdlib only).
"""

from __future__ import annotations

import csv
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import sqlite3
from typing import Any, Dict, List, Optional

BASE_DIR = pathlib.Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
UPLOADS_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "workbench.db"

DEFAULT_ORIG_DIR = pathlib.Path.home() / "谋世素材-开源版"
LEGACY_DESKTOP_ORIG_DIR = DEFAULT_ORIG_DIR
DEFAULT_CAL_DIR = DATA_DIR / "notes"
DEFAULT_MAITIAN_DIR = DATA_DIR / "unused"

ALLOWED_MEDIA_ROOTS = [
    DEFAULT_ORIG_DIR.resolve(),
    UPLOADS_DIR.resolve(),
]

PLATFORM_META = [
    {"code": "抖", "name": "抖音", "key": "douyin", "color": "#1F1F1F"},
    {"code": "B", "name": "B站", "key": "bilibili", "color": "#00A1D6"},
    {"code": "书", "name": "小红书", "key": "xiaohongshu", "color": "#FF2442"},
    {"code": "Y", "name": "YouTube", "key": "youtube", "color": "#FF0000"},
    {"code": "公", "name": "公众号", "key": "wechat_mp", "color": "#07C160"},
    {"code": "视", "name": "视频号", "key": "wechat_sph", "color": "#F59E0B"},
    {"code": "X", "name": "X", "key": "x", "color": "#18181B"},
]

OPS_PLATFORMS = ["B站", "抖音", "小红书", "视频号", "YouTube", "X", "Instagram", "公众号"]


def now_iso() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def today_str() -> str:
    return dt.datetime.now().strftime("%Y-%m-%d")


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()
    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS creators (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            platform TEXT NOT NULL DEFAULT '抖音',
            name TEXT NOT NULL,
            handle TEXT DEFAULT '',
            url TEXT DEFAULT '',
            avatar_url TEXT DEFAULT '',
            followers INTEGER,
            followers_updated_at TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'active',
            fetch_limit INTEGER NOT NULL DEFAULT 5,
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS creator_works (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            creator_id INTEGER NOT NULL,
            platform TEXT NOT NULL DEFAULT '抖音',
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            tags TEXT DEFAULT '',
            source_url TEXT NOT NULL UNIQUE,
            cover_path TEXT DEFAULT '',
            duration_sec REAL DEFAULT 0,
            views INTEGER DEFAULT 0,
            likes INTEGER DEFAULT 0,
            comments_count INTEGER DEFAULT 0,
            collects INTEGER DEFAULT 0,
            shares INTEGER DEFAULT 0,
            published_at TEXT DEFAULT '',
            is_adopted INTEGER NOT NULL DEFAULT 0,
            is_disliked INTEGER NOT NULL DEFAULT 0,
            adopted_material_id INTEGER,
            extra_json TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS materials (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            creator_id INTEGER,
            creator_name TEXT DEFAULT '',
            platform TEXT NOT NULL DEFAULT '抖音',
            content_type TEXT NOT NULL DEFAULT '视频',
            title TEXT NOT NULL,
            source_url TEXT DEFAULT '',
            video_path TEXT DEFAULT '',
            transcript_path TEXT DEFAULT '',
            cover_path TEXT DEFAULT '',
            duration_sec REAL DEFAULT 0,
            published_at TEXT DEFAULT '',
            likes INTEGER,
            views INTEGER,
            comments_count INTEGER,
            collects INTEGER,
            shares INTEGER,
            tags TEXT DEFAULT '',
            is_viral INTEGER NOT NULL DEFAULT 0,
            is_read INTEGER NOT NULL DEFAULT 0,
            is_deleted INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'ready',
            transcript_text TEXT DEFAULT '',
            transcript_json TEXT DEFAULT '[]',
            breakdown_json TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(title, platform, source_url),
            FOREIGN KEY (creator_id) REFERENCES creators(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS comments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            material_id INTEGER NOT NULL,
            author TEXT NOT NULL DEFAULT '匿名',
            content TEXT NOT NULL,
            likes INTEGER NOT NULL DEFAULT 0,
            replies INTEGER NOT NULL DEFAULT 0,
            is_pinned_question INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            material_id INTEGER NOT NULL,
            type TEXT NOT NULL DEFAULT 'highlight',
            timestamp_sec REAL,
            timestamp_label TEXT DEFAULT '',
            quote_text TEXT DEFAULT '',
            comment_text TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS trend_sources (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            industry TEXT NOT NULL DEFAULT 'AI 与大模型',
            name TEXT NOT NULL,
            source_type TEXT NOT NULL DEFAULT 'rss',
            origin TEXT NOT NULL DEFAULT 'builtin',
            url_or_query TEXT NOT NULL,
            description TEXT DEFAULT '',
            enabled INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'pending',
            last_error TEXT DEFAULT '',
            item_count INTEGER NOT NULL DEFAULT 0,
            last_fetched_at TEXT DEFAULT '',
            UNIQUE(industry, url_or_query)
        );

        CREATE TABLE IF NOT EXISTS trend_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            source_id INTEGER,
            source_name TEXT NOT NULL,
            industry TEXT NOT NULL DEFAULT 'AI 与大模型',
            category TEXT NOT NULL DEFAULT '一手动态',
            title TEXT NOT NULL,
            summary TEXT DEFAULT '',
            url TEXT NOT NULL UNIQUE,
            cover_url TEXT DEFAULT '',
            heat_score INTEGER NOT NULL DEFAULT 60,
            published_at TEXT DEFAULT '',
            fetched_at TEXT NOT NULL,
            is_bookmarked INTEGER NOT NULL DEFAULT 0,
            is_read INTEGER NOT NULL DEFAULT 0,
            is_adopted INTEGER NOT NULL DEFAULT 0,
            ai_angle_json TEXT DEFAULT '{}',
            FOREIGN KEY (source_id) REFERENCES trend_sources(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS research_reports (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            keyword TEXT NOT NULL,
            score INTEGER NOT NULL DEFAULT 0,
            verdict TEXT NOT NULL DEFAULT '待补充样本',
            mode TEXT NOT NULL DEFAULT 'local_rule',
            summary TEXT DEFAULT '',
            dims_json TEXT NOT NULL DEFAULT '{}',
            red_blue_json TEXT NOT NULL DEFAULT '{}',
            questions_json TEXT NOT NULL DEFAULT '[]',
            ledger_json TEXT NOT NULL DEFAULT '[]',
            titles_hooks_json TEXT NOT NULL DEFAULT '{}',
            outline_json TEXT NOT NULL DEFAULT '[]',
            sources_json TEXT NOT NULL DEFAULT '[]',
            selected_title_idx INTEGER DEFAULT 0,
            selected_hook_idx INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS topics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'writing',
            research_report_id INTEGER,
            research_score INTEGER,
            content_html TEXT DEFAULT '',
            content_text TEXT DEFAULT '',
            summary TEXT DEFAULT '',
            word_count INTEGER NOT NULL DEFAULT 0,
            version INTEGER NOT NULL DEFAULT 1,
            source_file TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (research_report_id) REFERENCES research_reports(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS topic_versions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic_id INTEGER NOT NULL,
            version INTEGER NOT NULL,
            content_html TEXT DEFAULT '',
            content_text TEXT DEFAULT '',
            word_count INTEGER NOT NULL DEFAULT 0,
            note TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS topic_materials (
            topic_id INTEGER NOT NULL,
            material_id INTEGER NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            PRIMARY KEY (topic_id, material_id),
            FOREIGN KEY (topic_id) REFERENCES topics(id) ON DELETE CASCADE,
            FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            task_type TEXT NOT NULL,
            title TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'queued',
            progress TEXT DEFAULT '',
            log_text TEXT DEFAULT '',
            result_json TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS ops_plans (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            topic_id INTEGER,
            title TEXT NOT NULL,
            platforms_json TEXT NOT NULL DEFAULT '[]',
            scheduled_at TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'draft',
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS trend_briefs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            industry TEXT NOT NULL,
            date_str TEXT NOT NULL,
            mode TEXT NOT NULL DEFAULT 'local_rule',
            summary TEXT DEFAULT '',
            picks_json TEXT NOT NULL DEFAULT '[]',
            item_count INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            UNIQUE(industry, date_str)
        );

        CREATE TABLE IF NOT EXISTS chat_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id TEXT NOT NULL DEFAULT 'default',
            role TEXT NOT NULL,
            meta TEXT DEFAULT '',
            text TEXT NOT NULL,
            steps_json TEXT DEFAULT '[]',
            refs_json TEXT DEFAULT '[]',
            model TEXT DEFAULT '',
            elapsed_ms INTEGER DEFAULT 0,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS review_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            published_at TEXT NOT NULL DEFAULT '',
            platform TEXT NOT NULL DEFAULT '抖音',
            title TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'AI',
            views INTEGER NOT NULL DEFAULT 0,
            likes INTEGER NOT NULL DEFAULT 0,
            collects INTEGER NOT NULL DEFAULT 0,
            comments INTEGER NOT NULL DEFAULT 0,
            new_followers INTEGER NOT NULL DEFAULT 0,
            dms INTEGER NOT NULL DEFAULT 0,
            deals INTEGER NOT NULL DEFAULT 0,
            notes TEXT DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )

    default_settings = {
        "orig_dir": str(DEFAULT_ORIG_DIR),
        "calibration_dir": str(DEFAULT_CAL_DIR),
        "maitian_dir": str(DEFAULT_MAITIAN_DIR),
        "ai_provider": "none",
        "ai_base_url": "",
        "ai_api_key": "",
        "ai_model": "",
        "active_model_label": "本地规则引擎 (0 元)",
        "auto_trend_fetch": "off",
        "industry_focus": "AI 与大模型",
        "dl_cookie_mode": "none",
        "dl_cookies_file": "",
    }
    for k, v in default_settings.items():
        cur.execute("INSERT OR IGNORE INTO settings(key, value) VALUES (?, ?)", (k, v))

    # P0: 清理上次进程崩溃/重启遗留的僵死 running 任务，避免永远卡死和误判重复
    cur.execute(
        """
        UPDATE tasks
        SET status='failed',
            progress='服务重启中断',
            log_text=COALESCE(log_text, '') || CASE WHEN COALESCE(log_text, '') = '' THEN '' ELSE char(10) END || '[系统] 工作台开源版服务重启，上次未完成的任务已中断。请点「↻ 重新抓取」重试。',
            updated_at=?
        WHERE status='running'
        """,
        (now_iso(),),
    )

    # 幂等迁移：为 trend_items 增加中文翻译缓存列（title_zh / summary_zh）
    cols = {r[1] for r in cur.execute("PRAGMA table_info(trend_items)").fetchall()}
    if "title_zh" not in cols:
        cur.execute("ALTER TABLE trend_items ADD COLUMN title_zh TEXT DEFAULT ''")
    if "summary_zh" not in cols:
        cur.execute("ALTER TABLE trend_items ADD COLUMN summary_zh TEXT DEFAULT ''")

    # 幂等迁移：Wave 1 升级列（识别原文/人工校正双保存、补充素材、选题想法/大纲、对标系统分类隔离）
    m_cols = {r[1] for r in cur.execute("PRAGMA table_info(materials)").fetchall()}
    if "transcript_corrected_text" not in m_cols:
        cur.execute("ALTER TABLE materials ADD COLUMN transcript_corrected_text TEXT DEFAULT ''")
    if "transcript_corrected_json" not in m_cols:
        cur.execute("ALTER TABLE materials ADD COLUMN transcript_corrected_json TEXT DEFAULT ''")
    if "extra_notes" not in m_cols:
        cur.execute("ALTER TABLE materials ADD COLUMN extra_notes TEXT DEFAULT ''")

    t_cols = {r[1] for r in cur.execute("PRAGMA table_info(topics)").fetchall()}
    if "idea" not in t_cols:
        cur.execute("ALTER TABLE topics ADD COLUMN idea TEXT DEFAULT ''")
    if "outline" not in t_cols:
        cur.execute("ALTER TABLE topics ADD COLUMN outline TEXT DEFAULT ''")
    if "topic_type" not in t_cols:
        cur.execute("ALTER TABLE topics ADD COLUMN topic_type TEXT NOT NULL DEFAULT 'self'")
        cur.execute(
            """
            UPDATE topics SET topic_type='news'
            WHERE id IN (
                SELECT tm.topic_id FROM topic_materials tm
                JOIN materials m ON m.id=tm.material_id
                WHERE m.platform='实时新闻'
            )
            """
        )
        cur.execute(
            """
            UPDATE topics SET topic_type='video'
            WHERE topic_type='self' AND id IN (
                SELECT tm.topic_id FROM topic_materials tm
                JOIN materials m ON m.id=tm.material_id
                WHERE m.platform!='实时新闻'
            )
            """
        )

    if "status_updated_at" not in t_cols:
        cur.execute("ALTER TABLE topics ADD COLUMN status_updated_at TEXT DEFAULT ''")
    cur.execute(
        "UPDATE topics SET status_updated_at=created_at WHERE status_updated_at IS NULL OR status_updated_at=''"
    )

    cw_cols = {r[1] for r in cur.execute("PRAGMA table_info(creator_works)").fetchall()}
    if "is_disliked" not in cw_cols:
        cur.execute("ALTER TABLE creator_works ADD COLUMN is_disliked INTEGER NOT NULL DEFAULT 0")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS viral_disliked (
            url TEXT PRIMARY KEY,
            title TEXT DEFAULT '',
            author TEXT DEFAULT '',
            platform TEXT DEFAULT '',
            payload_json TEXT DEFAULT '',
            created_at TEXT DEFAULT ''
        )
        """
    )
    vd_cols = {r[1] for r in cur.execute("PRAGMA table_info(viral_disliked)").fetchall()}
    if "payload_json" not in vd_cols:
        cur.execute("ALTER TABLE viral_disliked ADD COLUMN payload_json TEXT DEFAULT ''")

    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS collect_notes_lib (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            notes TEXT DEFAULT '',
            tags_text TEXT DEFAULT '',
            created_at TEXT DEFAULT '',
            updated_at TEXT DEFAULT ''
        )
        """
    )

    c_cols = {r[1] for r in cur.execute("PRAGMA table_info(creators)").fetchall()}
    if "is_system_bucket" not in c_cols:
        cur.execute("ALTER TABLE creators ADD COLUMN is_system_bucket INTEGER NOT NULL DEFAULT 0")
    for col_name, col_def in [
        ("total_likes", "INTEGER"),
        ("following_count", "INTEGER"),
        ("works_count", "INTEGER"),
        ("bio", "TEXT DEFAULT ''"),
        ("ip_location", "TEXT DEFAULT ''"),
        ("stats_json", "TEXT DEFAULT ''"),
    ]:
        if col_name not in c_cols:
            cur.execute(f"ALTER TABLE creators ADD COLUMN {col_name} {col_def}")

    sys_bucket_names = (
        "本地导入", "手动收录", "链接采集", "本地 B站成片",
        "小红书素材", "YouTube 素材", "TikTok 素材", "快手素材", "视频号素材", "公众号素材",
    )
    ph = ",".join("?" for _ in sys_bucket_names)
    cur.execute(f"UPDATE creators SET is_system_bucket=1 WHERE name IN ({ph})", sys_bucket_names)

    # 停用已 404 的旧 HK01 RSS，避免每次抓取报红
    cur.execute(
        "UPDATE trend_sources SET enabled=0, status='offline', last_error='旧地址 404，已自动停用（可在信源管理中替换）' WHERE name='HK01 财经 RSS' AND url_or_query LIKE '%hk01.com/zone/2/%'"
    )

    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)

    conn.commit()
    conn.close()
    seed_trend_sources()
    seed_from_local_if_empty()


def get_settings() -> Dict[str, str]:
    conn = get_conn()
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    conn.close()
    return {r["key"]: r["value"] for r in rows}


def update_settings(updates: Dict[str, Any]) -> Dict[str, str]:
    conn = get_conn()
    cur_rows = conn.execute("SELECT key, value FROM settings").fetchall()
    cur_map = {r["key"]: r["value"] for r in cur_rows}
    ops_keys = ("ops_who", "ops_audience", "ops_style", "ops_product")
    ops_changed = any(
        k in updates and (str(updates[k]) if updates[k] is not None else "") != (cur_map.get(k) or "")
        for k in ops_keys
    )
    for k, v in updates.items():
        conn.execute(
            "INSERT INTO settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (str(k), str(v) if v is not None else ""),
        )
    if "ai_provider" in updates or "ai_model" in updates:
        prov = str(updates.get("ai_provider", cur_map.get("ai_provider", "none")))
        model = str(updates.get("ai_model", cur_map.get("ai_model", ""))).strip()
        label = model if (prov != "none" and model) else "本地规则引擎 (0 元)"
        conn.execute(
            "INSERT INTO settings(key, value) VALUES ('active_model_label', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (label,),
        )
    if ops_changed:
        try:
            next_rev = int(cur_map.get("ops_revision") or "0") + 1
        except ValueError:
            next_rev = 1
        conn.execute(
            "INSERT INTO settings(key, value) VALUES ('ops_revision', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (str(next_rev),),
        )
        conn.execute(
            "INSERT INTO settings(key, value) VALUES ('ops_updated_at', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            (now_iso(),),
        )
    conn.commit()
    conn.close()
    return get_settings()


def seed_trend_sources() -> None:
    """Seed real, free, no-key public RSS / JSON feeds."""
    sources = [
        ("AI 与大模型", "Hugging Face 博客", "rss", "builtin", "https://huggingface.co/blog/feed.xml", "追踪开源模型、Agent 工具与多模态生成的一手发布。"),
        ("AI 与大模型", "OpenAI 官方新闻", "rss", "builtin", "https://openai.com/news/rss.xml", "OpenAI 官方产品发布与模型动态。"),
        ("AI 与大模型", "Google AI 博客", "rss", "builtin", "https://blog.google/technology/ai/rss/", "大模型研究、产品化与 AI 基础设施官方动态。"),
        ("AI 与大模型", "TechCrunch AI", "rss", "builtin", "https://techcrunch.com/category/artificial-intelligence/feed/", "海外 AI 创业、融资与行业头条。"),
        ("AI 与大模型", "MIT 科技评论 AI", "rss", "builtin", "https://www.technologyreview.com/topic/artificial-intelligence/feed", "AI 技术商业化与社会影响深度分析。"),
        ("AI 与大模型", "Hacker News 热门", "hn_json", "builtin", "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=20", "全球开发者社区实时最热讨论。"),
        ("AI 与大模型", "The Verge AI", "rss", "builtin", "https://www.theverge.com/rss/ai-artificial-intelligence/index.xml", "AI 消费级产品与大厂动态速报。"),
        ("全网热榜", "Hacker News 首页", "hn_json", "builtin", "https://hn.algolia.com/api/v1/search?tags=front_page&hitsPerPage=25", "全球科技实时热榜。"),
        ("全网热榜", "少数派 RSS", "rss", "builtin", "https://sspai.com/feed", "中文效率工具、数字生活与创作者实战。"),
        ("全网热榜", "36氪快讯 RSS", "rss", "builtin", "https://36kr.com/feed", "中文商业与科技创投一手资讯。"),
        ("香港保险与理财", "HK01 财经 RSS", "rss", "builtin", "https://www.hk01.com/zone/2/%E8%B2%A1%E7%B6%93/rss", "香港财经与民生保障动态参考。"),
        ("香港保险与理财", "Hacker News AI金融", "hn_json", "builtin", "https://hn.algolia.com/api/v1/search?query=insurance+OR+fintech&tags=story&hitsPerPage=15", "全球金融科技与保险创新动态。"),
    ]
    conn = get_conn()
    for industry, name, stype, origin, url, desc in sources:
        conn.execute(
            """
            INSERT OR IGNORE INTO trend_sources(industry, name, source_type, origin, url_or_query, description, enabled, status)
            VALUES (?, ?, ?, ?, ?, ?, 1, 'pending')
            """,
            (industry, name, stype, origin, url, desc),
        )
    conn.commit()
    conn.close()


def _parse_ts_to_sec(ts: str) -> float:
    parts = [int(p) for p in ts.strip().split(":")]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return 0.0


def _fmt_sec_lbl(sec: float) -> str:
    n = max(0, int(round(sec)))
    h, rem = divmod(n, 3600)
    m, s = divmod(rem, 60)
    if h > 0:
        return f"{h:02d}:{m:02d}:{s:02d}"
    return f"{m:02d}:{s:02d}"


def split_subtitle_segments(segments: List[Dict[str, Any]], max_chars: int = 20) -> List[Dict[str, Any]]:
    """按真人说话停顿与标点自然断句：
    1. 保留 mlx-whisper 原始按停顿分好的完整句子，绝不在无标点的词中间按字数硬劈；
    2. 只有当单句偏长且自带标点（，。！？；）时，才在标点处拆成自然分句；
    3. 避免把 <= 4 字的孤短分句独自挂成一行，并清洗残留的纯标点行。"""
    out: List[Dict[str, Any]] = []
    for seg in segments:
        text = str(seg.get("text") or "").strip()
        if not text:
            continue
        start = float(seg.get("start") or 0)
        end = float(seg.get("end") if seg.get("end") is not None else start)
        if end < start:
            end = start
        # 按中英文句读标点拆开，保留标点在句尾
        raw_parts = re.split(r"(?<=[，,。！？!?;；])", text)
        clauses = [p.strip() for p in raw_parts if p.strip()]
        # 清洗纯标点或行首孤立标点
        cleaned_clauses: List[str] = []
        for cl in clauses:
            cl = re.sub(r"^[，,。！？!?;；、\s]+", "", cl).strip()
            if cl and not re.fullmatch(r"[，,。！？!?;；、\s]+", cl):
                cleaned_clauses.append(cl)
        if not cleaned_clauses:
            continue

        # 单句本身不超过 max_chars + 4（或没有标点可拆），直接整句保留，绝不硬劈单词
        if len(cleaned_clauses) == 1 or len(text) <= max_chars + 4:
            out.append({
                "start": int(round(start)),
                "end": int(round(end)),
                "label": seg.get("label") or _fmt_sec_lbl(start),
                "end_label": seg.get("end_label") or _fmt_sec_lbl(end),
                "text": text,
            })
            continue

        # 只在标点边界温和合并/拆分：尽量让每行读起来自然通顺，且不留 <= 4 字孤短尾巴
        chunks: List[str] = []
        buf = ""
        for cl in cleaned_clauses:
            if not buf:
                buf = cl
            elif len(buf) + len(cl) <= max_chars:
                buf += cl
            elif len(buf) <= 4:
                buf += cl
            else:
                chunks.append(buf)
                buf = cl
        if buf:
            if chunks and len(buf) <= 4:
                chunks[-1] = chunks[-1] + buf
            else:
                chunks.append(buf)

        total_len = max(1, sum(len(c) for c in chunks))
        dur = max(0.0, end - start)
        cur = start
        for idx, c in enumerate(chunks):
            span = dur * (len(c) / total_len)
            nxt = end if idx == len(chunks) - 1 else cur + span
            out.append({
                "start": int(round(cur)),
                "end": int(round(nxt)),
                "label": _fmt_sec_lbl(cur),
                "end_label": _fmt_sec_lbl(nxt),
                "text": c,
            })
            cur = nxt
    return out


def parse_mp4_text_markdown(path: pathlib.Path) -> Dict[str, Any]:
    raw = path.read_text(encoding="utf-8", errors="replace")
    title = path.stem
    m_title = re.search(r"^#\s+(.+)$", raw, re.MULTILINE)
    if m_title:
        title = m_title.group(1).strip()

    video_path = ""
    m_vid = re.search(r"原始视频：`([^`]+)`", raw)
    if m_vid:
        cand = pathlib.Path(m_vid.group(1).strip())
        if cand.exists():
            video_path = str(cand)

    duration_sec = 0.0
    m_dur = re.search(r"视频时长：([\d.]+)\s*秒", raw)
    if m_dur:
        duration_sec = float(m_dur.group(1))

    created_at = now_iso()
    m_time = re.search(r"转写时间：(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2})", raw)
    if m_time:
        created_at = m_time.group(1)

    pure_text = ""
    m_pure = re.search(r"##\s+纯净逐字稿\s*\n(.*?)(?=\n##\s+|\Z)", raw, re.DOTALL)
    if m_pure:
        pure_text = m_pure.group(1).strip()

    segments: List[Dict[str, Any]] = []
    m_seg_sec = re.search(r"##\s+带时间轴逐句稿\s*\n(.*)", raw, re.DOTALL)
    if m_seg_sec:
        for line in m_seg_sec.group(1).splitlines():
            m_line = re.match(r"-\s*`\[(\d{2}:\d{2}(?::\d{2})?)\s*-\s*(\d{2}:\d{2}(?::\d{2})?)\]`\s*(.+)", line.strip())
            if m_line:
                s_lbl, e_lbl, text = m_line.group(1), m_line.group(2), m_line.group(3).strip()
                segments.append({
                    "start": _parse_ts_to_sec(s_lbl),
                    "end": _parse_ts_to_sec(e_lbl),
                    "label": s_lbl,
                    "end_label": e_lbl,
                    "text": text,
                })
    segments = split_subtitle_segments(segments, max_chars=20)
    if not pure_text and segments:
        pure_text = "\n".join(s["text"] for s in segments)
    if not pure_text:
        pure_text = raw.strip()

    return {
        "title": title,
        "video_path": video_path,
        "transcript_path": str(path),
        "duration_sec": duration_sec,
        "created_at": created_at,
        "transcript_text": pure_text,
        "transcript_json": json.dumps(segments, ensure_ascii=False),
    }


def _extract_source_url_from_name(text: str) -> str:
    s = str(text or "")
    m_dy = re.search(r"(?:^|[^0-9])(\d{18,20})(?:[^0-9]|$)", s)
    if m_dy:
        return f"https://www.douyin.com/video/{m_dy.group(1)}"
    m_bv = re.search(r"(BV[0-9A-Za-z]{10})", s)
    if m_bv:
        return f"https://www.bilibili.com/video/{m_bv.group(1)}"
    return ""


def _guess_creator_and_platform(title: str, video_path: str) -> Dict[str, str]:
    t = title or ""
    p = (video_path or "").lower()
    low = t.lower()
    if "b站" in low or "bilibili" in low or "bilibili" in p:
        return {"creator": "本地 B站成片", "platform": "B站"}
    if "小红书" in t or "xhs" in low or "xiaohongshu" in p:
        return {"creator": "小红书素材", "platform": "小红书"}
    if "youtube" in low or "youtu.be" in p:
        return {"creator": "YouTube 素材", "platform": "YouTube"}
    if "tiktok" in low:
        return {"creator": "TikTok 素材", "platform": "TikTok"}
    if "快手" in t or "kuaishou" in low:
        return {"creator": "快手素材", "platform": "快手"}
    if "视频号" in t:
        return {"creator": "视频号素材", "platform": "视频号"}
    if "公众号" in t:
        return {"creator": "公众号素材", "platform": "公众号"}
    return {"creator": "本地导入", "platform": "本地导入"}


SYSTEM_BUCKET_NAMES = {
    "本地导入", "手动收录", "链接采集", "本地 B站成片",
    "小红书素材", "YouTube 素材", "TikTok 素材", "快手素材", "视频号素材", "公众号素材",
}


def _ensure_creator(conn: sqlite3.Connection, name: str, platform: str, url: str = "", notes: str = "") -> int:
    row = conn.execute(
        "SELECT id FROM creators WHERE name=? AND platform=?",
        (name, platform),
    ).fetchone()
    if row:
        return int(row["id"])
    ts = now_iso()
    is_bucket = 1 if name in SYSTEM_BUCKET_NAMES else 0
    cur = conn.execute(
        """
        INSERT INTO creators(platform, name, url, status, fetch_limit, notes, is_system_bucket, created_at, updated_at)
        VALUES (?, ?, ?, 'active', 5, ?, ?, ?, ?)
        """,
        (platform, name, url, notes, is_bucket, ts, ts),
    )
    return int(cur.lastrowid)


def sync_local_assets() -> Dict[str, int]:
    """Idempotently import real local transcripts, shao10 CSV, and calibration scripts."""
    settings = get_settings()
    orig_dir = pathlib.Path(settings.get("orig_dir", str(DEFAULT_ORIG_DIR)))
    cal_dir = pathlib.Path(settings.get("calibration_dir", str(DEFAULT_CAL_DIR)))

    stats = {"creators": 0, "materials": 0, "topics": 0}
    conn = get_conn()
    ts = now_iso()

    before_creators = conn.execute("SELECT COUNT(*) FROM creators").fetchone()[0]
    before_mats = conn.execute("SELECT COUNT(*) FROM materials").fetchone()[0]
    before_topics = conn.execute("SELECT COUNT(*) FROM topics").fetchone()[0]

    # 1. Import shao10 CSV (real Douyin metadata)
    csv_candidates = sorted(orig_dir.glob("shao10-import-*.csv"), reverse=True)
    if csv_candidates:
        csv_path = csv_candidates[0]
        try:
            with csv_path.open("r", encoding="utf-8-sig", newline="") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    title = (row.get("视频标题") or "").strip()
                    if not title:
                        continue
                    author_raw = (row.get("博主账号") or "未知博主").strip()
                    author_name = author_raw.split("｜")[0].strip()
                    url = (row.get("视频原链接") or "").strip()
                    pub = (row.get("发布时间") or "").strip()
                    likes = _to_int(row.get("点赞数"))
                    comments_cnt = _to_int(row.get("评论数"))
                    collects = _to_int(row.get("收藏数"))
                    shares = _to_int(row.get("转发数"))
                    tags = (row.get("话题标签") or "").strip()
                    is_viral = 1 if (likes or 0) >= 1000 else 0
                    cid = _ensure_creator(conn, author_name, "抖音", notes=author_raw)
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO materials(
                            creator_id, creator_name, platform, content_type, title, source_url,
                            published_at, likes, comments_count, collects, shares, tags,
                            is_viral, is_read, status, created_at, updated_at
                        ) VALUES (?, ?, '抖音', '视频', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'metadata', ?, ?)
                        """,
                        (cid, author_name, title, url, pub, likes, comments_cnt, collects, shares, tags, is_viral, ts, ts),
                    )
        except Exception:
            pass

    # 2. Import local transcripts from orig_dir/逐字稿/*.md
    transcripts_dir = orig_dir / "逐字稿"
    if transcripts_dir.exists():
        for md_file in sorted(transcripts_dir.glob("*.md")):
            try:
                parsed = parse_mp4_text_markdown(md_file)
                guess = _guess_creator_and_platform(parsed["title"], parsed["video_path"])
                cid = _ensure_creator(conn, guess["creator"], guess["platform"])
                source_url = _extract_source_url_from_name(f"{parsed['title']} {parsed['video_path']}")

                existing = conn.execute(
                    "SELECT id FROM materials WHERE transcript_path=? OR (title=? AND platform=?)",
                    (parsed["transcript_path"], parsed["title"], guess["platform"]),
                ).fetchone()
                if existing:
                    conn.execute(
                        """
                        UPDATE materials
                        SET video_path = CASE WHEN video_path='' THEN ? ELSE video_path END,
                            source_url = CASE WHEN source_url='' THEN ? ELSE source_url END,
                            transcript_path = ?,
                            duration_sec = CASE WHEN duration_sec=0 THEN ? ELSE duration_sec END,
                            transcript_text = CASE WHEN transcript_text='' THEN ? ELSE transcript_text END,
                            transcript_json = CASE WHEN transcript_json='[]' THEN ? ELSE transcript_json END,
                            status = 'ready',
                            updated_at = ?
                        WHERE id = ?
                        """,
                        (
                            parsed["video_path"],
                            source_url,
                            parsed["transcript_path"],
                            parsed["duration_sec"],
                            parsed["transcript_text"],
                            parsed["transcript_json"],
                            ts,
                            existing["id"],
                        ),
                    )
                else:
                    conn.execute(
                        """
                        INSERT OR IGNORE INTO materials(
                            creator_id, creator_name, platform, content_type, title, source_url,
                            video_path, transcript_path, duration_sec, published_at,
                            is_viral, is_read, status, transcript_text, transcript_json,
                            created_at, updated_at
                        ) VALUES (?, ?, ?, '视频', ?, ?, ?, ?, ?, ?, 0, 0, 'ready', ?, ?, ?, ?)
                        """,
                        (
                            cid,
                            guess["creator"],
                            guess["platform"],
                            parsed["title"],
                            source_url,
                            parsed["video_path"],
                            parsed["transcript_path"],
                            parsed["duration_sec"],
                            parsed["created_at"],
                            parsed["transcript_text"],
                            parsed["transcript_json"],
                            parsed["created_at"],
                            ts,
                        ),
                    )
            except Exception:
                pass

    # 3. Also ensure any mp4 in orig_dir without transcript is listed as pending (status='pending')
    if orig_dir.exists():
        for mp4 in sorted(orig_dir.glob("*.mp4")):
            row = conn.execute("SELECT id FROM materials WHERE video_path=?", (str(mp4),)).fetchone()
            if row:
                continue
            guess = _guess_creator_and_platform(mp4.stem, str(mp4))
            cid = _ensure_creator(conn, guess["creator"], guess["platform"])
            mtime = dt.datetime.fromtimestamp(mp4.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
            source_url = _extract_source_url_from_name(str(mp4))
            conn.execute(
                """
                INSERT OR IGNORE INTO materials(
                    creator_id, creator_name, platform, content_type, title, source_url,
                    video_path, published_at, status, created_at, updated_at
                ) VALUES (?, ?, ?, '视频', ?, ?, ?, ?, 'pending', ?, ?)
                """,
                (cid, guess["creator"], guess["platform"], mp4.stem, source_url, str(mp4), mtime, mtime, ts),
            )

    # 4. Import real drafts/scripts from content-calibration/scripts/*.md
    scripts_dir = cal_dir / "scripts"
    if scripts_dir.exists():
        for sp in sorted(scripts_dir.glob("*.md")):
            exists = conn.execute("SELECT id FROM topics WHERE source_file=?", (str(sp),)).fetchone()
            if exists:
                continue
            text = sp.read_text(encoding="utf-8", errors="replace").strip()
            if not text:
                continue
            title = sp.stem
            m_h1 = re.search(r"^#\s+(.+)$", text, re.MULTILINE)
            if m_h1:
                title = m_h1.group(1).strip()
            else:
                parts = sp.stem.split("_", 2)
                if len(parts) >= 3:
                    title = parts[2]
            skip_re = re.compile(r"^(Article ID|来源|规则|形式|日期|状态|时长|字数|ID|实拍时长|视频时长|⚠️|这是脚手架|改写流程|1\.\s*直接在本|2\.\s*写完|3\.\s*别)", re.I)
            clean_lines = []
            for ln in text.splitlines():
                tr = ln.strip()
                if not tr or tr.startswith("#") or tr.startswith("---"):
                    continue
                bare = re.sub(r"^[>\-*•\s`]+", "", tr).replace("**", "").strip()
                if not bare or skip_re.match(bare):
                    continue
                clean_lines.append(bare)
            raw_sum = re.sub(r"\s+", " ", " ".join(clean_lines)).strip()
            summary = raw_sum[:160] + ("…" if len(raw_sum) > 160 else "")
            word_count = len(re.sub(r"\s+", "", text))
            html = "".join(
                f"<p>{_esc_html(line)}</p>" if line.strip() else "<p><br></p>"
                for line in text.splitlines()
            )
            status = "done" if "实拍稿" in sp.name else "writing"
            mtime = dt.datetime.fromtimestamp(sp.stat().st_mtime).strftime("%Y-%m-%d %H:%M:%S")
            conn.execute(
                """
                INSERT INTO topics(title, status, content_html, content_text, summary, word_count, version, source_file, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                """,
                (title, status, html, text, summary, word_count, str(sp), mtime, mtime),
            )

    conn.commit()
    stats["creators"] = conn.execute("SELECT COUNT(*) FROM creators").fetchone()[0] - before_creators
    stats["materials"] = conn.execute("SELECT COUNT(*) FROM materials").fetchone()[0] - before_mats
    stats["topics"] = conn.execute("SELECT COUNT(*) FROM topics").fetchone()[0] - before_topics
    conn.close()
    return stats


def seed_from_local_if_empty() -> None:
    # Disabled by user preference: never auto-scan local Desktop or content-calibration files.
    return


def _to_int(v: Any) -> Optional[int]:
    if v is None:
        return None
    s = str(v).strip().replace(",", "")
    if not s:
        return None
    try:
        return int(float(s))
    except Exception:
        return None


def _esc_html(s: str) -> str:
    return (
        s.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def safe_media_path(raw_path: str) -> Optional[pathlib.Path]:
    if not raw_path:
        return None
    try:
        p = pathlib.Path(raw_path).resolve()
    except Exception:
        return None
    if not p.is_file():
        return None
    for root in ALLOWED_MEDIA_ROOTS:
        try:
            p.relative_to(root)
            return p
        except ValueError:
            continue
    return None


POST_SHOT_CREATOR = "我拍的口播"


def build_dashboard_summary() -> Dict[str, Any]:
    conn = get_conn()
    base_where = "is_deleted=0 AND status != 'failed' AND creator_name != ? AND platform != '实时新闻'"
    base_params = (POST_SHOT_CREATOR,)
    total = conn.execute(f"SELECT COUNT(*) FROM materials WHERE {base_where}", base_params).fetchone()[0]
    ready = conn.execute(f"SELECT COUNT(*) FROM materials WHERE {base_where} AND status='ready'", base_params).fetchone()[0]
    unread = conn.execute(f"SELECT COUNT(*) FROM materials WHERE {base_where} AND is_read=0", base_params).fetchone()[0]
    viral = conn.execute(f"SELECT COUNT(*) FROM materials WHERE {base_where} AND is_viral=1", base_params).fetchone()[0]
    pending = conn.execute(f"SELECT COUNT(*) FROM materials WHERE {base_where} AND status!='ready'", base_params).fetchone()[0]
    creators_cnt = conn.execute("SELECT COUNT(*) FROM creators WHERE is_system_bucket=0").fetchone()[0]
    creators_total = conn.execute("SELECT COUNT(*) FROM creators").fetchone()[0]
    topics_cnt = conn.execute("SELECT COUNT(*) FROM topics").fetchone()[0]
    dur_sum = conn.execute(f"SELECT COALESCE(SUM(duration_sec), 0) FROM materials WHERE {base_where}", base_params).fetchone()[0] or 0.0
    char_rows = conn.execute(f"SELECT COALESCE(SUM(LENGTH(REPLACE(REPLACE(transcript_text, ' ', ''), '\n', ''))), 0) FROM materials WHERE {base_where}", base_params).fetchone()[0] or 0

    plat_counts_all = {r["platform"]: r["c"] for r in conn.execute(f"SELECT platform, COUNT(*) AS c FROM materials WHERE {base_where} GROUP BY platform", base_params).fetchall()}
    recent_drafts = [dict(r) for r in conn.execute("SELECT id, title, status, word_count, updated_at FROM topics ORDER BY updated_at DESC LIMIT 4").fetchall()]

    # Time range distribution (1, 3, 7, 30 days)
    dist = {}
    for days in (1, 3, 7, 30):
        cutoff = (dt.datetime.now() - dt.timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")
        rows = conn.execute(
            f"SELECT platform, COUNT(*) AS c FROM materials WHERE {base_where} AND COALESCE(NULLIF(published_at,''), created_at) >= ? GROUP BY platform",
            (POST_SHOT_CREATOR, cutoff),
        ).fetchall()
        m = {r["platform"]: r["c"] for r in rows}
        dist[str(days)] = {
            "total": sum(m.values()),
            "items": [{"code": pm["code"], "name": pm["name"], "color": pm["color"], "count": m.get(pm["name"], 0)} for pm in PLATFORM_META],
        }

    # Platform sidebar counts
    platform_sidebar = [
        {"code": pm["code"], "name": pm["name"], "color": pm["color"], "count": plat_counts_all.get(pm["name"], 0)}
        for pm in PLATFORM_META
    ]
    activated = sum(1 for v in plat_counts_all.values() if v > 0)

    conn.close()
    return {
        "total": total,
        "ready": ready,
        "ready_rate": round((ready / total) * 100) if total else 0,
        "unread": unread,
        "viral": viral,
        "pending": pending,
        "creators": creators_cnt,
        "creators_total": creators_total,
        "topics": topics_cnt,
        "asr_hours": round(dur_sum / 3600.0, 2),
        "text_wan_chars": round(char_rows / 10000.0, 2),
        "activated_platforms": activated,
        "platform_sidebar": platform_sidebar,
        "distribution": dist,
        "recent_drafts": recent_drafts,
    }


def make_task_id(prefix: str) -> str:
    raw = f"{prefix}-{dt.datetime.now().timestamp()}-{os.getpid()}"
    return prefix + "-" + hashlib.sha1(raw.encode()).hexdigest()[:10]
