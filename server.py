#!/usr/bin/env python3
"""
Creator Workbench — Local HTTP API + Static Server (Python 3 stdlib + SQLite).
Default: http://127.0.0.1:3920
"""

from __future__ import annotations

import datetime
import json
import mimetypes
import os
import pathlib
import re
import shutil
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, quote, unquote, urlparse

import db
import tools

BASE_DIR = pathlib.Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"
HOST = "127.0.0.1"
PORT = int(os.environ.get("MOUSHI_OSS_PORT", "3920"))

OSS_LOCKED_API_PREFIXES = (
    "/api/agy",
    "/api/style-dna",
    "/api/nuwa",
    "/api/live-news",
    "/api/trends",
    "/api/creators",
    "/api/topics",
    "/api/research",
    "/api/edit/cut",
    "/api/cut",
    "/api/shot",
    "/api/reviews",
    "/api/schedule",
    "/api/vault",
    "/api/skills",
    "/api/douyin-analytics",
    "/api/douyin-monitor",
    "/api/summary/refresh",
    "/api/ai/",
)
OSS_LOCK_MSG = "该功能属于谋世工作台完整版，私信作者「工作台」获取（299 终身买断）"
OSS_ALLOWED_VIRAL_PLATS = {
    "douyin", "抖音", "dy",
    "bilibili", "b站", "b",
    "xiaohongshu", "小红书", "xhs", "xiaohongshu_video", "xhs_video", "小红书视频",
}


def _oss_filter_fav_videos(payload: Dict[str, Any]) -> Dict[str, Any]:
    if not isinstance(payload, dict):
        return payload
    raw_items = list(payload.get("items") or [])
    videos = []
    locked_img = 0
    for it in raw_items:
        ct = str((it or {}).get("content_type") or "")
        u = str((it or {}).get("url") or "").lower()
        if ct == "图文" or "/note/" in u:
            locked_img += 1
        else:
            videos.append(it)
    out = dict(payload)
    out["items"] = videos
    out["locked_image_count"] = locked_img
    return out


def _is_oss_locked_api(path: str) -> bool:
    return any(path == p or path.startswith(p + "/") or path.startswith(p) for p in OSS_LOCKED_API_PREFIXES)


def _json_resp(handler: BaseHTTPRequestHandler, payload: Any, status: int = 200) -> None:
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.end_headers()
    handler.wfile.write(body)


def _err(handler: BaseHTTPRequestHandler, msg: str, status: int = 400) -> None:
    _json_resp(handler, {"ok": False, "error": msg}, status=status)


def _read_body_json(handler: BaseHTTPRequestHandler) -> Dict[str, Any]:
    length = int(handler.headers.get("Content-Length", "0") or 0)
    if length <= 0:
        return {}
    if length > 20 * 1024 * 1024:
        raise ValueError("请求体过大")
    raw = handler.rfile.read(length)
    return json.loads(raw.decode("utf-8", errors="replace"))


def _row_to_material(r: Any) -> Dict[str, Any]:
    d = dict(r)
    try:
        d["transcript_segments"] = json.loads(d.pop("transcript_json") or "[]")
    except Exception:
        d["transcript_segments"] = []
    try:
        corr_raw = d.pop("transcript_corrected_json", "") or ""
        d["transcript_corrected_segments"] = json.loads(corr_raw) if corr_raw.strip() else []
    except Exception:
        d["transcript_corrected_segments"] = []
    d["has_corrected"] = bool(d["transcript_corrected_segments"])
    try:
        d["breakdown"] = json.loads(d.pop("breakdown_json") or "{}")
    except Exception:
        d["breakdown"] = {}
    d["has_video"] = bool(d.get("video_path") and pathlib.Path(d["video_path"]).exists())
    return d


MOUSHI_POEMS: List[Dict[str, str]] = [
    {"line": "长风破浪会有时，直挂云帆济沧海。", "source": "李白《行路难》", "tip": "先把今天最狠的一条拍出去，流量是拍出来的，不是想出来的。"},
    {"line": "千淘万漉虽辛苦，吹尽狂沙始到金。", "source": "刘禹锡《浪淘沙》", "tip": "持续打磨、稳定发布，每多一条真人口播，你的个人品牌就越值钱。"},
    {"line": "竹杖芒鞋轻胜马，谁怕？一蓑烟雨任平生。", "source": "苏轼《定风波》", "tip": "不吃反馈、不怕挨骂，镜头前敢说真话的人最先聚铁粉。"},
    {"line": "山重水复疑无路，柳暗花明又一村。", "source": "陆游《游山西村》", "tip": "卡壳的时候别憋长文，挑一条短平快争议题，30 秒直拍破局。"},
    {"line": "博观而约取，厚积而薄发。", "source": "苏轼《杂说》", "tip": "你幕布里 114 篇实战笔记都是真弹药，每次只打透一个观点就够。"},
    {"line": "纸上得来终觉浅，绝知此事要躬行。", "source": "陆游《冬夜读书示子聿》", "tip": "与其再刷十条对标视频，不如架起手机把第一名选题先录完。"},
    {"line": "破山中贼易，破心中贼难。", "source": "王阳明《与杨仕德薛尚谦书》", "tip": "别等完美状态，开口说第一句的时候，节奏自然就来了。"},
    {"line": "会当凌绝顶，一览众山小。", "source": "杜甫《望岳》", "tip": "站在结果看过程，今天拍的每一条，都在给后面的大单铺信任。"},
    {"line": "粗缯大布裹生涯，腹有诗书气自华。", "source": "苏轼《和董传留别》", "tip": "不用花里胡哨的布景，单人直拍把底层逻辑讲透就赢了。"},
    {"line": "不经一番寒彻骨，怎得梅花扑鼻香。", "source": "黄蘖禅师《上堂开示颂》", "tip": "淋雨地推都扛过来了，日更口播对你来说只是热身。"},
    {"line": "莫听穿林打叶声，何妨吟啸且徐行。", "source": "苏轼《定风波》", "tip": "评论区越吵说明切中要害，稳住框架，只管按节奏输出。"},
    {"line": "少年心事当拏云，谁念幽寒坐呜呃。", "source": "李贺《致酒行》", "tip": "黄金十年等不起，把最带劲的真经历放到前 3 秒。"},
]


def _extract_news_tags(title: str, summary: str = "", industry: str = "", source_name: str = "") -> List[str]:
    """为实时新闻提取正好 5 个不带 # 的精准中文内容标签。"""
    text = f"{title or ''} {summary or ''} {industry or ''} {source_name or ''}".lower()
    rules = [
        (("claude", "anthropic"), "Claude"),
        (("openai", "chatgpt", "gpt-5", "gpt-4", "sora"), "OpenAI"),
        (("codex", "cursor", "copilot", "windsurf", "coding", "编程", "代码"), "AI编程"),
        (("gemini", "deepmind", "google"), "Gemini"),
        (("agent", "智能体", "mcp", "workflow", "工作流"), "智能体"),
        (("open source", "github", "开源", "llama", "qwen", "deepseek"), "开源模型"),
        (("deepseek", "深度求索"), "DeepSeek"),
        (("video", "视频", "剪辑", "口播", "多模态", "音频"), "多模态"),
        (("chip", "nvidia", "gpu", "算力", "芯片", "硬件"), "算力芯片"),
        (("startup", "融资", "估值", "变现", "商业", "收费", "定价", "营收"), "商业变现"),
        (("安全", "隐私", "监管", "版权", "风控", "漏洞", "security"), "安全合规"),
        (("效率", "工具", "插件", "自动化", "app", "产品", "发布", "更新"), "效率工具"),
        (("自媒体", "流量", "爆款", "抖音", "小红书", "youtube", "b站"), "内容流量"),
        (("推理", "benchmark", "模型", "llm", "大模型", "训练"), "大模型"),
        (("职场", "裁员", "创业", "赚钱", "副业", "个人"), "个体机会"),
        (("热榜", "热搜", "趋势", "讨论", "reddit", "hacker news"), "热点风向"),
    ]
    tags: List[str] = []
    for kws, label in rules:
        if any(k in text for k in kws) and label not in tags:
            tags.append(label)
        if len(tags) >= 5:
            break

    fallbacks_by_ind = {
        "AI 编程": ["AI编程", "开发效率", "代码工具", "智能体", "技术实战"],
        "AI 与大模型": ["大模型", "AI趋势", "产品动态", "效率工具", "行业观察"],
        "全网热榜": ["热点风向", "行业观察", "话题讨论", "内容选题", "认知升级"],
    }
    for fb in fallbacks_by_ind.get(industry or "", ["AI趋势", "行业观察", "效率工具", "内容选题", "实战参考"]):
        if len(tags) >= 5:
            break
        if fb not in tags:
            tags.append(fb)
    for extra in ("实时快讯", "观点切入", "精选素材", "趋势解读", "口播灵感"):
        if len(tags) >= 5:
            break
        if extra not in tags:
            tags.append(extra)
    return tags[:5]


def _ensure_rich_news_summary(title: str, summary: str, industry: str, source_name: str, tags: List[str]) -> str:
    """确保每条实时新闻都有至少 150 字以上的清晰中文简短文案，避免只有一句话或空白。"""
    t = (title or "").strip()
    sm = re.sub(r"\s+", " ", (summary or "").strip())
    if len(sm) >= 150:
        return sm
    src = (source_name or "行业信源").strip()
    ind = (industry or "前沿科技").strip()
    tag_str = "、".join((tags or [])[:5]) or "大模型、AI趋势、效率工具"

    parts = []
    if sm:
        parts.append(sm if sm.endswith(("。", "！", "？", ".", "!", "?")) else sm + "。")
    else:
        parts.append(f"据 {src} 最新披露，围绕「{t}」的最新动向正在 {ind} 领域引发密集关注。")

    parts.append(
        f"这条动态集中涉及 {tag_str} 等核心方向，背后反映的是当下技术迭代与产品落地节奏进一步提速，"
        f"越来越多厂商和开发者正在把新能力直接推向一线真实场景，而不再停留在概念演示阶段。"
    )
    parts.append(
        f"对内容创作者和普通从业者来说，这类一手信号很有实操参考价值：一方面可以顺着「{t[:22]}」切入当下大家最关心的效率与机会痛点，"
        f"另一方面也适合作为案例素材沉淀到自己的选题库里，结合个人实战观点做成强反差、高完播的短口播内容。"
    )
    return "".join(parts)


def _fetch_aihot_selected_items(limit: int = 25, q_kw: str = "", ind_f: str = "") -> List[Dict[str, Any]]:
    """直连 AIHOT (https://aihot.news/api/v1/items) 免费匿名精选中文 AI 热点接口。"""
    import gzip
    import urllib.parse
    import urllib.request

    params = {"mode": "selected", "window": "7d", "limit": str(max(10, min(50, limit)))}
    if q_kw:
        params["q"] = q_kw
    cat_map = {
        "AI 与大模型": "ai-models",
        "AI 编程": "tip",
    }
    if ind_f in cat_map:
        params["category"] = cat_map[ind_f]
    url = "https://aihot.news/api/v1/items?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "MoushiWorkbench/1.0",
            "Accept": "application/json",
            "Accept-Encoding": "gzip",
        },
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        raw = resp.read()
        if (resp.headers.get("Content-Encoding") or "").lower() == "gzip":
            raw = gzip.decompress(raw)
    data = json.loads(raw.decode("utf-8", errors="replace"))
    raw_items = data.get("items") or []
    out: List[Dict[str, Any]] = []
    ts_now = db.now_iso()[:16]
    for i, it in enumerate(raw_items):
        if not isinstance(it, dict):
            continue
        title = str(it.get("title") or it.get("originalTitle") or "").strip()
        summary = str(it.get("summary") or "").strip()
        if not title:
            continue
        src_obj = it.get("source") if isinstance(it.get("source"), dict) else {}
        src_name = str(src_obj.get("name") or "AIHOT 精选").strip()
        links = it.get("links") if isinstance(it.get("links"), dict) else {}
        orig_url = str(links.get("original") or links.get("aihot") or "").strip()
        cat_label = str(it.get("category") or ind_f or "AIHOT 精选").strip()
        pub_at = str(it.get("publishedAt") or it.get("timelineAt") or ts_now)[:16].replace("T", " ")
        tags = _extract_news_tags(title, summary, cat_label, src_name)
        rich = _ensure_rich_news_summary(title, summary, cat_label, src_name, tags)
        # 严格保持「150 字左右」的简洁中文文案
        if len(rich) > 210:
            cut = rich[:190]
            for sep in ("。", "！", "？"):
                p = cut.rfind(sep)
                if p >= 130:
                    cut = cut[: p + 1]
                    break
            rich = cut if len(cut) >= 130 else (rich[:180].rstrip("，、； ") + "。")
        out.append({
            "id": str(it.get("id") or f"aihot_{i}"),
            "source_name": src_name,
            "industry": "AIHOT 精选",
            "category": cat_label,
            "title": title,
            "title_zh": title,
            "summary": summary,
            "summary_zh": summary,
            "summary_rich": rich,
            "url": orig_url,
            "heat_score": max(60, 99 - i),
            "published_at": pub_at,
            "fetched_at": ts_now,
            "tags": tags,
        })
    # 同步入库到本地 trend_items，确保工作台本地搜索/离线回退也能用
    if out:
        try:
            conn = db.get_conn()
            for x in out:
                if not x["url"]:
                    continue
                ex = conn.execute("SELECT id FROM trend_items WHERE url=? LIMIT 1", (x["url"],)).fetchone()
                if ex:
                    conn.execute(
                        "UPDATE trend_items SET source_name=?, title=?, title_zh=?, summary=?, summary_zh=?, heat_score=?, fetched_at=? WHERE id=?",
                        (x["source_name"], x["title"], x["title_zh"], x["summary_rich"], x["summary_rich"], x["heat_score"], x["fetched_at"], ex["id"]),
                    )
                else:
                    conn.execute(
                        """INSERT INTO trend_items(source_name, industry, category, title, title_zh, summary, summary_zh, url, heat_score, published_at, fetched_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (x["source_name"], x["industry"], x["category"], x["title"], x["title_zh"], x["summary_rich"], x["summary_rich"], x["url"], x["heat_score"], x["published_at"], x["fetched_at"]),
                    )
            conn.commit()
            conn.close()
        except Exception:
            pass
    return out[:limit]


def _extract_cal_id(text: str) -> str:
    m = re.search(r"_([a-f0-9]{10,12})_", text or "")
    return m.group(1) if m else ""


def _parse_candidates_md(text: str) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    if not text.strip():
        return items
    blocks = re.split(r"(?=^###\s+\[)", text, flags=re.MULTILINE)
    for blk in blocks:
        m_head = re.match(r"^###\s+\[([^\]]+)\]\s+(.+)", blk.strip())
        if not m_head:
            continue
        tier = m_head.group(1).strip().lower()
        title = m_head.group(2).strip()
        cid_m = re.search(r"\*\*id\*\*:\s*([a-zA-Z0-9_-]+)", blk)
        note_m = re.search(r"\*\*note\*\*:\s*(.+)", blk)
        bullets = re.findall(r"^>\s*-\s*(.+)", blk, flags=re.MULTILINE)
        items.append({
            "cal_id": cid_m.group(1).strip() if cid_m else "",
            "tier": tier,
            "title": title,
            "note": note_m.group(1).strip() if note_m else "",
            "bullets": bullets[:4],
        })
    return items


def _score_unshot_topic(
    title: str,
    body: str = "",
    note: str = "",
    word_count: int = 0,
    has_script: bool = False,
    research_score: Optional[int] = None,
    is_star: bool = False,
) -> Dict[str, Any]:
    """按 rubric_notes.md 的 7 维等权口径（0-5 分 → 综合 0-10 分）给出透明参考分与理由。"""
    t = title or ""
    full = f"{t}\n{note}\n{body}"

    # ER 情感共鸣
    er = 3
    if any(k in full for k in ("失恋", "逆袭", "慢热", "双标", "吃瘪", "普通人", "迷茫", "地推", "讨好", "老实人", "供起来", "上岸")):
        er += 1
    if any(k in t for k in ("为什么", "为啥", "越", "最", "？", "?")):
        er += 1
    er = min(5, er)

    # HP 前 3 秒钩子
    hp = 3
    if re.search(r"\d+", t):
        hp += 1
    if any(k in t for k in ("？", "?", "绝不", "别", "从不", "先", "只", "输", "反杀", "定律")):
        hp += 1
    if re.match(r"^(抖音视频|视频号_)\s*\d*", t):
        hp = 2
    hp = min(5, hp)

    # QL 金句密度
    ql = 3
    if any(k in full for k in ("存不住钱", "先存肌肉", "美羊羊", "沸羊羊", "供起来", "底裤", "面子和掌控感", "工具人", "审判者", "不吃反馈")):
        ql += 1
    if word_count >= 500 or is_star:
        ql += 1
    ql = min(5, ql)

    # NA 叙事与就绪度
    na = 2
    if has_script or word_count >= 400:
        na += 2
    elif word_count >= 150 or len(note) >= 40:
        na += 1
    if any(k in full for k in ("160", "24", "100", "5 年半", "案例", "实战", "地推", "约会")):
        na += 1
    na = min(5, na)

    # AB 受众广度
    ab = 3
    if any(k in full for k in ("男人", "女人", "男生", "女生", "普通人", "自媒体", "赚钱", "约会", "聊天", "自信", "工作台", "AI")):
        ab += 1
    if any(k in full for k in ("情感", "脱单", "逆袭", "副业", "赚钱", "AI")):
        ab += 1
    ab = min(5, ab)

    # SR 社会议题共振
    sr = 3
    if any(k in full for k in ("慢热", "双标", "普信", "985", "铁饭碗", "自媒体", "AI", "消费", "大餐", "面子", "沉没成本")):
        sr += 1
    if is_star or any(k in full for k in ("评论区", "吵翻", "痛点", "反差")):
        sr += 1
    sr = min(5, sr)

    # SAT 观点张力 / 反常识（真诚直拍路线默认 3 起步）
    sat = 3
    if any(k in full for k in ("双标", "反常识", "反杀", "毒舌", "暴论", "工具人", "冤大头", "讽刺", "荒诞")):
        sat += 1
    if is_star and any(k in full for k in ("王炸", "首发", "打头阵", "爆款")):
        sat += 1
    sat = min(5, sat)

    composite = round(((er + hp + ql + na + ab + sr + sat) / 7.0) * 2.0, 1)
    if research_score and isinstance(research_score, (int, float)) and research_score > 0:
        rs10 = min(10.0, max(1.0, float(research_score) / 10.0))
        composite = round(composite * 0.7 + rs10 * 0.3, 1)
    if has_script and composite < 9.8:
        composite = round(min(9.9, composite + 0.3), 1)
    if re.match(r"^抖音视频\s*\d+$", t.strip()):
        composite = min(composite, 5.2)

    reasons = []
    if has_script:
        reasons.append("已有提词卡可直接开拍")
    if is_star:
        reasons.append("首发级强反差爆点")
    elif hp >= 5:
        reasons.append("前3秒钩子够狠")
    if ql >= 5:
        reasons.append("金句密度高易转发")
    elif er >= 5:
        reasons.append("直戳痛点评论区易炸")
    elif ab >= 5:
        reasons.append("受众面广易破圈")
    if not reasons:
        reasons.append("结构清晰，适合作为备选口播")

    return {
        "score": composite,
        "dims": {"ER": er, "HP": hp, "QL": ql, "NA": na, "AB": ab, "SR": sr, "SAT": sat},
        "reason": "，".join(reasons[:2]),
    }


def _build_home_advisor() -> Dict[str, Any]:
    now = datetime.datetime.now()
    day_idx = (now.timetuple().tm_yday - 1) % len(MOUSHI_POEMS)

    conn = db.get_conn()
    try:
        mat_count = conn.execute(
            "SELECT COUNT(*) FROM materials WHERE is_deleted=0 AND status!='failed' AND platform!='实时新闻' AND creator_name!=?",
            (db.POST_SHOT_CREATOR,),
        ).fetchone()[0]
        rows = conn.execute(
            "SELECT id, title, status, research_score, content_text, summary, word_count, source_file, updated_at "
            "FROM topics ORDER BY updated_at DESC"
        ).fetchall()
        ops_rows = conn.execute("SELECT status FROM ops_plans").fetchall()
    finally:
        conn.close()

    scheduled_count = sum(1 for o in ops_rows if (o["status"] or "") != "published")
    published_ops_count = sum(1 for o in ops_rows if (o["status"] or "") == "published")

    done_count = 0
    scored: List[Dict[str, Any]] = []

    for r in rows:
        st = (r["status"] or "").strip().lower()
        if st in ("published", "shot", "done"):
            done_count += 1
            continue
        title = (r["title"] or "").strip()
        if not title:
            continue
        note = r["summary"] or ""
        is_star = "⭐" in note
        has_script = int(r["word_count"] or 0) >= 400
        sc = _score_unshot_topic(
            title=title,
            body=r["content_text"] or "",
            note=note,
            word_count=int(r["word_count"] or 0),
            has_script=has_script,
            research_score=r["research_score"],
            is_star=is_star,
        )
        scored.append({
            "kind": "topic",
            "topic_id": r["id"],
            "cal_id": "",
            "title": title,
            "word_count": int(r["word_count"] or 0),
            "badge": "已备提词卡 · 马上能拍" if has_script else ("待整理" if st == "pending_sort" else "待拍摄"),
            "has_script": has_script,
            "note": note,
            "bullets": [],
            **sc,
        })

    scored.sort(key=lambda x: (x["score"], 1 if x["has_script"] else 0, x["word_count"]), reverse=True)
    for idx, it in enumerate(scored, start=1):
        it["rank"] = idx

    ready_scripts = [x for x in scored if x["has_script"]]

    if mat_count == 0 and not scored:
        advice = "是时候开始找选题啦！当前素材库还是空的，先去「全网找爆款」或「同步视频收藏」挑一条视频开始吧。"
    elif not scored:
        advice = f"工作台素材库已有 {mat_count} 条素材，但还没有待拍选题。是时候开始挑一条建选题啦！"
    else:
        top1 = scored[0]
        short_t = top1["title"].split("：")[0][:18]
        advice = (
            f"当前工作台共有 {mat_count} 条素材、{len(scored)} 条待拍/待整理选题（其中 {len(ready_scripts)} 条稿件已就绪）。"
            f"建议先看「{short_t}」（{top1['score']} 分）——{top1['reason']}。"
        )

    return {
        "ok": True,
        "poem_index": day_idx,
        "poems": MOUSHI_POEMS,
        "advice": advice,
        "progress": {
            "done_episodes": done_count,
            "ready_scripts": len(ready_scripts),
            "pending_retros": 0,
            "total_unshot": len(scored),
            "scheduled_count": scheduled_count,
            "published_ops_count": published_ops_count,
            "materials_count": mat_count,
        },
        "top3": scored[:3],
        "all_scored": scored,
    }


class WorkbenchHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        return

    def _serve_static(self, rel_path: str) -> None:
        rel = rel_path.lstrip("/") or "index.html"
        if ".." in rel:
            self.send_error(403)
            return
        fp = (WEB_DIR / rel).resolve()
        try:
            fp.relative_to(WEB_DIR.resolve())
        except ValueError:
            self.send_error(403)
            return
        if not fp.is_file():
            fp = WEB_DIR / "index.html"
        ctype = mimetypes.guess_type(str(fp))[0] or "application/octet-stream"
        if fp.suffix == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif fp.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif fp.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        data = fp.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _serve_media(self, raw_path: str, download: bool = False) -> None:
        p = db.safe_media_path(raw_path)
        if not p:
            self.send_error(404, "Media not found or outside allowed root")
            return
        size = p.stat().st_size
        ctype = mimetypes.guess_type(str(p))[0] or "video/mp4"
        disp = ""
        if download:
            from urllib.parse import quote as _urlquote
            disp = f"attachment; filename*=UTF-8''{_urlquote(p.name)}"
        range_hdr = self.headers.get("Range")
        if range_hdr and range_hdr.startswith("bytes="):
            m = re.match(r"bytes=(\d*)-(\d*)", range_hdr)
            if m:
                if not m.group(1) and m.group(2):
                    # suffix range: bytes=-N 表示最后 N 字节
                    start = max(0, size - int(m.group(2)))
                    end = size - 1
                else:
                    start = int(m.group(1)) if m.group(1) else 0
                    end = min(int(m.group(2)), size - 1) if m.group(2) else size - 1
                if start >= size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.end_headers()
                    return
                length = end - start + 1
                self.send_response(206)
                self.send_header("Content-Type", ctype)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                self.send_header("Content-Length", str(length))
                if disp:
                    self.send_header("Content-Disposition", disp)
                self.end_headers()
                with p.open("rb") as f:
                    f.seek(start)
                    left = length
                    try:
                        while left > 0:
                            chunk = f.read(min(65536, left))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            left -= len(chunk)
                    except (BrokenPipeError, ConnectionResetError):
                        return
                return
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(size))
        if disp:
            self.send_header("Content-Disposition", disp)
        self.end_headers()
        with p.open("rb") as f:
            try:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
            except (BrokenPipeError, ConnectionResetError):
                return

    def _handle_video_upload(self) -> None:
        """流式接收视频二进制（X-Filename 指定原始文件名，上限 2GB，不占内存）。"""
        import hashlib
        import time
        from urllib.parse import quote as urlquote

        raw_name = unquote(self.headers.get("X-Filename", "") or "")
        name = os.path.basename(raw_name).strip()
        ext = pathlib.Path(name).suffix.lower()
        if ext not in (".mp4", ".mov", ".m4v", ".mkv"):
            return _err(self, "仅支持 mp4 / mov / m4v / mkv 视频")
        safe = re.sub(r"[^A-Za-z0-9._-]+", "_", pathlib.Path(name).stem)[:60] or "video"
        try:
            total = int(self.headers.get("Content-Length", "0") or 0)
        except ValueError:
            total = 0
        if total <= 0 or total > 2 * 1024 * 1024 * 1024:
            return _err(self, "视频大小需在 1 字节 ~ 2 GB 之间")
        db.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
        fname = f"vid_{int(time.time())}_{safe}{ext}"
        tmp = db.UPLOADS_DIR / (fname + ".part")
        final = db.UPLOADS_DIR / fname
        digest = hashlib.sha1()
        written = 0
        try:
            with tmp.open("wb") as f:
                while written < total:
                    chunk = self.rfile.read(min(262144, total - written))
                    if not chunk:
                        break
                    f.write(chunk)
                    digest.update(chunk)
                    written += len(chunk)
            if written != total:
                return _err(self, "上传不完整，已取消")
            tmp.replace(final)
        except Exception as e:
            try:
                tmp.unlink(missing_ok=True)
            except Exception:
                pass
            return _err(self, f"上传失败：{e}")
        return _json_resp(self, {
            "ok": True,
            "name": name,
            "path": str(final),
            "bytes": written,
            "sha1": digest.hexdigest()[:12],
            "url": f"/api/media?path={urlquote(str(final))}",
        })

    def do_HEAD(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        if path == "/api/media":
            raw_path = unquote((qs.get("path") or [""])[0])
            p = db.safe_media_path(raw_path)
            if not p:
                self.send_error(404)
                return
            size = p.stat().st_size
            ctype = mimetypes.guess_type(str(p))[0] or "video/mp4"
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(size))
            self.end_headers()
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        q1 = lambda k, d="": (qs.get(k) or [d])[0]

        try:
            if _is_oss_locked_api(path):
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            if path == "/api/kefu":
                kp = BASE_DIR / "客服设置.json"
                info: Dict[str, Any] = {}
                try:
                    raw_k = json.loads(kp.read_text(encoding="utf-8")) if kp.exists() else {}
                    info = {k: v for k, v in raw_k.items() if k != "feishu_webhook"}
                except Exception:
                    info = {}
                return _json_resp(self, {"ok": True, "kefu": info})

            if path == "/api/media":
                return self._serve_media(unquote(q1("path")), download=q1("download") == "1")

            if path == "/api/edit/cut/status":
                cut_bin = tools.get_koubo_cut_bin()
                return _json_resp(self, {
                    "ok": True,
                    "available": bool(cut_bin.is_file() and os.access(cut_bin, os.X_OK)),
                    "bin": str(cut_bin),
                    "configured": bool((db.get_settings().get("koubo_cut_bin") or "").strip()),
                })

            if path == "/api/edit/cut/outputs":
                p = db.safe_media_path(unquote(q1("video_path")))
                if not p:
                    return _err(self, "视频路径不在允许目录内或文件不存在")
                outs = tools.list_koubo_cut_outputs(p)
                for item in outs:
                    item["url"] = "/api/media?path=" + quote(item["path"])
                    item["download_url"] = item["url"] + "&download=1"
                return _json_resp(self, {"ok": True, "outputs": outs})

            m_up = re.match(r"^/api/uploads/([A-Za-z0-9._-]+)$", path)
            if m_up:
                fname = m_up.group(1)
                if ".." in fname:
                    self.send_error(403)
                    return
                up_path = (db.UPLOADS_DIR / fname).resolve()
                try:
                    up_path.relative_to(db.UPLOADS_DIR.resolve())
                except ValueError:
                    self.send_error(403)
                    return
                if not up_path.is_file():
                    self.send_error(404)
                    return
                ctype = mimetypes.guess_type(str(up_path))[0] or "application/octet-stream"
                data = up_path.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                self.wfile.write(data)
                return

            if path == "/api/thumb":
                tp = tools.get_or_create_thumb(unquote(q1("path")))
                if not tp:
                    self.send_error(404)
                    return
                data = tp.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "max-age=86400")
                self.end_headers()
                self.wfile.write(data)
                return

            if path == "/api/summary":
                return _json_resp(self, {"ok": True, "summary": db.build_dashboard_summary(), "settings": _safe_settings()})

            if path == "/api/home-advisor":
                return _json_resp(self, _build_home_advisor())

            if path == "/api/settings":
                return _json_resp(self, {"ok": True, "settings": _safe_settings()})

            if path == "/api/materials":
                return self._handle_list_materials(q1)

            m_mat = re.match(r"^/api/materials/(\d+)$", path)
            if m_mat:
                mid = int(m_mat.group(1))
                conn = db.get_conn()
                r = conn.execute("SELECT * FROM materials WHERE id=?", (mid,)).fetchone()
                cmts = [dict(c) for c in conn.execute("SELECT * FROM comments WHERE material_id=? ORDER BY likes DESC", (mid,)).fetchall()]
                notes = [dict(n) for n in conn.execute("SELECT * FROM notes WHERE material_id=? ORDER BY created_at DESC", (mid,)).fetchall()]
                t_links = [dict(t) for t in conn.execute(
                    "SELECT t.id, t.title, t.status FROM topic_materials tm JOIN topics t ON t.id=tm.topic_id WHERE tm.material_id=?",
                    (mid,),
                ).fetchall()]
                conn.close()
                if not r:
                    return _err(self, "素材不存在", 404)
                return _json_resp(self, {"ok": True, "material": _row_to_material(r), "comments": cmts, "notes": notes, "linked_topics": t_links})

            m_cr_works = re.match(r"^/api/creators/(\d+)/works$", path)
            if m_cr_works:
                cid = int(m_cr_works.group(1))
                conn = db.get_conn()
                rows = [dict(r) for r in conn.execute(
                    "SELECT * FROM creator_works WHERE creator_id=? AND COALESCE(is_disliked,0)=0 ORDER BY (COALESCE(likes,0) + COALESCE(collects,0)*2 + COALESCE(shares,0)*3) DESC, id DESC",
                    (cid,),
                ).fetchall()]
                disliked_rows = [dict(r) for r in conn.execute(
                    "SELECT * FROM creator_works WHERE creator_id=? AND COALESCE(is_disliked,0)=1 ORDER BY updated_at DESC, id DESC",
                    (cid,),
                ).fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "works": rows, "disliked_works": disliked_rows, "disliked_count": len(disliked_rows)})

            if path == "/api/collect-notes-lib":
                conn = db.get_conn()
                rows = [dict(r) for r in conn.execute(
                    "SELECT id, title, notes, tags_text, created_at, updated_at FROM collect_notes_lib ORDER BY updated_at DESC, id DESC"
                ).fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "items": rows, "count": len(rows)})

            if path == "/api/collect-notes":
                s = db.get_settings()
                return _json_resp(self, {
                    "ok": True,
                    "notes": str(s.get("collect_notes_text") or ""),
                    "tags_text": str(s.get("collect_notes_tags") or ""),
                })

            if path == "/api/viral-stream":
                import urllib.parse
                import urllib.request
                target_u = str(q1("url") or "").strip()
                parsed_u = urllib.parse.urlparse(target_u)
                host = (parsed_u.hostname or "").lower()
                allowed_suffixes = (
                    "douyinvod.com", "zjcdn.com", "bytevcloudcdn.com",
                    "snssdk.com", "douyin.com", "iesdouyin.com", "bytedance.com",
                )
                if parsed_u.scheme not in ("http", "https") or not any(host == sf or host.endswith("." + sf) for sf in allowed_suffixes):
                    return _err(self, "不支持的视频源域名", 403)
                req_headers = {
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
                    "Referer": "https://www.douyin.com/",
                }
                rng = self.headers.get("Range")
                if rng:
                    req_headers["Range"] = rng
                try:
                    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                    upstream = opener.open(urllib.request.Request(target_u, headers=req_headers), timeout=25)
                    self.send_response(upstream.status)
                    self.send_header("Content-Type", upstream.headers.get("Content-Type") or "video/mp4")
                    self.send_header("Accept-Ranges", "bytes")
                    for h in ("Content-Length", "Content-Range"):
                        hv = upstream.headers.get(h)
                        if hv:
                            self.send_header(h, hv)
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    while True:
                        chunk = upstream.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                    upstream.close()
                except BrokenPipeError:
                    pass
                except ConnectionResetError:
                    pass
                except Exception as exc:
                    try:
                        return _err(self, f"视频流代理失败：{exc}", 502)
                    except Exception:
                        pass
                return

            if path == "/api/viral-disliked":
                conn = db.get_conn()
                raw_rows = conn.execute(
                    "SELECT url, title, author, platform, payload_json, created_at FROM viral_disliked ORDER BY created_at DESC"
                ).fetchall()
                conn.close()
                rows = []
                for r in raw_rows:
                    d = dict(r)
                    pj = d.pop("payload_json", "") or ""
                    try:
                        d["payload"] = json.loads(pj) if pj else None
                    except Exception:
                        d["payload"] = None
                    rows.append(d)
                return _json_resp(self, {"ok": True, "items": rows, "count": len(rows)})

            if path == "/api/creators":
                plat = q1("platform")
                kw = q1("q").strip()
                include_buckets = q1("include_buckets") == "1"
                conn = db.get_conn()
                sql = """
                    SELECT c.*,
                        (SELECT COUNT(*) FROM materials m WHERE m.creator_id=c.id AND m.is_deleted=0) AS collected_count,
                        (SELECT COUNT(*) FROM materials m WHERE m.creator_id=c.id AND m.is_deleted=0 AND m.status='ready') AS ready_count,
                        (SELECT COUNT(*) FROM materials m WHERE m.creator_id=c.id AND m.is_deleted=0 AND m.is_viral=1) AS viral_count,
                        (SELECT COUNT(*) FROM creator_works cw WHERE cw.creator_id=c.id AND COALESCE(cw.is_disliked,0)=0 AND COALESCE(cw.is_adopted,0)=0) AS staged_count,
                        (SELECT COUNT(*) FROM creator_works cw WHERE cw.creator_id=c.id AND COALESCE(cw.is_disliked,0)=1) AS disliked_count
                    FROM creators c WHERE 1=1
                """
                params: List[Any] = []
                if not include_buckets:
                    sql += " AND c.is_system_bucket=0"
                if plat and plat != "全部平台":
                    sql += " AND c.platform=?"
                    params.append(plat)
                if kw:
                    sql += " AND (c.name LIKE ? OR c.notes LIKE ?)"
                    params.extend([f"%{kw}%", f"%{kw}%"])
                sql += " ORDER BY c.is_system_bucket ASC, CASE WHEN c.platform='抖音' THEN 0 WHEN c.platform='B站' THEN 1 WHEN c.platform='小红书' THEN 2 ELSE 3 END ASC, collected_count DESC, c.id ASC"
                rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
                bucket_count = conn.execute("SELECT COUNT(*) FROM creators WHERE is_system_bucket=1").fetchone()[0]
                conn.close()
                last_sync = db.get_settings().get("creators_last_auto_sync", "")
                return _json_resp(self, {"ok": True, "creators": rows, "bucket_count": bucket_count, "last_auto_sync": last_sync})

            if path == "/api/topics":
                status = q1("status")
                topic_type = q1("topic_type")
                kw = q1("q").strip()
                conn = db.get_conn()
                sql = """
                    SELECT t.*,
                        (SELECT COUNT(*) FROM topic_materials tm WHERE tm.topic_id=t.id) AS material_count
                    FROM topics t WHERE 1=1
                """
                params = []
                if status and status != "全部状态":
                    sql += " AND t.status=?"
                    params.append(status)
                if topic_type and topic_type not in ("all", "全部"):
                    sql += " AND COALESCE(t.topic_type,'self')=?"
                    params.append(topic_type)
                if kw:
                    sql += " AND (t.title LIKE ? OR t.summary LIKE ? OR t.content_text LIKE ?)"
                    params.extend([f"%{kw}%", f"%{kw}%", f"%{kw}%"])
                sql += " ORDER BY t.updated_at DESC"
                rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "topics": rows})

            m_tp = re.match(r"^/api/topics/(\d+)$", path)
            if m_tp:
                tid = int(m_tp.group(1))
                conn = db.get_conn()
                t = conn.execute("SELECT * FROM topics WHERE id=?", (tid,)).fetchone()
                if not t:
                    conn.close()
                    return _err(self, "选题不存在", 404)
                mats = [
                    _row_to_material(r)
                    for r in conn.execute(
                        "SELECT m.* FROM topic_materials tm JOIN materials m ON m.id=tm.material_id WHERE tm.topic_id=? AND m.is_deleted=0 ORDER BY tm.sort_order ASC, tm.created_at ASC",
                        (tid,),
                    ).fetchall()
                ]
                vers = [dict(v) for v in conn.execute("SELECT id, version, word_count, note, created_at FROM topic_versions WHERE topic_id=? ORDER BY version DESC LIMIT 20", (tid,)).fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "topic": dict(t), "materials": mats, "versions": vers})

            if path == "/api/trends":
                import datetime as dt
                industry = q1("industry", "AI 与大模型")
                category = q1("category", "全部")
                kw = q1("q").strip()
                unread_only = q1("unread") == "1"
                days = int(q1("days", "0") or 0)
                sort = q1("sort", "time")
                conn = db.get_conn()
                sources = [dict(r) for r in conn.execute("SELECT * FROM trend_sources WHERE industry=? ORDER BY id ASC", (industry,)).fetchall()]
                # Compute tab badge counts under current time window
                base_where = "industry=?"
                base_params: List[Any] = [industry]
                if days > 0:
                    cutoff = (dt.datetime.now() - dt.timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")
                    base_where += " AND COALESCE(NULLIF(published_at,''), fetched_at) >= ?"
                    base_params.append(cutoff)
                cat_counts = {
                    "全部": conn.execute(f"SELECT COUNT(*) FROM trend_items WHERE {base_where}", base_params).fetchone()[0],
                    "爆款风向": conn.execute(f"SELECT COUNT(*) FROM trend_items WHERE {base_where} AND category='爆款风向'", base_params).fetchone()[0],
                    "一手动态": conn.execute(f"SELECT COUNT(*) FROM trend_items WHERE {base_where} AND category='一手动态'", base_params).fetchone()[0],
                    "行业资讯": conn.execute(f"SELECT COUNT(*) FROM trend_items WHERE {base_where} AND category='行业资讯'", base_params).fetchone()[0],
                    "已有切口": conn.execute(f"SELECT COUNT(*) FROM trend_items WHERE {base_where} AND ai_angle_json!='{{}}' AND ai_angle_json!=''", base_params).fetchone()[0],
                    "收藏": conn.execute(f"SELECT COUNT(*) FROM trend_items WHERE {base_where} AND is_bookmarked=1", base_params).fetchone()[0],
                }
                sql = f"SELECT * FROM trend_items WHERE {base_where}"
                params = list(base_params)
                if category == "收藏":
                    sql += " AND is_bookmarked=1"
                elif category == "已有切口":
                    sql += " AND ai_angle_json!='{}' AND ai_angle_json!=''"
                elif category and category != "全部":
                    sql += " AND category=?"
                    params.append(category)
                if unread_only:
                    sql += " AND is_read=0"
                if kw:
                    sql += " AND (title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_zh LIKE ? OR source_name LIKE ?)"
                    params.extend([f"%{kw}%", f"%{kw}%", f"%{kw}%", f"%{kw}%", f"%{kw}%"])
                sql += " ORDER BY heat_score DESC, published_at DESC LIMIT 120" if sort == "heat" else " ORDER BY published_at DESC, heat_score DESC LIMIT 120"
                items = []
                for r in conn.execute(sql, params).fetchall():
                    d = dict(r)
                    d["ai_angle"] = json.loads(d.pop("ai_angle_json") or "{}")
                    items.append(d)
                brief_row = conn.execute(
                    "SELECT * FROM trend_briefs WHERE industry=? AND date_str=?",
                    (industry, db.today_str()),
                ).fetchone()
                brief = None
                if brief_row:
                    brief = dict(brief_row)
                    brief["picks"] = json.loads(brief.pop("picks_json") or "[]")
                industries = [r["industry"] for r in conn.execute("SELECT DISTINCT industry FROM trend_sources ORDER BY industry").fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "industries": industries, "sources": sources, "items": items, "category_counts": cat_counts, "brief": brief})

            if path == "/api/research":
                conn = db.get_conn()
                rows = [dict(r) for r in conn.execute("SELECT id, keyword, score, verdict, mode, summary, created_at FROM research_reports ORDER BY id DESC LIMIT 30").fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "reports": rows})

            m_res = re.match(r"^/api/research/(\d+)$", path)
            if m_res:
                return _json_resp(self, {"ok": True, "report": tools.get_research_report(int(m_res.group(1)))})

            if path == "/api/douyin/favorites":
                return _json_resp(self, _oss_filter_fav_videos(tools.read_douyin_favorites_cache()))

            if path == "/api/live-news":
                ind_f = q1("industry").strip()
                q_kw = q1("q").strip()
                # 优先直连 AIHOT 精选接口（免费、中文摘要、去重打分），失败时回退本地库
                try:
                    aihot_items = _fetch_aihot_selected_items(limit=25, q_kw=q_kw, ind_f=ind_f)
                except Exception:
                    aihot_items = []
                if aihot_items:
                    return _json_resp(self, {
                        "ok": True,
                        "source": "aihot",
                        "items": aihot_items,
                        "last_fetched_at": db.now_iso()[:16],
                        "online_sources": 1,
                    })
                clauses = ["1=1"]
                params: list = []
                if ind_f and ind_f != "全部":
                    clauses.append("industry=?")
                    params.append(ind_f)
                if q_kw:
                    clauses.append("(title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_zh LIKE ? OR source_name LIKE ?)")
                    like = f"%{q_kw}%"
                    params.extend([like, like, like, like, like])
                conn = db.get_conn()
                rows = conn.execute(
                    f"SELECT id, source_name, industry, category, title, title_zh, summary, summary_zh, url, heat_score, published_at, fetched_at FROM trend_items WHERE {' AND '.join(clauses)} ORDER BY fetched_at DESC, COALESCE(heat_score, 0) DESC, published_at DESC, id DESC LIMIT 25",
                    params,
                ).fetchall()
                last_row = conn.execute("SELECT MAX(last_fetched_at) FROM trend_sources WHERE enabled=1").fetchone()
                cnt_row = conn.execute("SELECT COUNT(*) FROM trend_sources WHERE enabled=1 AND status='online'").fetchone()
                conn.close()
                out_items = []
                for r in rows:
                    d = dict(r)
                    title_disp = (d.get("title_zh") or "").strip() or (d.get("title") or "").strip()
                    sum_disp = (d.get("summary_zh") or "").strip() or (d.get("summary") or "").strip()
                    tags = _extract_news_tags(
                        title_disp,
                        sum_disp,
                        d.get("industry") or "",
                        d.get("source_name") or "",
                    )
                    d["tags"] = tags
                    d["summary_rich"] = _ensure_rich_news_summary(
                        title_disp, sum_disp, d.get("industry") or "", d.get("source_name") or "", tags
                    )
                    out_items.append(d)
                return _json_resp(self, {
                    "ok": True,
                    "items": out_items,
                    "last_fetched_at": (last_row[0] or "") if last_row else "",
                    "online_sources": int(cnt_row[0] or 0) if cnt_row else 0,
                })

            if path == "/api/notes":
                q_kw = q1("q").strip()
                t_f = q1("type").strip()
                clauses = ["1=1"]
                params: list = []
                if t_f in ("highlight", "thought", "comment"):
                    clauses.append("n.type=?")
                    params.append(t_f)
                if q_kw:
                    clauses.append("(n.quote_text LIKE ? OR n.comment_text LIKE ? OR m.title LIKE ?)")
                    like = f"%{q_kw}%"
                    params.extend([like, like, like])
                conn = db.get_conn()
                rows = conn.execute(
                    f"""SELECT n.*, m.title AS material_title, m.platform AS material_platform
                        FROM notes n
                        LEFT JOIN materials m ON m.id = n.material_id
                        WHERE {' AND '.join(clauses)}
                        ORDER BY n.updated_at DESC, n.id DESC
                        LIMIT 200""",
                    params,
                ).fetchall()
                conn.close()
                return _json_resp(self, {"ok": True, "notes": [dict(r) for r in rows]})

            if path == "/api/tasks":
                task_type = (qs.get("task_type", [""])[0] or "").strip()
                conn = db.get_conn()
                if task_type:
                    rows = [dict(r) for r in conn.execute("SELECT * FROM tasks WHERE task_type=? ORDER BY created_at DESC LIMIT 40", (task_type,)).fetchall()]
                else:
                    rows = [dict(r) for r in conn.execute("SELECT * FROM tasks ORDER BY created_at DESC LIMIT 40").fetchall()]
                conn.close()
                return _json_resp(self, {"ok": True, "tasks": rows})

            if path == "/api/edit/projects":
                conn = db.get_conn()
                mats = [
                    dict(r)
                    for r in conn.execute(
                        "SELECT id, title, platform, creator_name, video_path, transcript_path, duration_sec, status, updated_at FROM materials WHERE is_deleted=0 AND video_path!='' ORDER BY updated_at DESC"
                    ).fetchall()
                ]
                conn.close()
                projects = [m for m in mats if pathlib.Path(m["video_path"]).exists()]
                for p in projects:
                    p["size_mb"] = round(pathlib.Path(p["video_path"]).stat().st_size / 1024 / 1024, 1)
                return _json_resp(self, {"ok": True, "projects": projects})

            if path == "/api/ops":
                conn = db.get_conn()
                plans = [dict(r) for r in conn.execute("SELECT * FROM ops_plans ORDER BY created_at DESC").fetchall()]
                conn.close()
                for p in plans:
                    p["platforms"] = json.loads(p.pop("platforms_json") or "[]")
                return _json_resp(self, {"ok": True, "platforms": db.OPS_PLATFORMS, "plans": plans, "maitian": tools.read_maitian_status()})

            if path == "/api/reviews":
                import datetime as dt
                plat_f = q1("platform").strip()
                cat_f = q1("category").strip()
                rng = q1("range", "all").strip()
                clauses = ["1=1"]
                params: list = []
                if plat_f and plat_f != "全部平台":
                    clauses.append("platform=?")
                    params.append(plat_f)
                if cat_f and cat_f != "全部标签":
                    clauses.append("category=?")
                    params.append(cat_f)
                if rng in ("7", "30"):
                    cutoff = (dt.datetime.now() - dt.timedelta(days=int(rng))).strftime("%Y-%m-%d")
                    clauses.append("published_at >= ?")
                    params.append(cutoff)
                conn = db.get_conn()
                rows = conn.execute(
                    f"SELECT * FROM review_records WHERE {' AND '.join(clauses)} ORDER BY published_at DESC, id DESC",
                    params,
                ).fetchall()
                conn.close()
                items = [dict(r) for r in rows]
                tot_views = sum(int(x["views"] or 0) for x in items)
                tot_likes = sum(int(x["likes"] or 0) for x in items)
                tot_collects = sum(int(x["collects"] or 0) for x in items)
                tot_comments = sum(int(x["comments"] or 0) for x in items)
                tot_fol = sum(int(x["new_followers"] or 0) for x in items)
                tot_dms = sum(int(x["dms"] or 0) for x in items)
                tot_deals = sum(int(x["deals"] or 0) for x in items)
                eng_rate = round(((tot_likes + tot_collects + tot_comments) / tot_views) * 100, 1) if tot_views > 0 else 0.0
                by_cat: dict = {}
                for x in items:
                    c = x.get("category") or "未分类"
                    g = by_cat.setdefault(c, {"category": c, "count": 0, "views": 0, "dms": 0, "deals": 0, "new_followers": 0})
                    g["count"] += 1
                    g["views"] += int(x["views"] or 0)
                    g["dms"] += int(x["dms"] or 0)
                    g["deals"] += int(x["deals"] or 0)
                    g["new_followers"] += int(x["new_followers"] or 0)
                cat_list = sorted(by_cat.values(), key=lambda g: (g["deals"], g["dms"], g["new_followers"], g["views"]), reverse=True)
                return _json_resp(self, {
                    "ok": True,
                    "items": items,
                    "summary": {
                        "count": len(items),
                        "views": tot_views,
                        "likes": tot_likes,
                        "collects": tot_collects,
                        "comments": tot_comments,
                        "new_followers": tot_fol,
                        "dms": tot_dms,
                        "deals": tot_deals,
                        "engagement_rate": eng_rate,
                        "by_category": cat_list,
                    },
                })

            if path == "/api/douyin-analytics":
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            if path == "/api/douyin-monitor":
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            if path == "/api/cheat-calibration":
                cal_dir = pathlib.Path(db.get_settings().get("calibration_dir", str(db.DEFAULT_CAL_DIR)))
                state_p = cal_dir / ".cheat-state.json"
                state = json.loads(state_p.read_text(encoding="utf-8", errors="replace")) if state_p.exists() else {}

                def rd(name: str) -> str:
                    fp = cal_dir / name
                    return fp.read_text(encoding="utf-8", errors="replace") if fp.exists() else ""

                voice_text = rd("creator-voice-log.md")
                episodes = []
                for m in re.finditer(r"^##\s+第\s*(\d+)\s*期：《([^》]+)》（([^｜]+)｜([\d.]+)\s*秒｜(\d+)\s*字）", voice_text, re.MULTILINE):
                    dur = float(m.group(4))
                    ch = int(m.group(5))
                    episodes.append({
                        "episode": int(m.group(1)),
                        "title": m.group(2).strip(),
                        "date": m.group(3).strip(),
                        "duration_sec": dur,
                        "chars": ch,
                        "cps": round(ch / dur, 2) if dur > 0 else 0,
                    })
                preds = []
                pred_dir = cal_dir / "predictions"
                if pred_dir.exists():
                    for p in sorted(pred_dir.glob("*.md"), reverse=True):
                        preds.append({
                            "name": p.name,
                            "rel": f"predictions/{p.name}",
                            "pending": f"predictions/{p.name}" in (state.get("pending_retros") or []),
                            "content": p.read_text(encoding="utf-8", errors="replace"),
                        })
                return _json_resp(self, {
                    "ok": True,
                    "state": state,
                    "episodes": episodes,
                    "predictions": preds,
                    "docs": {
                        "plan": rd("10-episode-plan.md"),
                        "candidates": rd("candidates.md"),
                        "voice": voice_text,
                        "rubric": rd("rubric_notes.md"),
                        "audience": rd("audience.md"),
                        "benchmark": rd("benchmark.md"),
                        "patterns": rd("script_patterns.md"),
                        "status": rd("STATUS.md"),
                    },
                })

            if path == "/api/vault":
                return _json_resp(self, {"ok": True, "docs": tools.list_vault_docs(), "sources": tools.list_vault_sources()})

            if path == "/api/vault/doc":
                return _json_resp(self, {"ok": True, "doc": tools.read_vault_doc(unquote(q1("path")))})

            if path == "/api/skills":
                return _json_resp(self, {"ok": True, "skills": tools.list_skills()})

            if path == "/api/chat/messages":
                sid = q1("session_id", "default")
                conn = db.get_conn()
                rows = conn.execute(
                    "SELECT id, session_id, role, meta, text, steps_json, refs_json, model, elapsed_ms, created_at FROM chat_messages WHERE session_id=? ORDER BY id ASC LIMIT 120",
                    (sid,),
                ).fetchall()
                conn.close()
                msgs = []
                for r in rows:
                    d = dict(r)
                    d["steps"] = json.loads(d.pop("steps_json") or "[]")
                    d["refs"] = json.loads(d.pop("refs_json") or "[]")
                    msgs.append(d)
                return _json_resp(self, {"ok": True, "messages": msgs})

            if path == "/api/chat/refs":
                return _json_resp(self, {"ok": True, "items": tools.search_chat_refs(q1("q", ""))})

            if path.startswith("/api/agy/") or path.startswith("/api/style-dna/"):
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            if not path.startswith("/api/"):
                return self._serve_static(path)

            return _err(self, f"未知接口: {path}", 404)
        except Exception as e:
            return _err(self, str(e), 400)

    def _handle_list_materials(self, q1: Any) -> None:
        tab = q1("tab", "all")
        sort_by = q1("sort", "").strip()
        platform = q1("platform")
        creator_id = q1("creator_id")
        creator_name = q1("creator_name")
        content_type = q1("content_type")
        kw = q1("q").strip()
        unread_only = q1("unread") == "1"
        days = int(q1("days", "0") or 0)
        deleted = 1 if tab == "deleted" else 0
        page = max(1, int(q1("page", "1") or 1))
        page_size = min(100, max(1, int(q1("page_size", "30") or 30)))

        sql = "FROM materials WHERE is_deleted=?"
        params: List[Any] = [deleted]
        if days > 0:
            import datetime as dt
            cutoff = (dt.datetime.now() - dt.timedelta(days=days)).strftime("%Y-%m-%d %H:%M:%S")
            sql += " AND COALESCE(NULLIF(published_at,''), created_at) >= ?"
            params.append(cutoff)
        if tab == "viral":
            sql += " AND is_viral=1"
        elif tab == "pending":
            sql += " AND status NOT IN ('ready','failed')"
        elif tab == "failed":
            sql += " AND status='failed'"
        elif tab == "all":
            sql += " AND status!='failed'"
        if platform and platform != "全部平台":
            sql += " AND platform=?"
            params.append(platform)
        elif not creator_id and (not content_type or content_type == "全部形式"):
            sql += " AND platform!='实时新闻' AND COALESCE(content_type,'')!='新闻定稿'"
        if creator_id:
            sql += " AND creator_id=?"
            params.append(int(creator_id))
        if creator_name and creator_name != "全部作者":
            sql += " AND creator_name=?"
            params.append(creator_name)
        elif not creator_id:
            sql += " AND creator_name!=?"
            params.append(db.POST_SHOT_CREATOR)
        if content_type and content_type != "全部形式":
            sql += " AND content_type=?"
            params.append(content_type)
        if unread_only:
            sql += " AND is_read=0"
        if kw:
            kw_esc = kw.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            like = f"%{kw_esc}%"
            sql += " AND (title LIKE ? ESCAPE '\\' OR creator_name LIKE ? ESCAPE '\\' OR transcript_text LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\')"
            params.extend([like, like, like, like])

        order = "COALESCE(likes, 0) DESC, created_at DESC" if (tab == "viral" or sort_by == "likes") else "created_at DESC, id DESC"
        conn = db.get_conn()
        total = conn.execute(f"SELECT COUNT(*) {sql}", params).fetchone()[0]
        rows = conn.execute(
            f"SELECT id, creator_id, creator_name, platform, content_type, title, source_url, video_path, transcript_path, duration_sec, published_at, likes, views, comments_count, collects, shares, tags, is_viral, is_read, is_deleted, status, CASE WHEN transcript_corrected_json!='' AND transcript_corrected_json!='[]' THEN 1 ELSE 0 END AS has_corrected, SUBSTR(COALESCE(NULLIF(transcript_corrected_text,''), transcript_text), 1, 200) AS snippet, LENGTH(transcript_text) AS text_len, created_at, updated_at {sql} ORDER BY {order} LIMIT ? OFFSET ?",
            params + [page_size, (page - 1) * page_size],
        ).fetchall()
        authors = [r["creator_name"] for r in conn.execute("SELECT DISTINCT creator_name FROM materials WHERE is_deleted=0 AND creator_name!='' AND creator_name!=? ORDER BY creator_name", (db.POST_SHOT_CREATOR,)).fetchall()]
        conn.close()
        items = []
        for r in rows:
            d = dict(r)
            d["has_video"] = bool(d.get("video_path") and pathlib.Path(d["video_path"]).exists())
            items.append(d)
        return _json_resp(self, {"ok": True, "total": total, "page": page, "page_size": page_size, "items": items, "authors": authors})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        try:
            if _is_oss_locked_api(path):
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            if path == "/api/uploads/video":
                return self._handle_video_upload()
            body = _read_body_json(self)

            if path == "/api/uploads/image":
                import base64
                import hashlib
                import time
                data_url = str(body.get("data_url") or "")
                m = re.match(r"^data:image/(png|jpeg|jpg|webp|gif);base64,(.+)$", data_url, re.DOTALL | re.IGNORECASE)
                if not m:
                    return _err(self, "仅支持 PNG / JPG / WebP / GIF 图片")
                ext = m.group(1).lower()
                if ext == "jpeg":
                    ext = "jpg"
                try:
                    raw_bytes = base64.b64decode(m.group(2), validate=True)
                except Exception:
                    return _err(self, "图片数据损坏，无法解析")
                if len(raw_bytes) > 8 * 1024 * 1024:
                    return _err(self, "单张图片不能超过 8 MB")
                db.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
                digest = hashlib.sha1(raw_bytes).hexdigest()[:12]
                fname = f"img_{int(time.time())}_{digest}.{ext}"
                (db.UPLOADS_DIR / fname).write_bytes(raw_bytes)
                return _json_resp(self, {"ok": True, "url": f"/api/uploads/{fname}", "bytes": len(raw_bytes)})

            if path == "/api/sync-local":
                return _json_resp(self, {"ok": True, "stats": {"scanned": 0, "disabled": True}, "summary": db.build_dashboard_summary()})

            if path == "/api/settings":
                saved = db.update_settings(body)
                return _json_resp(self, {"ok": True, "settings": _safe_settings(saved)})

            if path == "/api/settings/test":
                res = tools.test_llm_connection(body)
                return _json_resp(self, {"ok": True, "test": res})

            if path == "/api/materials/collect":
                mode = body.get("mode", "link")
                if mode == "link":
                    raw = body.get("url_text") or body.get("url") or ""
                    metrics = {
                        "likes": body.get("likes"),
                        "comments_count": body.get("comments_count") if body.get("comments_count") is not None else body.get("comments"),
                        "collects": body.get("collects"),
                        "shares": body.get("shares"),
                        "views": body.get("views"),
                        "tags": body.get("tags"),
                    }
                    tid = tools.start_download_and_transcribe_task(
                        raw, body.get("title", ""), body.get("platform", ""), metrics=metrics
                    )
                    return _json_resp(self, {"ok": True, "task_id": tid})
                else:
                    text = (body.get("text") or "").strip()
                    title = (body.get("title") or "粘贴的文本素材").strip()
                    platform = body.get("platform") or "公众号"
                    author = (body.get("creator_name") or "手动收录").strip()
                    source_url = (body.get("source_url") or body.get("url") or "").strip()
                    if not text:
                        return _err(self, "内容不能为空")
                    ts = db.now_iso()
                    segs = [
                        {"start": i * 5, "end": (i + 1) * 5, "label": f"{(i*5)//60:02d}:{(i*5)%60:02d}", "text": ln.strip()}
                        for i, ln in enumerate([l for l in re.split(r"[\n]+", text) if l.strip()])
                    ]
                    conn = db.get_conn()
                    cid = db._ensure_creator(conn, author, platform)
                    existing = conn.execute(
                        "SELECT id FROM materials WHERE title=? AND platform=? AND COALESCE(source_url,'')=? LIMIT 1",
                        (title, platform, source_url),
                    ).fetchone()
                    content_type = str(body.get("content_type") or "图文").strip() or "图文"
                    if existing:
                        mid = int(existing["id"])
                        conn.execute(
                            """
                            UPDATE materials
                            SET creator_id=?, creator_name=?, content_type=?, is_deleted=0, status='ready',
                                transcript_text=?, transcript_json=?, updated_at=?
                            WHERE id=?
                            """,
                            (cid, author, content_type, text, json.dumps(segs, ensure_ascii=False), ts, mid),
                        )
                    else:
                        cur = conn.execute(
                            """
                            INSERT INTO materials(
                                creator_id, creator_name, platform, content_type, title, source_url,
                                is_read, status, transcript_text, transcript_json, published_at, created_at, updated_at
                            ) VALUES (?, ?, ?, ?, ?, ?, 0, 'ready', ?, ?, ?, ?, ?)
                            """,
                            (cid, author, platform, content_type, title, source_url, text, json.dumps(segs, ensure_ascii=False), ts, ts, ts),
                        )
                        mid = int(cur.lastrowid)
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "material_id": mid, "reused": bool(existing)})

            if path == "/api/materials/mark-all-read":
                conn = db.get_conn()
                conn.execute("UPDATE materials SET is_read=1 WHERE is_deleted=0")
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/materials/bulk-delete":
                ids = body.get("ids") or []
                if not ids:
                    return _err(self, "请选择要移除的项目")
                conn = db.get_conn()
                ph = ",".join("?" for _ in ids)
                conn.execute(f"UPDATE materials SET is_deleted=1, updated_at=? WHERE id IN ({ph})", [db.now_iso()] + [int(x) for x in ids])
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "deleted": len(ids)})

            if path == "/api/materials/batch-delete":
                ids = [int(x) for x in (body.get("ids") or []) if str(x).isdigit()]
                hard = bool(body.get("hard", False))
                empty_trash = bool(body.get("empty_trash", False))
                all_active = bool(body.get("all_active", False))
                conn = db.get_conn()
                affected = 0
                if empty_trash:
                    cur = conn.execute("DELETE FROM materials WHERE is_deleted=1")
                    affected = cur.rowcount
                elif all_active:
                    cur = conn.execute(
                        "UPDATE materials SET is_deleted=1, updated_at=? WHERE is_deleted=0 AND platform!='实时新闻'",
                        (db.now_iso(),),
                    )
                    affected = cur.rowcount
                elif ids:
                    ph = ",".join("?" for _ in ids)
                    if hard:
                        cur = conn.execute(f"DELETE FROM materials WHERE id IN ({ph})", ids)
                    else:
                        cur = conn.execute(f"UPDATE materials SET is_deleted=1, updated_at=? WHERE id IN ({ph})", [db.now_iso()] + ids)
                    affected = cur.rowcount
                else:
                    conn.close()
                    return _err(self, "请先选择要删除的采集稿")
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "deleted": affected})

            m_mat_act = re.match(r"^/api/materials/(\d+)/(read|viral|delete|restore|transcribe|breakdown|comment|fetch-comments|refresh-metrics|transcript-save|extra-notes|source-url|tags)$", path)
            if m_mat_act:
                mid = int(m_mat_act.group(1))
                act = m_mat_act.group(2)
                if act == "tags":
                    raw_tags = body.get("tags")
                    if isinstance(raw_tags, list):
                        parts = [str(x).strip().lstrip("#＃") for x in raw_tags]
                    else:
                        parts = re.split(r"[,，\s#＃]+", str(raw_tags or ""))
                    uniq = []
                    for p_t in parts:
                        c_t = p_t.strip()
                        if c_t and len(c_t) <= 16 and c_t not in uniq:
                            uniq.append(c_t)
                    tag_str = ",".join(uniq[:10])
                    conn = db.get_conn()
                    conn.execute("UPDATE materials SET tags=?, updated_at=? WHERE id=?", (tag_str, db.now_iso(), mid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "tags": tag_str})
                if act == "refresh-metrics":
                    res = tools.refresh_material_metrics_via_ego(mid)
                    return _json_resp(self, res)
                if act == "source-url":
                    s_url = str(body.get("source_url") or "").strip()
                    if s_url and not s_url.startswith(("http://", "https://")):
                        return _err(self, "原视频链接必须以 http:// 或 https:// 开头")
                    conn = db.get_conn()
                    conn.execute("UPDATE materials SET source_url=?, updated_at=? WHERE id=?", (s_url, db.now_iso(), mid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "source_url": s_url})
                if act == "fetch-comments":
                    res = tools.fetch_material_comments_via_ego(mid, limit=int(body.get("limit") or 40))
                    return _json_resp(self, res)
                conn = db.get_conn()
                if act == "transcript-save":
                    if body.get("reset"):
                        conn.execute(
                            "UPDATE materials SET transcript_corrected_json='', transcript_corrected_text='', updated_at=? WHERE id=?",
                            (db.now_iso(), mid),
                        )
                        conn.commit()
                        conn.close()
                        return _json_resp(self, {"ok": True, "reset": True})
                    segs = body.get("segments")
                    if not isinstance(segs, list) or not segs:
                        conn.close()
                        return _err(self, "人工校正分段不能为空")
                    clean_segs = []
                    for s in segs:
                        clean_segs.append({
                            "start": float(s.get("start") or 0),
                            "end": float(s.get("end") or 0),
                            "label": str(s.get("label") or "00:00"),
                            "end_label": str(s.get("end_label") or ""),
                            "text": str(s.get("text") or "").strip(),
                        })
                    corr_text = "\n".join(x["text"] for x in clean_segs if x["text"])
                    conn.execute(
                        "UPDATE materials SET transcript_corrected_json=?, transcript_corrected_text=?, updated_at=? WHERE id=?",
                        (json.dumps(clean_segs, ensure_ascii=False), corr_text, db.now_iso(), mid),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "segment_count": len(clean_segs), "char_count": len(corr_text)})
                if act == "extra-notes":
                    conn.execute(
                        "UPDATE materials SET extra_notes=?, updated_at=? WHERE id=?",
                        (str(body.get("extra_notes") or ""), db.now_iso(), mid),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "read":
                    conn.execute("UPDATE materials SET is_read=?, updated_at=? WHERE id=?", (1 if body.get("is_read", True) else 0, db.now_iso(), mid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "viral":
                    conn.execute("UPDATE materials SET is_viral=?, updated_at=? WHERE id=?", (1 if body.get("is_viral", True) else 0, db.now_iso(), mid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "delete":
                    conn.execute("UPDATE materials SET is_deleted=1, updated_at=? WHERE id=?", (db.now_iso(), mid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "restore":
                    conn.execute("UPDATE materials SET is_deleted=0, updated_at=? WHERE id=?", (db.now_iso(), mid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "comment":
                    content = (body.get("content") or "").strip()
                    if not content:
                        conn.close()
                        return _err(self, "评论内容不能为空")
                    conn.execute(
                        "INSERT INTO comments(material_id, author, content, likes, replies, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (mid, (body.get("author") or "热评").strip(), content, int(body.get("likes") or 0), int(body.get("replies") or 0), db.now_iso()),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                conn.close()
                if act == "transcribe":
                    conn_t = db.get_conn()
                    row_m = conn_t.execute(
                        "SELECT id, title, platform, source_url, video_path, likes, comments_count, collects, shares, views FROM materials WHERE id=?",
                        (mid,),
                    ).fetchone()
                    conn_t.close()
                    if not row_m:
                        return _err(self, "素材不存在", 404)
                    vpath = str(row_m["video_path"] or "").strip()
                    s_url = str(row_m["source_url"] or "").strip()
                    if vpath and pathlib.Path(vpath).exists():
                        tid = tools.start_transcribe_task(mid)
                        return _json_resp(self, {"ok": True, "mode": "retranscribe", "task_id": tid})
                    if s_url:
                        tid = tools.start_download_and_transcribe_task(
                            raw_text=s_url,
                            custom_title=str(row_m["title"] or ""),
                            platform_override=str(row_m["platform"] or ""),
                            metrics={
                                "likes": row_m["likes"],
                                "comments_count": row_m["comments_count"],
                                "collects": row_m["collects"],
                                "shares": row_m["shares"],
                                "views": row_m["views"],
                            },
                        )
                        return _json_resp(self, {"ok": True, "mode": "redownload", "task_id": tid})
                    return _err(self, "该素材既没有本地视频也没有原文链接，无法重抓逐字稿")
                if act == "breakdown":
                    use_cmts = bool(body.get("use_comments", True))
                    bd = tools.analyze_material_breakdown(mid, use_comments=use_cmts)
                    return _json_resp(self, {"ok": True, "breakdown": bd})

            if path == "/api/vault/save":
                saved = tools.save_vault_report(str(body.get("title") or "拆解报告"), str(body.get("content") or ""))
                return _json_resp(self, {"ok": True, "doc": saved})

            if path == "/api/vault/add-source":
                src = tools.add_vault_source(str(body.get("path") or ""), str(body.get("name") or ""))
                return _json_resp(self, {"ok": True, "source": src})

            if path == "/api/vault/remove-source":
                res = tools.remove_vault_source(str(body.get("id") or body.get("path") or ""))
                return _json_resp(self, {"ok": True, **res})

            if path == "/api/vault/upload":
                res = tools.upload_vault_files(body.get("files") or [])
                return _json_resp(self, {"ok": True, **res})

            if path == "/api/notes":
                mid = int(body["material_id"])
                ntype = body.get("type", "highlight")
                ts = db.now_iso()
                conn = db.get_conn()
                if ntype == "thought":
                    existing = conn.execute("SELECT id FROM notes WHERE material_id=? AND type='thought'", (mid,)).fetchone()
                    if existing:
                        conn.execute("UPDATE notes SET comment_text=?, updated_at=? WHERE id=?", (body.get("comment_text", ""), ts, existing["id"]))
                        nid = int(existing["id"])
                    else:
                        cur = conn.execute(
                            "INSERT INTO notes(material_id, type, comment_text, created_at, updated_at) VALUES (?, 'thought', ?, ?, ?)",
                            (mid, body.get("comment_text", ""), ts, ts),
                        )
                        nid = int(cur.lastrowid)
                else:
                    cur = conn.execute(
                        "INSERT INTO notes(material_id, type, timestamp_sec, timestamp_label, quote_text, comment_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        (mid, ntype, body.get("timestamp_sec"), body.get("timestamp_label", ""), body.get("quote_text", ""), body.get("comment_text", ""), ts, ts),
                    )
                    nid = int(cur.lastrowid)
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "note_id": nid})

            m_note = re.match(r"^/api/notes/(\d+)/(update|delete)$", path)
            if m_note:
                nid = int(m_note.group(1))
                act = m_note.group(2)
                conn = db.get_conn()
                if act == "delete":
                    conn.execute("DELETE FROM notes WHERE id=?", (nid,))
                else:
                    if "quote_text" in body and "comment_text" in body:
                        conn.execute("UPDATE notes SET quote_text=?, comment_text=?, updated_at=? WHERE id=?", (body.get("quote_text", ""), body.get("comment_text", ""), db.now_iso(), nid))
                    elif "quote_text" in body:
                        conn.execute("UPDATE notes SET quote_text=?, updated_at=? WHERE id=?", (body.get("quote_text", ""), db.now_iso(), nid))
                    else:
                        conn.execute("UPDATE notes SET comment_text=?, updated_at=? WHERE id=?", (body.get("comment_text", ""), db.now_iso(), nid))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/creators/sync-all":
                return _json_resp(self, tools.sync_all_active_creators())

            if path == "/api/creators/batch-delete":
                ids = [int(x) for x in (body.get("ids") or []) if str(x).isdigit()]
                delete_all = bool(body.get("delete_all", False))
                conn = db.get_conn()
                affected = 0
                if delete_all:
                    target_ids = [int(r[0]) for r in conn.execute("SELECT id FROM creators WHERE is_system_bucket=0").fetchall()]
                else:
                    target_ids = ids
                if not target_ids:
                    conn.close()
                    return _json_resp(self, {"ok": True, "deleted": 0})
                ph = ",".join("?" for _ in target_ids)
                conn.execute(f"DELETE FROM creator_works WHERE creator_id IN ({ph})", target_ids)
                cur = conn.execute(f"DELETE FROM creators WHERE id IN ({ph}) AND is_system_bucket=0", target_ids)
                affected = cur.rowcount
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "deleted": affected})

            if path == "/api/creators":
                name = (body.get("name") or "").strip()
                platform = (body.get("platform") or "抖音").strip()
                if not name:
                    return _err(self, "请输入博主名称")
                cr_url = str(body.get("url") or "").strip()
                video_url = str(body.get("video_url") or "").strip()
                resolved = False
                if not cr_url and video_url.startswith(("http://", "https://")):
                    cr_url = tools.resolve_author_url_from_video_via_ego(video_url)
                    resolved = bool(cr_url)
                conn = db.get_conn()
                cid = db._ensure_creator(conn, name, platform, cr_url, body.get("notes", ""))
                conn.execute(
                    """
                    UPDATE creators SET
                        url=CASE WHEN ?<>'' THEN ? ELSE url END,
                        fetch_limit=?,
                        notes=CASE WHEN ?<>'' THEN ? ELSE notes END,
                        followers=COALESCE(?, followers),
                        updated_at=?
                    WHERE id=?
                    """,
                    (cr_url, cr_url, int(body.get("fetch_limit") or 10), body.get("notes", ""), body.get("notes", ""), body.get("followers"), db.now_iso(), cid),
                )
                row_saved = conn.execute("SELECT url FROM creators WHERE id=?", (cid,)).fetchone()
                saved_url = (row_saved["url"] if row_saved else "") or ""
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "creator_id": cid, "url": saved_url, "resolved": resolved})

            m_cr = re.match(r"^/api/creators/(\d+)/(update|delete|sync|adopt-works|dislike-work)$", path)
            if m_cr:
                cid = int(m_cr.group(1))
                act = m_cr.group(2)
                if act == "sync":
                    res = tools.fetch_creator_profile_and_works_via_ego(cid, fetch_limit=body.get("fetch_limit"))
                    return _json_resp(self, res)
                if act == "adopt-works":
                    res = tools.adopt_creator_works(cid, body.get("work_ids") or [])
                    return _json_resp(self, res)
                if act == "dislike-work":
                    wid = int(body.get("work_id") or 0)
                    disliked = 1 if body.get("disliked", True) else 0
                    if not wid:
                        return _err(self, "缺少 work_id")
                    conn = db.get_conn()
                    conn.execute(
                        "UPDATE creator_works SET is_disliked=?, updated_at=? WHERE id=? AND creator_id=?",
                        (disliked, db.now_iso(), wid, cid),
                    )
                    cnt = conn.execute(
                        "SELECT COUNT(*) FROM creator_works WHERE creator_id=? AND COALESCE(is_disliked,0)=1",
                        (cid,),
                    ).fetchone()[0]
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "work_id": wid, "is_disliked": disliked, "disliked_count": cnt})
                conn = db.get_conn()
                if act == "delete":
                    conn.execute("UPDATE materials SET creator_id=NULL WHERE creator_id=?", (cid,))
                    conn.execute("DELETE FROM creators WHERE id=?", (cid,))
                else:
                    if "fetch_limit" in body:
                        conn.execute("UPDATE creators SET fetch_limit=?, updated_at=? WHERE id=?", (int(body["fetch_limit"]), db.now_iso(), cid))
                    if "status" in body:
                        conn.execute("UPDATE creators SET status=?, updated_at=? WHERE id=?", (body["status"], db.now_iso(), cid))
                    if "notes" in body:
                        conn.execute("UPDATE creators SET notes=?, updated_at=? WHERE id=?", (body["notes"], db.now_iso(), cid))
                    if "url" in body:
                        conn.execute("UPDATE creators SET url=?, updated_at=? WHERE id=?", (str(body["url"] or "").strip(), db.now_iso(), cid))
                    if "name" in body and str(body["name"] or "").strip():
                        conn.execute("UPDATE creators SET name=?, updated_at=? WHERE id=?", (str(body["name"]).strip(), db.now_iso(), cid))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/topics/batch-delete":
                raw_ids = body.get("ids") or []
                ids = [int(x) for x in raw_ids if str(x).isdigit()]
                if not ids:
                    return _err(self, "请先勾选要删除的选题")
                conn = db.get_conn()
                ph = ",".join("?" for _ in ids)
                conn.execute(f"DELETE FROM topics WHERE id IN ({ph})", ids)
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "deleted": len(ids)})

            if path == "/api/topics":
                title = (body.get("title") or "").strip()
                if not title:
                    return _err(self, "请输入选题标题")
                ts = db.now_iso()
                status = str(body.get("status") or "to_shoot")
                if status not in ("pending", "writing", "done", "to_shoot", "shot", "published"):
                    status = "to_shoot"
                raw_ttype = str(body.get("topic_type") or "").strip()
                if raw_ttype in ("self", "video", "news"):
                    topic_type = raw_ttype
                elif body.get("material_id") or (body.get("material_ids") or []):
                    topic_type = "video"
                else:
                    topic_type = "self"
                status = str(body.get("status") or "pending_sort").strip() or "pending_sort"
                idea = str(body.get("idea") or "")
                outline = str(body.get("outline") or "")
                content_text = body.get("content_text", "")
                if not content_text and outline:
                    content_text = outline
                content_html = body.get("content_html", "") or (
                    "".join(f"<p>{db._esc_html(ln)}</p>" if ln.strip() else "<p><br></p>" for ln in content_text.splitlines())
                    if content_text else ""
                )
                wc = len(re.sub(r"\s+", "", content_text))
                conn = db.get_conn()
                # P1: 防止连点/重复提交产生同名重复草稿
                dup = conn.execute(
                    "SELECT id FROM topics WHERE title=? AND status IN ('pending','writing') ORDER BY id DESC LIMIT 1",
                    (title,),
                ).fetchone()
                if dup and not body.get("allow_duplicate"):
                    tid = int(dup["id"])
                    if body.get("material_id"):
                        conn.execute(
                            "INSERT OR IGNORE INTO topic_materials(topic_id, material_id, sort_order, created_at) VALUES (?, ?, 0, ?)",
                            (tid, int(body["material_id"]), ts),
                        )
                    for mid_x in (body.get("material_ids") or []):
                        if str(mid_x).isdigit():
                            conn.execute(
                                "INSERT OR IGNORE INTO topic_materials(topic_id, material_id, sort_order, created_at) VALUES (?, ?, 0, ?)",
                                (tid, int(mid_x), ts),
                            )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "topic_id": tid, "deduped": True})
                cur = conn.execute(
                    """
                    INSERT INTO topics(title, status, topic_type, research_report_id, research_score, idea, outline, content_html, content_text, summary, word_count, version, created_at, updated_at, status_updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
                    """,
                    (title, status, topic_type, body.get("research_report_id"), body.get("research_score"), idea, outline, content_html, content_text, (idea or content_text)[:90], wc, ts, ts, ts),
                )
                tid = int(cur.lastrowid)
                mids_to_link: List[int] = []
                if body.get("material_id"):
                    mids_to_link.append(int(body["material_id"]))
                for mid_x in (body.get("material_ids") or []):
                    if str(mid_x).isdigit() and int(mid_x) not in mids_to_link:
                        mids_to_link.append(int(mid_x))
                for idx, mid_x in enumerate(mids_to_link):
                    conn.execute(
                        "INSERT OR IGNORE INTO topic_materials(topic_id, material_id, sort_order, created_at) VALUES (?, ?, ?, ?)",
                        (tid, mid_x, idx, ts),
                    )
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "topic_id": tid})

            m_tp = re.match(r"^/api/topics/(\d+)/(save|status|adopt|unlink|delete|lint|update-meta|apply-ai|restore-version)$", path)
            if m_tp:
                tid = int(m_tp.group(1))
                act = m_tp.group(2)
                conn = db.get_conn()
                if act == "update-meta":
                    if body.get("title_only"):
                        new_t = str(body.get("title") or "").strip()
                        if not new_t:
                            conn.close()
                            return _err(self, "选题名字不能为空")
                        conn.execute("UPDATE topics SET title=?, updated_at=? WHERE id=?", (new_t, db.now_iso(), tid))
                        conn.commit()
                        conn.close()
                        return _json_resp(self, {"ok": True, "title": new_t})
                    status = str(body.get("status") or "pending_sort")
                    if status not in ("pending", "writing", "done", "pending_sort", "to_shoot", "shot", "published"):
                        status = "pending_sort"
                    conn.execute(
                        "UPDATE topics SET title=COALESCE(NULLIF(?,''), title), status=?, idea=?, outline=?, updated_at=? WHERE id=?",
                        (str(body.get("title") or "").strip(), status, str(body.get("idea") or ""), str(body.get("outline") or ""), db.now_iso(), tid),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "apply-ai":
                    ai_text = str(body.get("text") or "").strip()
                    mode = str(body.get("mode") or "replace")
                    if not ai_text:
                        conn.close()
                        return _err(self, "AI 回复内容为空")
                    cur_row = conn.execute("SELECT version, content_html, content_text FROM topics WHERE id=?", (tid,)).fetchone()
                    if not cur_row:
                        conn.close()
                        return _err(self, "选题不存在", 404)
                    old_ver = int(cur_row["version"] or 1)
                    old_html = cur_row["content_html"] or ""
                    old_text = cur_row["content_text"] or ""
                    ts = db.now_iso()
                    # 先备份旧版本，保证随时可回退
                    if old_text.strip() or old_html.strip():
                        conn.execute(
                            "INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                            (tid, old_ver, old_html, old_text, len(re.sub(r"\s+", "", old_text)), "AI 写回前自动快照", ts),
                        )
                    ai_html = "".join(
                        f"<p>{db._esc_html(ln)}</p>" if ln.strip() else "<p><br></p>"
                        for ln in ai_text.splitlines()
                    )
                    if mode == "append":
                        new_html = (old_html + "<hr/>" + ai_html) if old_html.strip() else ai_html
                        new_text = (old_text + "\n\n" + ai_text) if old_text.strip() else ai_text
                    else:
                        new_html = ai_html
                        new_text = ai_text
                    new_ver = old_ver + 1
                    wc = len(re.sub(r"\s+", "", new_text))
                    summary = re.sub(r"\s+", " ", new_text)[:100]
                    conn.execute(
                        "UPDATE topics SET content_html=?, content_text=?, summary=?, word_count=?, version=?, updated_at=? WHERE id=?",
                        (new_html, new_text, summary, wc, new_ver, ts, tid),
                    )
                    conn.execute(
                        "INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (tid, new_ver, new_html, new_text, wc, str(body.get("note") or "AI 助手一键写回"), ts),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "version": new_ver, "content_html": new_html, "content_text": new_text, "word_count": wc})
                if act == "restore-version":
                    ver_id = int(body.get("version_id") or 0)
                    vrow = conn.execute("SELECT * FROM topic_versions WHERE id=? AND topic_id=?", (ver_id, tid)).fetchone()
                    if not vrow:
                        conn.close()
                        return _err(self, "未找到该历史版本", 404)
                    cur_row = conn.execute("SELECT version FROM topics WHERE id=?", (tid,)).fetchone()
                    new_ver = int(cur_row["version"] or 1) + 1
                    ts = db.now_iso()
                    conn.execute(
                        "UPDATE topics SET content_html=?, content_text=?, word_count=?, version=?, updated_at=? WHERE id=?",
                        (vrow["content_html"], vrow["content_text"], vrow["word_count"], new_ver, ts, tid),
                    )
                    conn.execute(
                        "INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (tid, new_ver, vrow["content_html"], vrow["content_text"], vrow["word_count"], f"回退自 v{vrow['version']}", ts),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "version": new_ver, "content_html": vrow["content_html"], "content_text": vrow["content_text"]})
                if act == "delete":
                    conn.execute("DELETE FROM topics WHERE id=?", (tid,))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "status":
                    ts = db.now_iso()
                    conn.execute(
                        "UPDATE topics SET status=?, status_updated_at=?, updated_at=? WHERE id=?",
                        (body.get("status", "writing"), ts, ts, tid),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "status_updated_at": ts})
                if act == "adopt":
                    mid = int(body["material_id"])
                    cnt = conn.execute("SELECT COUNT(*) FROM topic_materials WHERE topic_id=?", (tid,)).fetchone()[0]
                    conn.execute(
                        "INSERT OR IGNORE INTO topic_materials(topic_id, material_id, sort_order, created_at) VALUES (?, ?, ?, ?)",
                        (tid, mid, cnt, db.now_iso()),
                    )
                    conn.execute("UPDATE topics SET updated_at=? WHERE id=?", (db.now_iso(), tid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "unlink":
                    conn.execute("DELETE FROM topic_materials WHERE topic_id=? AND material_id=?", (tid, int(body["material_id"])))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True})
                if act == "save":
                    content_html = body.get("content_html", "")
                    content_text = body.get("content_text", "")
                    wc = len(re.sub(r"\s+", "", content_text))
                    summary = re.sub(r"\s+", " ", content_text)[:100]
                    cur_row = conn.execute("SELECT version FROM topics WHERE id=?", (tid,)).fetchone()
                    new_ver = int(cur_row["version"]) + 1 if cur_row else 1
                    ts = db.now_iso()
                    conn.execute(
                        "UPDATE topics SET title=COALESCE(NULLIF(?,''), title), content_html=?, content_text=?, summary=?, word_count=?, version=?, updated_at=? WHERE id=?",
                        (body.get("title", ""), content_html, content_text, summary, wc, new_ver, ts, tid),
                    )
                    conn.execute(
                        "INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                        (tid, new_ver, content_html, content_text, wc, body.get("note", "手动保存"), ts),
                    )
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "version": new_ver, "word_count": wc, "saved_at": ts})
                if act == "lint":
                    t = conn.execute("SELECT content_text FROM topics WHERE id=?", (tid,)).fetchone()
                    conn.close()
                    text = body.get("text") if body.get("text") is not None else (t["content_text"] if t else "")
                    return _json_resp(self, {"ok": True, "lint": tools.run_koubo_lint(text, strict=bool(body.get("strict", True)))})

            if path == "/api/lint":
                return _json_resp(self, {"ok": True, "lint": tools.run_koubo_lint(body.get("text", ""), strict=bool(body.get("strict", True)))})

            if path == "/api/trends/fetch":
                res = tools.fetch_industry_trends(body.get("industry", "AI 与大模型"))
                return _json_resp(self, {"ok": True, "result": res})

            if path == "/api/trends/discover-sources":
                res = tools.discover_trend_sources_ai(body.get("industry", ""))
                return _json_resp(self, {"ok": True, "result": res})

            if path == "/api/trends/auto-toggle":
                val = "on" if body.get("enabled") else "off"
                saved = db.update_settings({"auto_trend_fetch": val})
                return _json_resp(self, {"ok": True, "auto_trend_fetch": saved.get("auto_trend_fetch", "off")})

            if path == "/api/trends/brief":
                res = tools.generate_trend_daily_brief(body.get("industry", "AI 与大模型"), force=bool(body.get("force", False)))
                return _json_resp(self, {"ok": True, "brief": res})

            if path == "/api/trends/translate":
                ids = [int(x) for x in (body.get("item_ids") or []) if str(x).isdigit()]
                res = tools.translate_trend_items(body.get("industry", ""), ids or None)
                return _json_resp(self, {"ok": True, "result": res})

            if path == "/api/trends/sources":
                url = (body.get("url_or_query") or "").strip()
                name = (body.get("name") or url).strip()
                industry = (body.get("industry") or "AI 与大模型").strip()
                if not url:
                    return _err(self, "请输入 RSS 链接")
                stype = "hn_json" if "hn.algolia.com" in url else "rss"
                conn = db.get_conn()
                conn.execute(
                    "INSERT OR REPLACE INTO trend_sources(industry, name, source_type, origin, url_or_query, description, enabled, status) VALUES (?, ?, ?, 'custom', ?, '自定义信源', 1, 'pending')",
                    (industry, name, stype, url),
                )
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            m_src = re.match(r"^/api/trends/sources/(\d+)/(toggle|delete)$", path)
            if m_src:
                sid = int(m_src.group(1))
                conn = db.get_conn()
                if m_src.group(2) == "toggle":
                    conn.execute("UPDATE trend_sources SET enabled=? WHERE id=?", (1 if body.get("enabled") else 0, sid))
                else:
                    conn.execute("DELETE FROM trend_sources WHERE id=? AND origin!='builtin'", (sid,))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            m_ti = re.match(r"^/api/trends/items/(\d+)/(bookmark|read|adopt|angle)$", path)
            if m_ti:
                iid = int(m_ti.group(1))
                act = m_ti.group(2)
                conn = db.get_conn()
                item = conn.execute("SELECT * FROM trend_items WHERE id=?", (iid,)).fetchone()
                if not item:
                    conn.close()
                    return _err(self, "热点不存在", 404)
                if act == "bookmark":
                    conn.execute("UPDATE trend_items SET is_bookmarked=? WHERE id=?", (1 if body.get("is_bookmarked") else 0, iid))
                elif act == "read":
                    conn.execute("UPDATE trend_items SET is_read=1 WHERE id=?", (iid,))
                elif act == "adopt":
                    ts = db.now_iso()
                    conn.execute(
                        "INSERT OR IGNORE INTO materials(creator_name, platform, content_type, title, source_url, is_read, status, transcript_text, published_at, created_at, updated_at) VALUES (?, '公众号', '图文', ?, ?, 0, 'ready', ?, ?, ?, ?)",
                        (item["source_name"], item["title"], item["url"], item["summary"] or item["title"], item["published_at"], ts, ts),
                    )
                    conn.execute("UPDATE trend_items SET is_adopted=1 WHERE id=?", (iid,))
                elif act == "angle":
                    angle = tools.generate_trend_angle(dict(item))
                    conn.execute("UPDATE trend_items SET ai_angle_json=? WHERE id=?", (json.dumps(angle, ensure_ascii=False), iid))
                    conn.commit()
                    conn.close()
                    return _json_resp(self, {"ok": True, "ai_angle": angle})
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/douyin/favorites/sync":
                limit = max(6, min(60, int(body.get("limit") or 30)))
                return _json_resp(self, _oss_filter_fav_videos(tools.fetch_douyin_favorites_via_ego(limit=limit)))

            if path == "/api/collect-notes-lib/save":
                raw_id = body.get("id")
                nid = int(raw_id) if raw_id is not None and str(raw_id).isdigit() and int(raw_id) > 0 else 0
                notes_txt = str(body.get("notes") or "")[:20000]
                tags_txt = str(body.get("tags_text") or "")[:5000]
                title = str(body.get("title") or "").strip()[:80]
                if not title:
                    first_line = next((ln.strip().lstrip("- ").strip() for ln in notes_txt.splitlines() if ln.strip()), "")
                    title = (first_line[:24] if first_line else f"笔记 {db.now_iso()[5:16]}")
                ts = db.now_iso()
                conn = db.get_conn()
                if nid:
                    cur = conn.execute(
                        "UPDATE collect_notes_lib SET title=?, notes=?, tags_text=?, updated_at=? WHERE id=?",
                        (title, notes_txt, tags_txt, ts, nid),
                    )
                    if cur.rowcount == 0:
                        nid = 0
                if not nid:
                    cur = conn.execute(
                        "INSERT INTO collect_notes_lib (title, notes, tags_text, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
                        (title, notes_txt, tags_txt, ts, ts),
                    )
                    nid = int(cur.lastrowid)
                item = dict(conn.execute(
                    "SELECT id, title, notes, tags_text, created_at, updated_at FROM collect_notes_lib WHERE id=?",
                    (nid,),
                ).fetchone())
                rows = [dict(r) for r in conn.execute(
                    "SELECT id, title, notes, tags_text, created_at, updated_at FROM collect_notes_lib ORDER BY updated_at DESC, id DESC"
                ).fetchall()]
                conn.commit()
                conn.close()
                db.update_settings({"collect_notes_text": notes_txt, "collect_notes_tags": tags_txt})
                return _json_resp(self, {"ok": True, "item": item, "items": rows, "count": len(rows)})

            if path == "/api/collect-notes-lib/delete":
                raw_id = body.get("id")
                nid = int(raw_id) if raw_id is not None and str(raw_id).isdigit() else 0
                if not nid:
                    return _err(self, "缺少笔记 id")
                conn = db.get_conn()
                conn.execute("DELETE FROM collect_notes_lib WHERE id=?", (nid,))
                rows = [dict(r) for r in conn.execute(
                    "SELECT id, title, notes, tags_text, created_at, updated_at FROM collect_notes_lib ORDER BY updated_at DESC, id DESC"
                ).fetchall()]
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "items": rows, "count": len(rows)})

            if path == "/api/collect-notes":
                notes_txt = str(body.get("notes") or "")
                tags_txt = str(body.get("tags_text") or "")
                db.update_settings({
                    "collect_notes_text": notes_txt[:20000],
                    "collect_notes_tags": tags_txt[:5000],
                })
                return _json_resp(self, {"ok": True, "notes": notes_txt[:20000], "tags_text": tags_txt[:5000]})

            if path == "/api/viral-disliked":
                url = str(body.get("url") or "").strip()
                disliked = bool(body.get("disliked", True))
                if not url:
                    return _err(self, "缺少视频链接 url")
                conn = db.get_conn()
                if disliked:
                    payload = body.get("payload")
                    payload_json = json.dumps(payload, ensure_ascii=False) if isinstance(payload, dict) else ""
                    conn.execute(
                        "INSERT OR REPLACE INTO viral_disliked (url, title, author, platform, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (
                            url,
                            str(body.get("title") or "").strip()[:300],
                            str(body.get("author") or "").strip()[:120],
                            str(body.get("platform") or "").strip()[:40],
                            payload_json,
                            db.now_iso(),
                        ),
                    )
                else:
                    conn.execute("DELETE FROM viral_disliked WHERE url=?", (url,))
                raw_rows = conn.execute(
                    "SELECT url, title, author, platform, payload_json, created_at FROM viral_disliked ORDER BY created_at DESC"
                ).fetchall()
                conn.commit()
                conn.close()
                rows = []
                for r in raw_rows:
                    d = dict(r)
                    pj = d.pop("payload_json", "") or ""
                    try:
                        d["payload"] = json.loads(pj) if pj else None
                    except Exception:
                        d["payload"] = None
                    rows.append(d)
                return _json_resp(self, {"ok": True, "items": rows, "count": len(rows)})

            if path == "/api/audio-transcribe":
                import base64
                b64 = str(body.get("audio_base64") or "").strip()
                mime = str(body.get("mime") or "audio/webm").lower()
                if not b64:
                    return _err(self, "未收到录音数据")
                if "," in b64 and b64.startswith("data:"):
                    b64 = b64.split(",", 1)[1]
                try:
                    raw_audio = base64.b64decode(b64)
                except Exception:
                    return _err(self, "录音数据解析失败")
                ext = ".m4a" if ("mp4" in mime or "m4a" in mime) else (".ogg" if "ogg" in mime else (".wav" if "wav" in mime else ".webm"))
                return _json_resp(self, tools.transcribe_audio_bytes(raw_audio, ext=ext))

            if path == "/api/viral-search":
                import urllib.parse
                kw = str(body.get("keyword") or "").strip()
                plat = str(body.get("platform") or "douyin").strip().lower()
                if plat not in OSS_ALLOWED_VIRAL_PLATS:
                    return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)
                sort = str(body.get("sort") or "likes").strip().lower()
                dur_filter = str(body.get("dur_filter") or "all").strip().lower()
                # 开源免费版固定最多 5 条（完整版支持 5/10/15/20 档位）
                limit = max(1, min(5, int(body.get("limit") or 5)))
                if not kw:
                    return _err(self, "请输入搜索关键词")

                conn = db.get_conn()
                db_disliked = {
                    str(r[0] or "").strip()
                    for r in conn.execute("SELECT url FROM viral_disliked").fetchall()
                    if str(r[0] or "").strip()
                }
                conn.close()
                req_excludes = {
                    str(u or "").strip()
                    for u in (body.get("exclude_urls") or [])
                    if str(u or "").strip()
                }
                excluded_set = db_disliked | req_excludes
                # 内部多取候选池再做时长筛选（避免「≤1 分钟」筛完不够 5 条），最终返回仍严格卡死 limit<=5
                fetch_limit = min(25 if dur_filter != "all" else 12, limit + (18 if dur_filter != "all" else 5))

                def _filter_excluded(raw_list: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
                    out_items: List[Dict[str, Any]] = []
                    seen_k = set()
                    for x in raw_list:
                        u = str(x.get("url") or "").strip()
                        k_id = u or str(x.get("title") or "").strip()
                        if not k_id or k_id in seen_k:
                            continue
                        if u and u in excluded_set:
                            continue
                        if dur_filter != "all" and not tools._match_dur_filter(tools._parse_dur_str_sec(x.get("duration", "")), dur_filter):
                            continue
                        seen_k.add(k_id)
                        out_items.append(x)
                    return out_items

                def _broaden_kws(raw_kw: str) -> List[str]:
                    cands: List[str] = []
                    # 1) 仅当用户输入了多词空格/逗号分隔时，拆回有意义的词
                    parts = [p.strip() for p in re.split(r"[\s,，/、]+", raw_kw) if len(p.strip()) >= 2]
                    if len(parts) > 1:
                        cands.extend(reversed(parts))
                    # 2) 仅对 >=4 字纯中文词拆前/后 2 字核心词；严禁塞「热门/干货」无关兜底词
                    if re.fullmatch(r"[\u4e00-\u9fff]{4,}", raw_kw):
                        cands.append(raw_kw[-2:])
                        cands.append(raw_kw[:2])
                    out_c: List[str] = []
                    for c in cands:
                        if c and c != raw_kw and c not in out_c:
                            out_c.append(c)
                    return out_c[:3]

                if plat in ("xiaohongshu", "小红书", "xhs"):
                    res = tools.search_xiaohongshu_via_ego(kw, sort=sort, limit=fetch_limit)
                    items = _filter_excluded(list(res.get("items") or []))
                    seen = {str(x.get("url") or x.get("title") or "") for x in items}
                    if res.get("ok") and not res.get("blocked") and not res.get("need_login") and len(items) < limit:
                        for fk in _broaden_kws(kw):
                            if len(items) >= limit:
                                break
                            try:
                                extra = tools.search_xiaohongshu_via_ego(fk, sort=sort, limit=max(10, fetch_limit - len(items)))
                                if extra.get("blocked") or extra.get("need_login"):
                                    break
                                for x in _filter_excluded(extra.get("items") or []):
                                    k_id = str(x.get("url") or x.get("title") or "")
                                    if k_id and k_id not in seen:
                                        seen.add(k_id)
                                        items.append(x)
                                    if len(items) >= limit:
                                        break
                            except Exception:
                                pass
                    res["items"] = items[:limit]
                    res["excluded_count"] = len(excluded_set)
                    return _json_resp(self, res)

                if plat in ("bilibili", "b站", "b"):
                    def _map_b(rows_b: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
                        return [
                            {
                                "platform": "B站",
                                "title": x.get("title", ""),
                                "author": x.get("author", ""),
                                "likes_text": x.get("views_text") or "—",
                                "likes": int(x.get("views") or 0),
                                "metric_label": "播放",
                                "duration": x.get("duration", ""),
                                "cover": x.get("cover", ""),
                                "url": x.get("url", ""),
                                "tags": x.get("tags") or [],
                            }
                            for x in rows_b
                        ]
                    items = _filter_excluded(_map_b(tools.search_bilibili_videos_via_ego(kw, limit=fetch_limit)))
                    seen = {str(x.get("url") or x.get("title") or "") for x in items}
                    if len(items) < limit:
                        for fk in _broaden_kws(kw):
                            if len(items) >= limit:
                                break
                            try:
                                for x in _filter_excluded(_map_b(tools.search_bilibili_videos_via_ego(fk, limit=fetch_limit))):
                                    k_id = str(x.get("url") or x.get("title") or "")
                                    if k_id and k_id not in seen:
                                        seen.add(k_id)
                                        items.append(x)
                                    if len(items) >= limit:
                                        break
                            except Exception:
                                pass
                    return _json_resp(self, {
                        "ok": True,
                        "platform": "B站",
                        "items": items[:limit],
                        "excluded_count": len(excluded_set),
                        "search_url": f"https://search.bilibili.com/video?keyword={urllib.parse.quote(kw)}&order=click",
                    })

                res = tools.search_douyin_videos_via_ego(kw, sort=sort, limit=fetch_limit, dur_filter=dur_filter)
                items = _filter_excluded(list(res.get("items") or []))
                seen = {str(x.get("url") or x.get("title") or "") for x in items}
                if res.get("ok") and not res.get("blocked") and not res.get("need_login") and len(items) < limit:
                    for fk in _broaden_kws(kw):
                        if len(items) >= limit:
                            break
                        try:
                            extra = tools.search_douyin_videos_via_ego(fk, sort=sort, limit=fetch_limit, dur_filter=dur_filter)
                            if extra.get("blocked") or extra.get("need_login"):
                                break
                            for x in _filter_excluded(extra.get("items") or []):
                                k_id = str(x.get("url") or x.get("title") or "")
                                if k_id and k_id not in seen:
                                    seen.add(k_id)
                                    items.append(x)
                                if len(items) >= limit:
                                    break
                        except Exception:
                            pass
                for it in items:
                    it["metric_label"] = "赞"
                res["items"] = items[:limit]
                res["excluded_count"] = len(excluded_set)
                res["ok"] = True if items else bool(res.get("ok"))
                return _json_resp(self, res)

            if path == "/api/trends/to-script":
                res = tools.generate_script_from_trend(
                    str(body.get("title") or ""),
                    str(body.get("summary") or ""),
                    str(body.get("url") or ""),
                    str(body.get("source_name") or ""),
                )
                return _json_resp(self, res)

            if path == "/api/viral-play-info":
                url = str(body.get("url") or "").strip()
                return _json_resp(self, tools.resolve_viral_play_info_via_ego(url))

            if path == "/api/viral-transcript":
                url = str(body.get("url") or "").strip()
                extract = bool(body.get("extract", False))
                force = bool(body.get("force", False))
                return _json_resp(self, tools.extract_viral_transcript(url, extract=extract, force=force))

            if path == "/api/viral-comments":
                url = str(body.get("url") or "").strip()
                limit = max(3, min(20, int(body.get("limit") or 5)))
                force = bool(body.get("force", False))
                include_play = bool(body.get("include_play", False))
                sort = str(body.get("sort") or "hot").strip().lower()
                return _json_resp(self, tools.fetch_url_top_comments_via_ego(url, limit=limit, force=force, include_play=include_play, sort=sort))

            if path == "/api/viral-comments-batch":
                urls = body.get("urls") or []
                if not isinstance(urls, list):
                    return _err(self, "urls 必须为数组")
                limit = max(3, min(20, int(body.get("limit") or 5)))
                return _json_resp(self, tools.batch_fetch_url_top_comments_via_ego(urls, limit=limit))

            if path == "/api/research/run":
                rep = tools.generate_research_report(body.get("keyword", ""))
                return _json_resp(self, {"ok": True, "report": rep})

            if path == "/api/research/batch-import":
                items = body.get("items") or []
                if not isinstance(items, list) or not items:
                    return _err(self, "请先勾选要导入拆解的视频")
                task_ids = []
                for it in items[:8]:
                    url = str(it.get("url") or "").strip()
                    if not url.startswith(("http://", "https://")):
                        continue
                    tid = tools.start_download_and_transcribe_task(url, str(it.get("title") or ""), str(it.get("platform") or ""))
                    task_ids.append(tid)
                return _json_resp(self, {"ok": True, "queued": len(task_ids), "task_ids": task_ids})

            m_rsel = re.match(r"^/api/research/(\d+)/select$", path)
            if m_rsel:
                rid = int(m_rsel.group(1))
                conn = db.get_conn()
                if "selected_title_idx" in body:
                    conn.execute("UPDATE research_reports SET selected_title_idx=? WHERE id=?", (int(body["selected_title_idx"]), rid))
                if "selected_hook_idx" in body:
                    conn.execute("UPDATE research_reports SET selected_hook_idx=? WHERE id=?", (int(body["selected_hook_idx"]), rid))
                if isinstance(body.get("questions"), list):
                    conn.execute("UPDATE research_reports SET questions_json=? WHERE id=?", (json.dumps(body["questions"], ensure_ascii=False), rid))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/settings/model":
                provider = str(body.get("ai_provider") or "none")
                updates: Dict[str, Any] = {"ai_provider": provider}
                if "ai_model" in body and body.get("ai_model") is not None:
                    updates["ai_model"] = str(body.get("ai_model") or "")
                if "ai_base_url" in body and body.get("ai_base_url"):
                    updates["ai_base_url"] = str(body.get("ai_base_url") or "")
                saved = db.update_settings(updates)
                return _json_resp(self, {"ok": True, "settings": _safe_settings(saved)})

            if path == "/api/chat/clear":
                sid = str(body.get("session_id") or "default")
                conn = db.get_conn()
                conn.execute("DELETE FROM chat_messages WHERE session_id=?", (sid,))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/chat":
                res = tools.chat_with_assistant(
                    body.get("prompt", ""),
                    body.get("bind_type", ""),
                    body.get("bind_id"),
                    body.get("skill_name", ""),
                    body.get("refs") or [],
                    str(body.get("session_id") or "default"),
                )
                return _json_resp(self, {"ok": True, "result": res})

            if path == "/api/skills/import":
                sk = tools.import_skill(body.get("name", ""), body.get("description", ""), body.get("content", ""))
                return _json_resp(self, {"ok": True, "skill": sk})

            if path == "/api/skills/delete":
                tools.delete_user_skill(body.get("slug", ""))
                return _json_resp(self, {"ok": True})

            if path == "/api/douyin-analytics/sync":
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            if path == "/api/shot-videos/save":
                res = tools.save_shot_video_material(body.get("video_path", ""), body.get("title", ""))
                return _json_resp(self, res)

            if path == "/api/edit/transcribe":
                res = tools.transcribe_and_save_shot_video(body.get("video_path", ""))
                return _json_resp(self, res)

            if path == "/api/edit/cut":
                gap = body.get("gap")
                gap = float(gap) if gap not in (None, "", 0) else None
                tid = tools.start_koubo_cut_task(
                    body.get("video_path", ""),
                    bool(body.get("burn_sub", False)),
                    gap=gap,
                )
                return _json_resp(self, {"ok": True, "task_id": tid})

            if path == "/api/edit/reveal":
                p = db.safe_media_path(body.get("path", ""))
                if not p:
                    return _err(self, "文件不存在")
                subprocess.Popen(["open", "-R", str(p)])
                return _json_resp(self, {"ok": True})

            if path == "/api/tasks/clear-failed":
                conn = db.get_conn()
                cur = conn.execute("DELETE FROM tasks WHERE status IN ('failed', 'cancelled')")
                deleted = cur.rowcount
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "deleted": deleted})

            if path == "/api/tasks/clear-done":
                conn = db.get_conn()
                cur = conn.execute("DELETE FROM tasks WHERE status IN ('done', 'failed', 'cancelled')")
                deleted = cur.rowcount
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "deleted": deleted})

            if path == "/api/feedback":
                import platform as _plat
                msg = str(body.get("message") or "").strip()
                contact = str(body.get("contact") or "").strip()
                page = str(body.get("page") or "#home").strip()
                if not msg:
                    return _err(self, "请先填写问题描述")
                ts = db.now_iso()

                def _scrub(s: str) -> str:
                    s = re.sub(r"/Users/[^/\s]+", "/Users/***", s)
                    s = re.sub(r"sk-[A-Za-z0-9_\-]{12,}", "sk-***", s)
                    s = re.sub(r"(?i)(api[_-]?key|token|secret|password)\s*[:=]\s*['\"]?[^\s'\",]+", r"\1=***", s)
                    s = re.sub(r"https://open\.feishu\.cn/open-apis/bot/v2/hook/[A-Za-z0-9\-]+", "https://open.feishu.cn/.../***", s)
                    return s

                def _tool_ok(bin_name: str) -> str:
                    home = pathlib.Path.home()
                    exists = (home / ".local" / "bin" / bin_name).exists() or bool(shutil.which(bin_name))
                    return "✓ 已装" if exists else "✕ 未装"

                failed_lines: List[str] = []
                try:
                    c_fb = db.get_conn()
                    rows_fb = c_fb.execute(
                        "SELECT title, progress, log_text, updated_at FROM tasks WHERE status IN ('failed','cancelled') ORDER BY updated_at DESC LIMIT 3"
                    ).fetchall()
                    c_fb.close()
                    for rf in rows_fb:
                        last_ln = ""
                        if rf["log_text"]:
                            lns = [x.strip() for x in str(rf["log_text"]).splitlines() if x.strip()]
                            last_ln = lns[-1][:140] if lns else ""
                        failed_lines.append(f"- [{rf['updated_at']}] {rf['title']}｜{rf['progress'] or ''}｜{last_ln}")
                except Exception:
                    pass

                log_tail = ""
                try:
                    sp = BASE_DIR / "data" / "server.log"
                    if sp.exists():
                        all_lns = sp.read_text(encoding="utf-8", errors="replace").splitlines()
                        log_tail = "\n".join(all_lns[-30:])
                except Exception:
                    log_tail = ""

                tools_str = (
                    f"ego lite: {_tool_ok('ego-browser')} | "
                    f"dl-video: {_tool_ok('dl-video')} | "
                    f"mp4-text: {_tool_ok('mp4-text')} | "
                    f"ffmpeg: {_tool_ok('ffmpeg')}"
                )
                report_parts = [
                    "【谋世工作台开源版 · 报错诊断报告】",
                    f"时间：{ts}",
                    "版本：开源免费版（LITE）",
                    f"页面：{page}",
                    f"联系方式：{contact or '未填'}",
                    f"问题描述：{msg}",
                    f"系统：{_plat.platform()}",
                    f"Python：{_plat.python_version()}",
                    f"工具状态：{tools_str}",
                    "最近失败任务：\n" + ("\n".join(failed_lines) if failed_lines else "（无）"),
                ]
                if log_tail:
                    report_parts.append("服务日志（最后 30 行）：\n" + log_tail)
                report_text = _scrub("\n".join(report_parts))[:3500]

                log_path = BASE_DIR / "data" / "feedback.log"
                log_path.parent.mkdir(parents=True, exist_ok=True)
                with log_path.open("a", encoding="utf-8") as fh:
                    fh.write(report_text + "\n" + ("=" * 40) + "\n")

                feishu_sent = False
                webhook_url = ""
                try:
                    kp = BASE_DIR / "客服设置.json"
                    if kp.exists():
                        kcfg = json.loads(kp.read_text(encoding="utf-8"))
                        webhook_url = str(kcfg.get("feishu_webhook") or "").strip()
                except Exception:
                    pass
                if not webhook_url:
                    webhook_url = str(db.get_settings().get("feishu_feedback_webhook") or "").strip()
                if webhook_url.startswith("https://"):
                    try:
                        import urllib.request
                        payload = json.dumps({"msg_type": "text", "content": {"text": report_text}}, ensure_ascii=False).encode("utf-8")
                        req = urllib.request.Request(
                            webhook_url,
                            data=payload,
                            headers={"Content-Type": "application/json; charset=utf-8"},
                            method="POST",
                        )
                        with urllib.request.urlopen(req, timeout=8) as resp:
                            rbody = json.loads(resp.read().decode("utf-8", errors="replace"))
                            feishu_sent = (rbody.get("code") == 0 or rbody.get("StatusCode") == 0)
                    except Exception:
                        feishu_sent = False
                return _json_resp(self, {"ok": True, "feishu_sent": feishu_sent, "saved_at": ts, "report": report_text})

            if path == "/api/tasks/stop":
                stopped = tools.stop_active_tasks()
                return _json_resp(self, {"ok": True, "stopped": stopped})

            if path == "/api/factory-reset":
                if str(body.get("confirm") or "") != "RESET":
                    return _err(self, "缺少确认参数，已取消重设")
                delete_files = bool(body.get("delete_files", False))
                stopped = 0
                try:
                    stopped = tools.stop_active_tasks()
                except Exception:
                    stopped = 0
                wipe_tables = (
                    "creators", "creator_works", "materials", "comments", "notes",
                    "trend_items", "research_reports", "topics", "topic_versions",
                    "topic_materials", "tasks", "ops_plans", "trend_briefs",
                    "chat_messages", "review_records", "viral_disliked", "collect_notes_lib",
                )
                conn = db.get_conn()
                for tbl in wipe_tables:
                    try:
                        conn.execute(f"DELETE FROM {tbl}")
                    except Exception:
                        pass
                conn.commit()
                conn.close()
                # Clear runtime cache files inside data/ only
                for fn in ("douyin_favorites_cache.json", "feedback.log", "server.log"):
                    fp = db.DATA_DIR / fn
                    if fp.is_file():
                        try:
                            fp.unlink()
                        except Exception:
                            pass
                for dname in ("thumbs", "uploads"):
                    dp = db.DATA_DIR / dname
                    if dp.is_dir():
                        for child in dp.iterdir():
                            try:
                                if child.is_file():
                                    child.unlink()
                            except Exception:
                                pass
                # Clear in-memory caches
                for cache_name in ("_VIRAL_PLAY_CACHE", "_VIRAL_CMT_CACHE", "_VIRAL_TRANS_CACHE"):
                    cache_obj = getattr(tools, cache_name, None)
                    if isinstance(cache_obj, dict):
                        cache_obj.clear()
                deleted_files = 0
                if delete_files:
                    orig_raw = db.get_settings().get("orig_dir", str(db.DEFAULT_ORIG_DIR))
                    orig_p = pathlib.Path(orig_raw).expanduser().resolve()
                    home_p = pathlib.Path.home().resolve()
                    if orig_p != home_p and orig_p != pathlib.Path("/") and len(orig_p.parts) >= 3 and orig_p.is_dir():
                        allowed_ext = {".mp4", ".mov", ".m4a", ".mp3", ".webm", ".mkv", ".srt", ".md"}
                        for scan_dir in (orig_p, orig_p / "逐字稿"):
                            if not scan_dir.is_dir():
                                continue
                            for f in scan_dir.iterdir():
                                if f.is_file() and f.suffix.lower() in allowed_ext:
                                    try:
                                        f.unlink()
                                        deleted_files += 1
                                    except Exception:
                                        pass
                return _json_resp(self, {"ok": True, "stopped": stopped, "deleted_files": deleted_files})

            if path == "/api/ops/plans":
                title = (body.get("title") or "").strip()
                if not title:
                    return _err(self, "请输入发布计划标题")
                st = str(body.get("status") or "draft").strip()
                if st not in ("draft", "ready", "published"):
                    st = "draft"
                ts = db.now_iso()
                conn = db.get_conn()
                cur = conn.execute(
                    "INSERT INTO ops_plans(topic_id, title, platforms_json, scheduled_at, status, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    (body.get("topic_id"), title, json.dumps(body.get("platforms") or [], ensure_ascii=False), body.get("scheduled_at", ""), st, body.get("notes", ""), ts, ts),
                )
                pid = int(cur.lastrowid)
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "plan_id": pid})

            m_op_up = re.match(r"^/api/ops/plans/(\d+)/update$", path)
            if m_op_up:
                title = (body.get("title") or "").strip()
                if not title:
                    return _err(self, "请填写作品标题")
                st = str(body.get("status") or "draft").strip()
                if st not in ("draft", "ready", "published"):
                    st = "draft"
                conn = db.get_conn()
                conn.execute(
                    """UPDATE ops_plans
                       SET title=?, platforms_json=?, scheduled_at=?, status=?, notes=?, updated_at=?
                       WHERE id=?""",
                    (
                        title,
                        json.dumps(body.get("platforms") or [], ensure_ascii=False),
                        str(body.get("scheduled_at") or "").strip(),
                        st,
                        str(body.get("notes") or "").strip(),
                        db.now_iso(),
                        int(m_op_up.group(1)),
                    ),
                )
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            m_op_st = re.match(r"^/api/ops/plans/(\d+)/status$", path)
            if m_op_st:
                st = str(body.get("status") or "draft").strip()
                if st not in ("draft", "ready", "published"):
                    return _err(self, "状态无效")
                conn = db.get_conn()
                conn.execute("UPDATE ops_plans SET status=?, updated_at=? WHERE id=?", (st, db.now_iso(), int(m_op_st.group(1))))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "status": st})

            m_op = re.match(r"^/api/ops/plans/(\d+)/delete$", path)
            if m_op:
                conn = db.get_conn()
                conn.execute("DELETE FROM ops_plans WHERE id=?", (int(m_op.group(1)),))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path == "/api/reviews":
                title = str(body.get("title") or "").strip()
                if not title:
                    return _err(self, "请填写作品标题")
                def _num(k: str) -> int:
                    try:
                        return max(0, int(body.get(k) or 0))
                    except Exception:
                        return 0
                pub = str(body.get("published_at") or db.today_str()).strip()[:10]
                plat = str(body.get("platform") or "抖音").strip()
                cat = str(body.get("category") or "AI").strip()
                notes = str(body.get("notes") or "").strip()
                ts = db.now_iso()
                rid = body.get("id")
                conn = db.get_conn()
                if rid:
                    conn.execute(
                        """UPDATE review_records
                           SET published_at=?, platform=?, title=?, category=?,
                               views=?, likes=?, collects=?, comments=?,
                               new_followers=?, dms=?, deals=?, notes=?, updated_at=?
                           WHERE id=?""",
                        (pub, plat, title, cat, _num("views"), _num("likes"), _num("collects"), _num("comments"), _num("new_followers"), _num("dms"), _num("deals"), notes, ts, int(rid)),
                    )
                    out_id = int(rid)
                else:
                    cur = conn.execute(
                        """INSERT INTO review_records(
                               published_at, platform, title, category,
                               views, likes, collects, comments,
                               new_followers, dms, deals, notes, created_at, updated_at
                           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (pub, plat, title, cat, _num("views"), _num("likes"), _num("collects"), _num("comments"), _num("new_followers"), _num("dms"), _num("deals"), notes, ts, ts),
                    )
                    out_id = int(cur.lastrowid)
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True, "id": out_id})

            if path == "/api/live-news/search":
                import urllib.parse
                import urllib.request
                kw = str(body.get("keyword") or "").strip()
                if not kw:
                    return _err(self, "请输入要搜索的主题词，例如 Codex")
                like = f"%{kw}%"
                conn = db.get_conn()
                local_rows = conn.execute(
                    "SELECT id, source_name, industry, category, title, title_zh, summary, summary_zh, url, heat_score, published_at, fetched_at FROM trend_items WHERE title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_zh LIKE ? ORDER BY published_at DESC, id DESC LIMIT 40",
                    (like, like, like, like),
                ).fetchall()
                conn.close()
                items = [dict(r) for r in local_rows]
                seen_urls = {str(x.get("url") or "").strip() for x in items}
                live_added = 0
                try:
                    hn_url = f"https://hn.algolia.com/api/v1/search?query={urllib.parse.quote(kw)}&tags=story&hitsPerPage=20"
                    req = urllib.request.Request(hn_url, headers={"User-Agent": "CreatorWorkbench/1.0"})
                    with urllib.request.urlopen(req, timeout=10) as resp:
                        j = json.loads(resp.read().decode("utf-8", "ignore"))
                    for hit in (j.get("hits") or []):
                        title = (hit.get("title") or "").strip()
                        link = (hit.get("url") or f"https://news.ycombinator.com/item?id={hit.get('objectID')}").strip()
                        if not title or not link or link in seen_urls:
                            continue
                        seen_urls.add(link)
                        pts = int(hit.get("points") or 0)
                        cmts = int(hit.get("num_comments") or 0)
                        pub = (hit.get("created_at") or "")[:19].replace("T", " ")
                        items.append({
                            "id": f"hn_{hit.get('objectID')}",
                            "source_name": "HN 实时主题",
                            "industry": "实时搜索",
                            "category": kw,
                            "title": title,
                            "title_zh": "",
                            "summary": f"热度 {pts} 分 · {cmts} 条讨论",
                            "summary_zh": "",
                            "url": link,
                            "heat_score": min(99, max(50, int(50 + pts / 15 + cmts / 25))),
                            "published_at": pub,
                            "fetched_at": db.now_iso(),
                        })
                        live_added += 1
                except Exception:
                    pass
                for x in items:
                    title_disp = (x.get("title_zh") or "").strip() or (x.get("title") or "").strip()
                    sum_disp = (x.get("summary_zh") or "").strip() or (x.get("summary") or "").strip()
                    tags = _extract_news_tags(
                        title_disp,
                        sum_disp,
                        x.get("industry") or "",
                        x.get("source_name") or "",
                    )
                    x["tags"] = tags
                    x["summary_rich"] = _ensure_rich_news_summary(
                        title_disp, sum_disp, x.get("industry") or "", x.get("source_name") or "", tags
                    )
                return _json_resp(self, {
                    "ok": True,
                    "keyword": kw,
                    "items": items,
                    "local_count": len(local_rows),
                    "live_count": live_added,
                })

            if path == "/api/live-news/rewrite":
                sentence = str(body.get("sentence") or body.get("summary") or "").strip()
                if not sentence:
                    return _err(self, "请先选中或收藏一个要改写的句子")
                orig_len = len(sentence)
                min_len = max(20, int(orig_len * 0.7))
                max_len = max(60, int(orig_len * 1.35))
                sys_prompt = (
                    "你是短视频口播单句改写助手。用户只给你【一个句子或一小段话】，你必须【只改写这个句子本身】，绝对不要扩写成整篇文章、不要加标题、不要写开头结尾套话！\n"
                    f"硬要求：\n"
                    f"- 严格控制每版字数在 {min_len}~{max_len} 字之间（紧贴原句长度 {orig_len} 字）；\n"
                    "- 保留原句核心事实和意思，换成真人口播的大白话短句，禁止“不是……而是……”、赋能、闭环等 AI 腔；\n"
                    "- 给出 3 个不同口吻的单句改写版本：\n"
                    "  1) 犀利直球版（更有态度、一针见血）\n"
                    "  2) 熟人聊天版（像当面跟朋友随口讲出来）\n"
                    "  3) 金句钩子版（更有记忆点、适合截图传播）\n"
                    "- 只输出合法 JSON 对象，不含 Markdown 代码块，格式：\n"
                    '{"versions":[{"style":"犀利直球版","text":"改写后的单句"},{"style":"熟人聊天版","text":"改写后的单句"},{"style":"金句钩子版","text":"改写后的单句"}]}'
                )
                user_prompt = f"原句（{orig_len} 字）：\n{sentence}"
                llm_text, llm_err = tools._call_llm_with_error(sys_prompt, user_prompt, timeout_sec=35, json_mode=True)
                versions: List[Dict[str, str]] = []
                mode = "template"
                if llm_text and not llm_err:
                    raw_s = llm_text.strip()
                    raw_s = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw_s, flags=re.IGNORECASE | re.DOTALL).strip()
                    try:
                        parsed = json.loads(raw_s)
                        cand_vs = parsed.get("versions") if isinstance(parsed, dict) else (parsed if isinstance(parsed, list) else [])
                        for i, v in enumerate(cand_vs[:3]):
                            if isinstance(v, dict) and str(v.get("text") or "").strip():
                                versions.append({
                                    "style": str(v.get("style") or f"版本 {i + 1}").strip(),
                                    "text": str(v.get("text") or "").strip(),
                                })
                        if len(versions) >= 2:
                            mode = "llm"
                    except Exception:
                        versions = []
                if len(versions) < 3:
                    clean_s = sentence.strip().rstrip("。！？.!?")
                    fallbacks = [
                        {"style": "犀利直球版", "text": f"说白了就一句话：{clean_s}，别再自欺欺人了。"},
                        {"style": "熟人聊天版", "text": f"你看这事儿其实挺直白的，{clean_s}，咱们普通人一眼就能看明白。"},
                        {"style": "金句钩子版", "text": f"记住这句话：{clean_s}——看懂的人早就抢跑了。"},
                    ]
                    while len(versions) < 3:
                        versions.append(fallbacks[len(versions)])
                return _json_resp(self, {
                    "ok": True,
                    "mode": mode,
                    "sentence": sentence,
                    "versions": versions[:3],
                })

            m_rv = re.match(r"^/api/reviews/(\d+)/delete$", path)
            if m_rv:
                conn = db.get_conn()
                conn.execute("DELETE FROM review_records WHERE id=?", (int(m_rv.group(1)),))
                conn.commit()
                conn.close()
                return _json_resp(self, {"ok": True})

            if path.startswith("/api/agy/") or path.startswith("/api/style-dna/") or path == "/api/summary/refresh":
                return _json_resp(self, {"ok": False, "locked": True, "error": OSS_LOCK_MSG}, 403)

            return _err(self, f"未知接口: {path}", 404)
        except Exception as e:
            return _err(self, str(e), 400)


def _safe_settings(s: Optional[Dict[str, str]] = None) -> Dict[str, str]:
    d = dict(s if s is not None else db.get_settings())
    raw_key = d.pop("ai_api_key", "") or ""
    if raw_key:
        d["ai_api_key_masked"] = raw_key[:4] + "****" + raw_key[-2:] if len(raw_key) > 6 else "****"
    else:
        d["ai_api_key_masked"] = ""
    return d


def _auto_trend_loop() -> None:
    import datetime as dt
    import threading
    import time
    while True:
        time.sleep(600)  # Check every 10 min; default refreshes every 1 hour unless explicitly turned off
        try:
            s = db.get_settings()
            if s.get("auto_trend_fetch") == "off":
                continue
            ind = s.get("industry_focus") or "AI 与大模型"
            conn = db.get_conn()
            row = conn.execute("SELECT MAX(last_fetched_at) FROM trend_sources WHERE industry=?", (ind,)).fetchone()
            conn.close()
            last_str = (row[0] or "") if row else ""
            if last_str:
                try:
                    age_h = (dt.datetime.now() - dt.datetime.strptime(last_str[:19], "%Y-%m-%d %H:%M:%S")).total_seconds() / 3600.0
                    if age_h < 1.0:
                        continue
                except Exception:
                    pass
            tools.fetch_industry_trends(ind)
        except Exception:
            pass


def _auto_creators_midnight_loop() -> None:
    """Automatically refresh all active benchmark creators every day at 00:00 local time."""
    import datetime as dt
    import time
    while True:
        time.sleep(30)
        try:
            now = dt.datetime.now()
            if now.hour == 0 and now.minute < 10:
                today = now.strftime("%Y-%m-%d")
                if db.get_settings().get("creators_last_auto_sync_date") == today:
                    continue
                db.update_settings({"creators_last_auto_sync_date": today})
                tools.sync_all_active_creators()
        except Exception:
            pass


def main() -> None:
    db.init_db()
    server = ThreadingHTTPServer((HOST, PORT), WorkbenchHandler)
    print(f"Moushi Workbench OSS running at http://{HOST}:{PORT}")
    sys.stdout.flush()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
