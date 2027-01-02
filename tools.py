#!/usr/bin/env python3
"""
Creator Workbench — Local tool bridges (dl-video, mp4-text, koubo-cut, koubo-lint),
free public RSS/HN fetcher, transparent rule-based analysis engine, and optional
OpenAI-compatible LLM integration (only when user explicitly configures API URL/Key).
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import email.utils
import html
import inspect
import json
import os
import pathlib
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Tuple

import db

HOME = pathlib.Path.home()
BIN_DL_VIDEO = HOME / ".local/bin/dl-video"
BIN_MP4_TEXT = HOME / ".local/bin/mp4-text"


def _mp4_text_cmd(video_path: str, out_dir: Optional[pathlib.Path] = None) -> List[str]:
    """统一让离线转写把逐字稿写到 orig_dir/逐字稿（默认 ~/谋世素材/逐字稿），避开 macOS 桌面 TCC 权限拦截。"""
    if out_dir is None:
        base = pathlib.Path(db.get_settings().get("orig_dir", str(db.DEFAULT_ORIG_DIR)))
        out_dir = base / "逐字稿"
    out_dir.mkdir(parents=True, exist_ok=True)
    return [str(BIN_MP4_TEXT), "--out", str(out_dir), str(video_path)]
BIN_KOUBO_CUT = HOME / ".local/bin/koubo-cut"
BIN_EGO_BROWSER = HOME / ".local/bin/ego-browser"
BIN_FFMPEG = HOME / ".local/bin/ffmpeg"
BIN_KOUBO_LINT = HOME / ".local/bin/koubo-lint"


def transcribe_audio_bytes(raw_bytes: bytes, ext: str = ".webm") -> Dict[str, Any]:
    """Offline 0-yuan voice-note transcription via local ffmpeg + mp4-text (auto-cleans temp files)."""
    if not raw_bytes or len(raw_bytes) < 512:
        return {"ok": False, "error": "录音太短或为空，请至少说 1 秒后再停止"}
    if not BIN_MP4_TEXT.exists():
        return {"ok": False, "error": "未找到本机 ~/.local/bin/mp4-text"}
    ff = str(BIN_FFMPEG) if BIN_FFMPEG.exists() else (shutil.which("ffmpeg") or "ffmpeg")
    safe_ext = ext if re.fullmatch(r"\.[a-z0-9]{2,5}", str(ext or "").lower()) else ".webm"
    with tempfile.TemporaryDirectory(prefix="wb_voice_") as td:
        td_p = pathlib.Path(td)
        in_p = td_p / f"in{safe_ext}"
        in_p.write_bytes(raw_bytes)
        out_mp4 = td_p / "voice.mp4"
        ff_proc = subprocess.run(
            [ff, "-y", "-hide_banner", "-i", str(in_p), "-vn", "-c:a", "aac", "-ar", "16000", "-ac", "1", "-b:a", "64k", str(out_mp4)],
            capture_output=True, text=True, timeout=60, check=False,
        )
        if ff_proc.returncode != 0 or not out_mp4.is_file() or out_mp4.stat().st_size < 512:
            return {"ok": False, "error": f"录音格式转换失败：{(ff_proc.stderr or '')[-160:]}"}
        md_dir = td_p / "md"
        proc = subprocess.run(_mp4_text_cmd(str(out_mp4), out_dir=md_dir), capture_output=True, text=True, timeout=240)
        out_log = (proc.stdout or "") + "\n" + (proc.stderr or "")
        if proc.returncode != 0:
            return {"ok": False, "error": f"本机离线识别失败：{out_log[-180:]}"}
        m = re.search(r"->\s*(/[^\n]+\.md)", out_log)
        md_path = pathlib.Path(m.group(1).strip()) if m else None
        if not md_path or not md_path.exists():
            mds = sorted(md_dir.glob("*.md")) if md_dir.is_dir() else []
            md_path = mds[0] if mds else None
        if not md_path:
            return {"ok": False, "error": "识别完成但未生成文字稿"}
        parsed = db.parse_mp4_text_markdown(md_path)
        txt = str(parsed.get("transcript_text") or "").strip()
        dur = float(parsed.get("duration_sec") or 0.0)
        if not txt or db.is_garbage_transcript(txt, dur):
            return {"ok": False, "error": "没听清清晰人声（可能是静音或环境太吵），请重录一次"}
        return {"ok": True, "text": txt, "duration_sec": dur}


def _parse_dur_str_sec(dur_str: str) -> int:
    s = str(dur_str or "").strip()
    if not s:
        return 0
    if s.isdigit():
        return int(s)
    parts = [p for p in s.split(":") if p.isdigit()]
    if len(parts) == 2:
        return int(parts[0]) * 60 + int(parts[1])
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    return 0


def _match_dur_filter(sec: int, dur_filter: str) -> bool:
    df = str(dur_filter or "all").strip().lower()
    if not df or df == "all":
        return True
    if sec <= 0:
        return False
    if df == "le60":
        return sec <= 60
    if df == "60_180":
        return 60 < sec <= 180
    if df == "180_600":
        return 180 < sec <= 600
    if df == "gt600":
        return sec > 600
    return True

# Track live running subprocesses so user can stop tasks safely.
ACTIVE_PROCS: Dict[str, subprocess.Popen] = {}
PROCS_LOCK = threading.Lock()


def strip_html(text: str) -> str:
    if not text:
        return ""
    s = re.sub(r"<[^>]+>", " ", text)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def detect_platform_from_url(url: str) -> str:
    u = url.lower()
    if "douyin" in u or "iesdouyin" in u:
        return "抖音"
    if "bilibili" in u or "b23.tv" in u:
        return "B站"
    if "xiaohongshu" in u or "xhslink" in u:
        return "小红书"
    if "youtube" in u or "youtu.be" in u:
        return "YouTube"
    if "twitter.com" in u or "x.com" in u:
        return "X"
    if "mp.weixin.qq.com" in u:
        return "公众号"
    if "weixin.qq.com/sph" in u:
        return "视频号"
    return "抖音"


def extract_first_url(text: str) -> str:
    m = re.search(r"https?://[^\s<>\"'，。！？；]+", text or "")
    return m.group(0).rstrip(").,]}>") if m else ""


def _create_task(task_type: str, title: str) -> str:
    tid = db.make_task_id(task_type)
    ts = db.now_iso()
    conn = db.get_conn()
    conn.execute(
        "INSERT INTO tasks(id, task_type, title, status, progress, log_text, result_json, created_at, updated_at) VALUES (?, ?, ?, 'running', '已启动', '', '{}', ?, ?)",
        (tid, task_type, title, ts, ts),
    )
    conn.commit()
    conn.close()
    return tid


def _update_task(tid: str, status: Optional[str] = None, progress: Optional[str] = None, append_log: str = "", result: Optional[Dict[str, Any]] = None) -> None:
    conn = db.get_conn()
    row = conn.execute("SELECT status, progress, log_text, result_json FROM tasks WHERE id=?", (tid,)).fetchone()
    if not row:
        conn.close()
        return
    new_status = status if status is not None else row["status"]
    new_prog = progress if progress is not None else row["progress"]
    new_log = row["log_text"]
    if append_log:
        stamp = dt.datetime.now().strftime("%H:%M:%S")
        new_log = (new_log + f"[{stamp}] {append_log}\n")[-24000:]
    new_res = json.dumps(result, ensure_ascii=False) if result is not None else row["result_json"]
    conn.execute(
        "UPDATE tasks SET status=?, progress=?, log_text=?, result_json=?, updated_at=? WHERE id=?",
        (new_status, new_prog, new_log, new_res, db.now_iso(), tid),
    )
    conn.commit()
    conn.close()


def _has_running_task(task_type: str, title_needle: str) -> bool:
    conn = db.get_conn()
    rows = conn.execute(
        "SELECT id, title FROM tasks WHERE status='running' AND task_type=?",
        (task_type,),
    ).fetchall()
    conn.close()
    for r in rows:
        tid = r["id"]
        with PROCS_LOCK:
            alive = tid in ACTIVE_PROCS
        if alive and title_needle and title_needle[:24] in (r["title"] or ""):
            return True
    return False


def stop_active_tasks() -> int:
    stopped = 0
    alive_ids = set()
    with PROCS_LOCK:
        for tid, proc in list(ACTIVE_PROCS.items()):
            alive_ids.add(tid)
            try:
                proc.terminate()
                try:
                    proc.wait(timeout=3)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    try:
                        proc.wait(timeout=2)
                    except subprocess.TimeoutExpired:
                        pass
                _update_task(tid, status="cancelled", progress="已手动停止", append_log="收到停止指令，任务已终止。")
                stopped += 1
            except Exception:
                pass
            ACTIVE_PROCS.pop(tid, None)
    # 同步清理数据库中无活跃子进程的僵死 running 记录
    conn = db.get_conn()
    stale = conn.execute("SELECT id FROM tasks WHERE status='running'").fetchall()
    for row in stale:
        if row["id"] not in alive_ids:
            conn.execute(
                "UPDATE tasks SET status='cancelled', progress='已清理僵死任务', updated_at=? WHERE id=?",
                (db.now_iso(), row["id"]),
            )
            stopped += 1
    conn.commit()
    conn.close()
    return stopped


def _run_subprocess_logged(tid: str, cmd: List[str], timeout_sec: int = 600) -> Tuple[int, str]:
    _update_task(tid, append_log="执行命令：" + " ".join(cmd[:4]) + (" ..." if len(cmd) > 4 else ""))
    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
    )
    with PROCS_LOCK:
        ACTIVE_PROCS[tid] = proc
    out_lines: List[str] = []

    def _reader() -> None:
        assert proc.stdout is not None
        try:
            for line in proc.stdout:
                s = line.strip()
                if s:
                    out_lines.append(s)
                    if len(out_lines) % 3 == 1 or "完成" in s or "Error" in s or "ERROR" in s or "http" not in s:
                        try:
                            _update_task(tid, append_log=s[:300])
                        except Exception:
                            pass
        except Exception:
            pass

    reader = threading.Thread(target=_reader, daemon=True)
    reader.start()
    rc = -1
    try:
        # 主线程只 wait(timeout)，避免阻塞读 stdout 导致超时失效
        rc = proc.wait(timeout=timeout_sec)
    except subprocess.TimeoutExpired:
        proc.kill()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            pass
        rc = -1
        _update_task(tid, append_log=f"任务超时（>{timeout_sec}s），已中止。")
    finally:
        reader.join(timeout=3)
        with PROCS_LOCK:
            ACTIVE_PROCS.pop(tid, None)
    return rc, "\n".join(out_lines)


def start_transcribe_task(material_id: int) -> str:
    conn = db.get_conn()
    mat = conn.execute("SELECT id, title, video_path FROM materials WHERE id=?", (material_id,)).fetchone()
    conn.close()
    if not mat:
        raise ValueError("素材不存在")
    vpath = mat["video_path"]
    if not vpath or not pathlib.Path(vpath).exists():
        raise ValueError("该素材没有本地视频文件，无法离线转写")
    if not BIN_MP4_TEXT.exists():
        raise ValueError("未找到本机 ~/.local/bin/mp4-text")

    task_title = f"离线转写：{mat['title'][:40]}"
    if _has_running_task("transcribe", mat["title"]):
        raise ValueError("该素材正在转写中，请先查看运行日志，勿重复提交")

    tid = _create_task("transcribe", task_title)

    def worker() -> None:
        try:
            _update_task(tid, progress="正在离线识别逐字稿...")
            rc, out = _run_subprocess_logged(tid, _mp4_text_cmd(vpath), timeout_sec=600)
            if rc != 0:
                _update_task(tid, status="failed", progress="转写失败", append_log=f"退出码 {rc}")
                return
            # Parse output path from mp4-text log: "-> /path/to/file.md"
            m = re.search(r"->\s*(/[^\n]+\.md)", out)
            md_path = pathlib.Path(m.group(1).strip()) if m else None
            if not md_path or not md_path.exists():
                orig_dir = pathlib.Path(db.get_settings().get("orig_dir", str(db.DEFAULT_ORIG_DIR)))
                cand = orig_dir / "逐字稿" / (pathlib.Path(vpath).stem + ".md")
                md_path = cand if cand.exists() else None
            if not md_path:
                _update_task(tid, status="failed", progress="未找到输出逐字稿", append_log="命令已退出，但未找到 .md 输出文件。")
                return
            parsed = db.parse_mp4_text_markdown(md_path)
            c = db.get_conn()
            c.execute(
                """
                UPDATE materials
                SET transcript_path=?, duration_sec=?, transcript_text=?, transcript_json=?, status='ready', updated_at=?
                WHERE id=?
                """,
                (parsed["transcript_path"], parsed["duration_sec"], parsed["transcript_text"], parsed["transcript_json"], db.now_iso(), material_id),
            )
            c.commit()
            c.close()
            _update_task(
                tid,
                status="done",
                progress="转写完成",
                append_log=f"已入库：{md_path.name}（{parsed['duration_sec']}s）",
                result={"material_id": material_id, "transcript_path": str(md_path)},
            )
        except PermissionError as e:
            hint = (
                "macOS 拦截了后台进程读写「桌面」文件夹（Operation not permitted）。"
                "解决：打开「系统设置 → 隐私与安全性 → 文件与文件夹」，给「Python / 终端 / 谋世工作台」开启「桌面文件夹」权限；"
                "或在工作台「设置」里把原稿目录改到非桌面路径（如 ~/谋世素材）。"
            )
            _update_task(tid, status="failed", progress="缺少桌面权限", append_log=f"{e}\n{hint}")
        except Exception as e:
            _update_task(tid, status="failed", progress="异常", append_log=str(e))

    threading.Thread(target=worker, daemon=True).start()
    return tid


def save_shot_video_material(video_path: str, title: str = "") -> Dict[str, Any]:
    """把用户拍完上传的视频单独登记到「拍摄后视频仓库」（creator_name='我拍的口播'）。"""
    p = db.safe_media_path(video_path)
    if not p:
        raise ValueError("视频路径无效或不在允许目录内")
    conn = db.get_conn()
    existing = conn.execute("SELECT id, title, status, transcript_path, duration_sec FROM materials WHERE video_path=? AND is_deleted=0", (str(p),)).fetchone()
    if existing:
        conn.close()
        return {"ok": True, "material_id": int(existing["id"]), "title": existing["title"], "already": True}
    ts = db.now_iso()
    cid = db._ensure_creator(conn, "我拍的口播", "抖音")
    clean_title = (title or p.stem).strip() or p.stem
    cur = conn.execute(
        """INSERT INTO materials(
               creator_id, creator_name, platform, content_type, title,
               video_path, is_read, status, transcript_text, transcript_json,
               published_at, created_at, updated_at
           ) VALUES (?, '我拍的口播', '抖音', '视频', ?, ?, 0, 'pending', '', '[]', ?, ?, ?)""",
        (cid, clean_title, str(p), ts, ts, ts),
    )
    mid = int(cur.lastrowid)
    conn.commit()
    conn.close()
    return {"ok": True, "material_id": mid, "title": clean_title, "already": False}


def transcribe_and_save_shot_video(video_path: str) -> Dict[str, Any]:
    """用本机 0 元 mp4-text 只提取逐字稿（不做粗剪），并同步存入「拍摄后视频仓库」（creator_name='我拍的口播'）。"""
    p = db.safe_media_path(video_path)
    if not p:
        raise ValueError("视频路径无效或文件不存在")
    if not BIN_MP4_TEXT.exists():
        raise ValueError("未找到本机 ~/.local/bin/mp4-text")
    proc = subprocess.run(_mp4_text_cmd(str(p)), capture_output=True, text=True, timeout=600)
    out = (proc.stdout or "") + "\n" + (proc.stderr or "")
    if proc.returncode != 0:
        raise RuntimeError(f"离线提取逐字稿失败：{out[-240:]}")
    m = re.search(r"->\s*(/[^\n]+\.md)", out)
    md_path = pathlib.Path(m.group(1).strip()) if m else None
    if not md_path or not md_path.exists():
        orig_dir = pathlib.Path(db.get_settings().get("orig_dir", str(db.DEFAULT_ORIG_DIR)))
        cand = orig_dir / "逐字稿" / (p.stem + ".md")
        md_path = cand if cand.exists() else None
    if not md_path:
        raise RuntimeError("提取已完成，但未找到生成的 .md 逐字稿文件")
    parsed = db.parse_mp4_text_markdown(md_path)
    ts = db.now_iso()
    conn = db.get_conn()
    existing = conn.execute("SELECT id FROM materials WHERE video_path=? AND is_deleted=0", (str(p),)).fetchone()
    if existing:
        mid = int(existing["id"])
        conn.execute(
            """UPDATE materials
               SET transcript_path=?, duration_sec=?, transcript_text=?, transcript_json=?, status='ready', updated_at=?
               WHERE id=?""",
            (parsed["transcript_path"], parsed["duration_sec"], parsed["transcript_text"], parsed["transcript_json"], ts, mid),
        )
    else:
        cid = db._ensure_creator(conn, "我拍的口播", "抖音")
        cur = conn.execute(
            """INSERT INTO materials(
                   creator_id, creator_name, platform, content_type, title,
                   video_path, transcript_path, duration_sec, is_read, status,
                   transcript_text, transcript_json, published_at, created_at, updated_at
               ) VALUES (?, '我拍的口播', '抖音', '视频', ?, ?, ?, ?, 0, 'ready', ?, ?, ?, ?, ?)""",
            (cid, p.stem, str(p), parsed["transcript_path"], parsed["duration_sec"], parsed["transcript_text"], parsed["transcript_json"], ts, ts, ts),
        )
        mid = int(cur.lastrowid)
    conn.commit()
    conn.close()
    try:
        segs = json.loads(parsed["transcript_json"] or "[]")
    except Exception:
        segs = []
    return {
        "ok": True,
        "material_id": mid,
        "title": p.stem,
        "duration_sec": parsed["duration_sec"],
        "transcript_path": str(md_path),
        "transcript_text": parsed["transcript_text"],
        "segments": segs,
    }


def _probe_download_candidate(url: str, headers: List[str]) -> Tuple[int, bool, bool]:
    """探测候选直链是否可用、总字节数及是否支持 Range 分片。返回 (total_bytes, supports_range, ok)。"""
    cmd = [
        "curl", "-sS", "-L", "--noproxy", "*",
        "--connect-timeout", "6", "--max-time", "8",
        "-r", "0-0", "-D", "-", "-o", "/dev/null",
    ] + headers + [url]
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
    except Exception:
        return (0, False, False)
    if proc.returncode != 0:
        return (0, False, False)
    hdr = proc.stdout or ""
    statuses = [int(x) for x in re.findall(r"^HTTP/\S+\s+(\d{3})", hdr, re.M)]
    status = statuses[-1] if statuses else 0
    if status not in (200, 206):
        return (0, False, False)
    cr_hits = re.findall(r"^content-range:\s*bytes\s+\d+-\d+/(\d+)", hdr, re.I | re.M)
    if status == 206 and cr_hits:
        return (int(cr_hits[-1]), True, True)
    cl_hits = re.findall(r"^content-length:\s*(\d+)", hdr, re.I | re.M)
    total = int(cl_hits[-1]) if cl_hits else 0
    return (total, False, True)


def _fast_download_file(
    candidates: List[str],
    dest_path: pathlib.Path,
    headers: List[str],
    max_chunks: int = 8,
    min_chunk_total: int = 4 * 1024 * 1024,
) -> Tuple[bool, str, float, int, str]:
    """
    零依赖高速下载：多 CDN 候选自动择优 + HTTP Range 多线程分片并发 + 慢节点自动切换。
    返回 (ok, used_url, elapsed_sec, size_bytes, mode_desc)。
    """
    uniq_urls: List[str] = []
    for u in candidates:
        uu = (u or "").strip()
        if uu and uu.startswith(("http://", "https://")) and uu not in uniq_urls:
            uniq_urls.append(uu)
    if not uniq_urls:
        return (False, "", 0.0, 0, "无有效直链")

    part_paths: List[pathlib.Path] = []
    try:
        for idx, url in enumerate(uniq_urls):
            is_last = idx == len(uniq_urls) - 1
            t0 = time.monotonic()
            total, supports_range, ok_probe = _probe_download_candidate(url, headers)
            if not ok_probe and not is_last:
                continue

            # 大文件且支持 Range：按字节区间切 4~8 段并发拉取
            if supports_range and total >= min_chunk_total:
                n_chunks = max_chunks if total >= 8 * 1024 * 1024 else min(4, max_chunks)
                chunk_size = (total + n_chunks - 1) // n_chunks
                ranges: List[Tuple[int, int, int]] = []
                for ci in range(n_chunks):
                    start = ci * chunk_size
                    if start >= total:
                        break
                    end = min(total - 1, start + chunk_size - 1)
                    ranges.append((ci, start, end))
                part_paths = [dest_path.with_name(f"{dest_path.name}.part{ci}") for ci, _, _ in ranges]

                def _fetch_part(item: Tuple[int, int, int]) -> bool:
                    ci, start, end = item
                    expected = end - start + 1
                    p_file = dest_path.with_name(f"{dest_path.name}.part{ci}")
                    p_cmd = [
                        "curl", "-fsSL", "--noproxy", "*",
                        "--connect-timeout", "8",
                        "--speed-limit", "80000" if not is_last else "10000",
                        "--speed-time", "10" if not is_last else "25",
                        "--retry", "2", "--retry-delay", "1",
                        "-r", f"{start}-{end}",
                        "-o", str(p_file),
                    ] + headers + [url]
                    for attempt in range(2):
                        try:
                            pr = subprocess.run(p_cmd, capture_output=True, timeout=180)
                            if pr.returncode == 0 and p_file.exists() and p_file.stat().st_size == expected:
                                return True
                        except Exception:
                            pass
                        if p_file.exists():
                            try:
                                p_file.unlink()
                            except Exception:
                                pass
                    return False

                all_ok = True
                with concurrent.futures.ThreadPoolExecutor(max_workers=len(ranges)) as ex:
                    for ok_p in ex.map(_fetch_part, ranges):
                        if not ok_p:
                            all_ok = False
                if all_ok:
                    with dest_path.open("wb") as out_f:
                        for p_file in part_paths:
                            with p_file.open("rb") as in_f:
                                while True:
                                    buf = in_f.read(1024 * 1024)
                                    if not buf:
                                        break
                                    out_f.write(buf)
                    elapsed = max(0.01, time.monotonic() - t0)
                    sz = dest_path.stat().st_size
                    if sz == total:
                        return (True, url, elapsed, sz, f"{len(ranges)}线程分片")
                for p_file in part_paths:
                    if p_file.exists():
                        try:
                            p_file.unlink()
                        except Exception:
                            pass
                part_paths = []
                if not is_last:
                    continue

            # 单流兜底（非最后候选启用更快低速淘汰，自动切下一节点）
            single_cmd = [
                "curl", "-fsSL", "--noproxy", "*",
                "--connect-timeout", "8",
                "--speed-limit", "200000" if not is_last else "10000",
                "--speed-time", "8" if not is_last else "25",
                "--retry", "1" if not is_last else "2",
                "--retry-delay", "1",
                "-o", str(dest_path),
            ] + headers + [url]
            try:
                pr = subprocess.run(single_cmd, capture_output=True, timeout=180)
                if pr.returncode == 0 and dest_path.exists() and dest_path.stat().st_size > 1024:
                    elapsed = max(0.01, time.monotonic() - t0)
                    return (True, url, elapsed, dest_path.stat().st_size, "单流直连")
            except Exception:
                pass
            if dest_path.exists():
                try:
                    dest_path.unlink()
                except Exception:
                    pass
        return (False, "", 0.0, 0, "所有候选节点均下载失败")
    finally:
        for p_file in part_paths:
            if p_file.exists():
                try:
                    p_file.unlink()
                except Exception:
                    pass


def extract_material_tags(title: str, creator_name: str = "", transcript_text: str = "", platform: str = "") -> str:
    """从标题 #话题、作者及逐字稿关键词提取最多 6 个真实标签（逗号分隔，无 #）。"""
    out: List[str] = []

    def _add(raw: str) -> None:
        t = re.sub(r"^[#＃]+|[#＃]+$", "", str(raw or "").strip())
        t = re.sub(r"[\s,，;；|]+", "", t)
        if t and 2 <= len(t) <= 12 and t not in out:
            out.append(t)

    for hm in re.findall(r"[#＃]([^\s#＃,，。！!？?]+)", str(title or "")):
        _add(hm)
    blob = f"{title or ''} {creator_name or ''} {(transcript_text or '')[:360]}"
    rules = [
        ("AI工具", ("AI", "智能体", "工作台", "大模型", "Agent")),
        ("自媒体", ("自媒体", "口播", "爆款", "涨粉", "流量", "选题")),
        ("效率工具", ("效率", "工具", "模板", "教程", "工作流")),
        ("认知思维", ("认知", "内耗", "专注", "人性", "思维")),
    ]
    for label, kws in rules:
        if any(k.lower() in blob.lower() for k in kws):
            _add(label)
    if not out and platform:
        _add(platform)
    return ",".join(out[:6])


def _probe_video_codec(mp4_path: pathlib.Path) -> str:
    ffprobe_bin = HOME / ".local/bin/ffprobe"
    if not ffprobe_bin.exists():
        return ""
    try:
        pr = subprocess.run(
            [str(ffprobe_bin), "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of", "csv=p=0", str(mp4_path)],
            capture_output=True, text=True, timeout=15,
        )
        return (pr.stdout or "").strip().lower()
    except Exception:
        return ""


def _transcode_to_h264(tid: str, out_mp4: pathlib.Path, codec: str) -> Optional[pathlib.Path]:
    """用苹果芯片硬件加速转为 H.264（每 1 秒关键帧 + faststart），返回临时成品路径（不直接覆盖原文件）。"""
    if not BIN_FFMPEG.exists() or not codec or codec == "h264":
        return None
    _update_task(tid, append_log=f"检测到 {codec}，并行转为 H.264（每1秒关键帧 + faststart）")
    fast_mp4 = out_mp4.with_name(f".tmp_{out_mp4.stem[:32]}_{int(time.time())}_h264.mp4")
    try:
        subprocess.run(
            [str(BIN_FFMPEG), "-y", "-v", "error", "-i", str(out_mp4), "-c:v", "h264_videotoolbox", "-b:v", "3500k", "-g", "30", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(fast_mp4)],
            check=True, timeout=240,
        )
        if fast_mp4.exists() and fast_mp4.stat().st_size > 1024:
            return fast_mp4
    except Exception as e:
        _update_task(tid, append_log=f"编码优化跳过（保留原片）：{e}")
        if fast_mp4.exists():
            try:
                fast_mp4.unlink()
            except Exception:
                pass
    return None


_EGO_DOUYIN_WARM_LOCK = threading.Lock()
_EGO_WARM_DOUYIN_OPEN_JS = r"""
async function _openWarmDouyinPage() {
  const _WARM = "wb douyin warm";
  let task = null;
  let page = null;
  let reused = false;
  try {
    const spList = await listTaskSpaces();
    const found = (spList || []).find((s) => s && s.name === _WARM && s.ownership !== "user");
    if (found) {
      try {
        task = await useTaskSpace(_WARM);
      } catch (_) {
        task = await claimTaskSpace(_WARM);
      }
      const pages = await task.pages().catch(() => []);
      page = (pages && pages.length) ? pages[0] : task.page("p1");
    } else {
      task = await createTaskSpace(_WARM);
      page = task.page("p1");
    }
  } catch (_) {
    task = await createTaskSpace(_WARM + " " + Date.now().toString(36));
    page = task.page("p1");
  }
  let onDouyin = false;
  try {
    const st = await page.evaluate(() => ({ host: location.hostname || "", rs: document.readyState }));
    if (st && st.host.includes("douyin.com") && (st.rs === "complete" || st.rs === "interactive")) {
      onDouyin = true;
      reused = true;
    }
  } catch (_) {}
  if (!onDouyin) {
    try {
      await page.goto("https://www.douyin.com/", { waitUntil: "domcontentloaded", timeout: 22000 });
    } catch (_) {}
    for (let w = 0; w < 5; w++) {
      try {
        const st = await page.evaluate(() => ({ host: location.hostname || "", rs: document.readyState }));
        if (st && st.host.includes("douyin.com")) {
          onDouyin = true;
          if (st.rs === "complete" || st.rs === "interactive") break;
        }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 700));
    }
  }
  return { task, page, onDouyin, reused };
}
"""


def _download_douyin_via_ego_browser(
    tid: str,
    url: str,
    orig_dir: pathlib.Path,
    defer_transcode: bool = False,
    title_hint: str = "",
) -> Optional[pathlib.Path]:
    """用用户本人已登录的 ego lite 下载抖音视频：优先直接复用预览阶段缓存的 H.264 直链（1-3s 落盘）；
    未命中缓存时再打开 ego lite 走异步同源 fetch(aweme/detail)，严格预算必关标签页。"""
    id_pre = re.search(r"/video/(\d+)", url or "")
    vid_pre = id_pre.group(1) if id_pre else ""
    dl_headers = [
        "-H", "Referer: https://www.douyin.com/",
        "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    ]

    # 1) 优先复用预览区刚拿到的 H.264 播放直链（免重开浏览器、秒下不撞 403）
    if vid_pre:
        hit = _VIRAL_PLAY_CACHE.get(vid_pre)
        if hit and (time.time() - hit[0]) < _VIRAL_PLAY_TTL:
            hp = hit[1] or {}
            cached_cands: List[str] = []
            for cu in (hp.get("stream_urls") or []):
                if cu and cu not in cached_cands:
                    cached_cands.append(str(cu).strip())
            if hp.get("stream_url") and str(hp["stream_url"]).strip() not in cached_cands:
                cached_cands.insert(0, str(hp["stream_url"]).strip())
            if cached_cands:
                safe_pre = re.sub(r'[\\/:*?"<>|\r\n]+', "_", (title_hint or f"douyin_{vid_pre}").strip()).strip(" ._")[:60] or f"douyin_{vid_pre}"
                out_pre = orig_dir / f"{safe_pre}_{vid_pre}.mp4"
                tmp_pre = orig_dir / f".tmp_{vid_pre}_cached.mp4"
                _update_task(tid, progress="复用已预览的播放直链，正在高速下载…", append_log=f"命中直链缓存（{len(cached_cands)} 个候选节点），跳过重开浏览器")
                try:
                    rv = _fast_download_file(cached_cands, tmp_pre, dl_headers, 8)
                    if rv[0] and tmp_pre.exists() and tmp_pre.stat().st_size > 16384:
                        has_aud = True
                        if BIN_FFMPEG.exists():
                            pr = subprocess.run(
                                [str(BIN_FFMPEG), "-hide_banner", "-i", str(tmp_pre)],
                                capture_output=True, text=True, errors="replace", timeout=15,
                            )
                            has_aud = bool(re.search(r"Stream\s+#\d+:\d+.*Audio:", pr.stderr or ""))
                        if not has_aud:
                            _update_task(tid, append_log="缓存直链仅含无声视频轨，自动改用 ego lite 重取音画合一 MP4…")
                        else:
                            speed_mb = (rv[3] / 1048576) / max(0.01, rv[2])
                            tmp_pre.replace(out_pre)
                            if not defer_transcode:
                                codec = _probe_video_codec(out_pre)
                                fast_mp4 = _transcode_to_h264(tid, out_pre, codec)
                                if fast_mp4:
                                    fast_mp4.replace(out_pre)
                            size_mb = round(out_pre.stat().st_size / (1024 * 1024), 2)
                            _update_task(tid, append_log=f"复用直链下载完成：{out_pre.name}（{size_mb} MB / {rv[2]:.1f}s · {speed_mb:.1f} MB/s · {rv[4]}）")
                            return out_pre
                    else:
                        _update_task(tid, append_log=f"缓存直链拉取未成功（{rv[4]}），改用 ego lite 重新取链…")
                except Exception as exc:
                    _update_task(tid, append_log=f"缓存直链下载异常（{exc}），改用 ego lite 重新取链…")
                finally:
                    if tmp_pre.exists():
                        try:
                            tmp_pre.unlink()
                        except Exception:
                            pass

    if not BIN_EGO_BROWSER.exists():
        return None
    _update_task(tid, progress="正在通过 ego lite 解析抖音视频直链...", append_log="检测到本机 ego-browser，正在用已登录的 ego lite 打开页面…")
    js = r"""
const targetUrl = process.argv[1];
const vidMatch = targetUrl.match(/\/video\/(\d+)/);
const vidId = vidMatch ? vidMatch[1] : "";
const tStart = Date.now();
const BUDGET_MS = 52000;
const _useWarm = Boolean(vidId);
let task = null;
let page = null;
let _warmReused = false;
if (_useWarm) {
  const w = await _openWarmDouyinPage();
  task = w.task;
  page = w.page;
  _warmReused = w.reused;
} else {
  const _space = "workbench douyin fetch " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
  task = await createTaskSpace(_space);
  page = task.page("p1");
}
try {
  if (!_useWarm) {
    try {
      await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 22000 });
    } catch (_) {
      await new Promise((r) => setTimeout(r, 1200));
    }
    for (let w = 0; w < 5; w++) {
      if ((Date.now() - tStart) > BUDGET_MS - 26000) break;
      try {
        const rs = await page.evaluate(() => document.readyState);
        if (rs === "complete" || rs === "interactive") break;
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  let info = { title: "", desc: "", videoUrl: "", audioUrl: "", directUrl: "", videoCandidates: [], audioCandidates: [], pageUrl: "", usedDetailApi: false };
  const addUniq = (arr, u) => { if (u && !u.startsWith("blob:") && !arr.includes(u)) arr.push(u); };
  const fetchDetail = async (awemeId) => {
    if (!awemeId) return false;
    const remMs = Math.max(12000, Math.min(28000, BUDGET_MS - (Date.now() - tStart) - 4000));
    if (remMs < 6000) return false;
    try {
      await page.evaluate(({ id, ms }) => {
        window.__wbDyDl = { done: false, ok: false, d: null };
        (async () => {
          const ac = new AbortController();
          const tm = setTimeout(() => ac.abort(), ms);
          try {
            const r = await fetch(`/aweme/v1/web/aweme/detail/?device_platform=webapp&aid=6383&channel=channel_pc_web&aweme_id=${id}`, { credentials: "include", signal: ac.signal });
            if (!r.ok) { window.__wbDyDl = { done: true, ok: false, d: null }; return; }
            const d = await r.json();
            window.__wbDyDl = { done: true, ok: true, d };
          } catch (_) {
            window.__wbDyDl = { done: true, ok: false, d: null };
          } finally {
            clearTimeout(tm);
          }
        })();
      }, { id: awemeId, ms: remMs });
      let detailRes = null;
      while ((Date.now() - tStart) < BUDGET_MS - 3000) {
        await new Promise((r) => setTimeout(r, 600));
        const snap = await page.evaluate(() => (window.__wbDyDl && window.__wbDyDl.done ? window.__wbDyDl : null)).catch(() => null);
        if (snap) { detailRes = snap; break; }
      }
      const aw = detailRes && detailRes.ok && detailRes.d && detailRes.d.aweme_detail;
      if (!aw || !aw.video) return false;
      const h264Rates = (Array.isArray(aw.video.bit_rate) ? aw.video.bit_rate : [])
        .filter((b) => b && b.is_bytevc1 === 0 && b.format !== "dash" && b.play_addr && Array.isArray(b.play_addr.url_list) && b.play_addr.url_list.length)
        .sort((a, b) => (a.bit_rate || 0) - (b.bit_rate || 0));
      const cands = [];
      for (const br of h264Rates) for (const u of br.play_addr.url_list) if (!/media-video/i.test(u)) addUniq(cands, u);
      const paH264 = (aw.video.play_addr_h264 && aw.video.play_addr_h264.url_list) || [];
      for (const u of paH264) if (!/media-video/i.test(u)) addUniq(cands, u);
      const paUrls = (aw.video.play_addr && aw.video.play_addr.url_list) || [];
      for (const u of paUrls) if (!/media-video/i.test(u)) addUniq(cands, u);
      if (cands.length) {
        info.videoCandidates = cands;
        info.audioCandidates = [];
        info.videoUrl = "";
        info.audioUrl = "";
        info.directUrl = cands[0];
        info.usedDetailApi = true;
        if (!info.desc) {
          const awTitle = String(aw.desc || aw.item_title || aw.preview_title || "").trim();
          const nick = aw.author && aw.author.nickname ? String(aw.author.nickname).trim() : "";
          info.desc = awTitle || nick;
        }
        return true;
      }
    } catch (_) {}
    return false;
  };

  // 先尝试同源异步 detail 接口（避开 page.fetch 和 15s evaluate 限制，优先 H.264 音画合一）
  if (vidId) {
    await fetchDetail(vidId);
  }
  if (!info.usedDetailApi && (Date.now() - tStart) < BUDGET_MS - 5000) {
    let vidWait = 0;
    for (let i = 0; i < 6 && (Date.now() - tStart) < BUDGET_MS - 3000; i++) {
      await new Promise((r) => setTimeout(r, 900));
      const snap = await page.evaluate(() => {
        const v = document.querySelector("video");
        if (v) {
          v.muted = true;
          try { const p = v.play(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
        }
        const direct = v ? [v.currentSrc, v.src, ...Array.from(v.querySelectorAll("source")).map((s) => s.src)].filter((u) => u && !u.startsWith("blob:")) : [];
        const res = performance.getEntriesByType("resource").map((e) => e.name);
        const vidStreams = res.filter((u) => /media-video/i.test(u) && /video\/tos|zjcdn|douyinvod/i.test(u));
        const audStreams = res.filter((u) => /media-audio/i.test(u) && /video\/tos|zjcdn|douyinvod/i.test(u));
        const mp4Fallbacks = res.filter((u) => /video\/tos.*mime_type=video_mp4/i.test(u) && !/media-audio/i.test(u));
        const title = (document.title || "").replace(/\s*-\s*抖音\s*$/, "").trim();
        const descEl = document.querySelector('[data-e2e="detail-video-info"] h1, [data-e2e="video-desc"]');
        const desc = descEl ? (descEl.innerText || "").trim() : "";
        return { title, desc, vidStreams, audStreams, mp4Fallbacks, direct, pageUrl: location.href };
      }).catch(() => null);
      if (!snap) continue;
      info.title = snap.title || info.title;
      info.desc = snap.desc || info.desc;
      info.pageUrl = snap.pageUrl || info.pageUrl;
      info.videoCandidates = [...snap.vidStreams, ...snap.mp4Fallbacks, ...snap.direct].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
      info.audioCandidates = [...snap.audStreams].filter((u, idx, arr) => u && arr.indexOf(u) === idx);
      info.videoUrl = snap.vidStreams[0] || snap.mp4Fallbacks[0] || "";
      info.audioUrl = snap.audStreams[0] || "";
      info.directUrl = snap.direct[0] || "";
      if (info.videoUrl && /media-video/i.test(info.videoUrl)) {
        if (info.audioUrl) break;
        vidWait++;
        if (vidWait >= 3) break;
      } else if (info.videoUrl || info.directUrl) {
        break;
      }
    }
  }
  const meta = await page.evaluate(() => ({
    title: (document.title || "").replace(/\s*-\s*抖音\s*$/, "").trim(),
    pageUrl: location.href,
  })).catch(() => ({ title: "", pageUrl: "" }));
  info.title = info.title || meta.title;
  info.pageUrl = info.pageUrl || meta.pageUrl;
  console.log("__EGO_JSON__" + JSON.stringify(info));
} finally {
  if (!_useWarm && task) await task.finish({ keep: [] });
}
"""
    wrapped_js = _EGO_WARM_DOUYIN_OPEN_JS + f"\nconst targetUrl = {json.dumps(url)};\n" + js.replace("const targetUrl = process.argv[1];\n", "")
    try:
        with _EGO_DOUYIN_WARM_LOCK:
            proc = subprocess.run(
                [str(BIN_EGO_BROWSER), "nodejs"],
                input=wrapped_js,
                capture_output=True,
                text=True,
                timeout=75,
            )
    except Exception as e:
        _update_task(tid, append_log=f"ego-browser 调用失败：{e}")
        return None

    m = re.search(r"__EGO_JSON__(\{.*\})", proc.stdout)
    if not m:
        _update_task(tid, append_log="ego-browser 未获取到视频流（可能遇到验证或未加载完）")
        return None
    try:
        info = json.loads(m.group(1))
    except Exception:
        return None

    v_cands: List[str] = [u for u in (info.get("videoCandidates") or []) if u]
    if not v_cands:
        fallback_v = (info.get("videoUrl") or info.get("directUrl") or "").strip()
        if fallback_v:
            v_cands = [fallback_v]
    a_cands: List[str] = [u for u in (info.get("audioCandidates") or []) if u]
    if not a_cands and info.get("audioUrl"):
        a_cands = [info["audioUrl"]]
    if not v_cands:
        _update_task(tid, append_log="页面与 detail 接口均未捕获到播放流直链，将回退至 yt-dlp。")
        return None
    if info.get("usedDetailApi"):
        _update_task(tid, append_log=f"已通过 aweme/detail 拿到 {len(v_cands)} 个候选 CDN 节点（优先 H.264 音画合一）")

    raw_title = (info.get("title") or info.get("desc") or "douyin_video").strip()
    safe_title = re.sub(r'[\\/:*?"<>|\r\n]+', "_", raw_title).strip(" ._")[:60] or "douyin_video"
    id_m = re.search(r"/video/(\d+)", info.get("pageUrl") or url)
    vid_id = id_m.group(1) if id_m else str(int(time.time()))
    out_mp4 = orig_dir / f"{safe_title}_{vid_id}.mp4"
    tmp_v = orig_dir / f".tmp_{vid_id}_v.mp4"
    tmp_a = orig_dir / f".tmp_{vid_id}_a.m4a"

    _update_task(tid, progress="已拿到播放直链，正在并发分片高速下载…", append_log=f"标题：{raw_title[:45]}")
    dl_headers = [
        "-H", "Referer: https://www.douyin.com/",
        "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    ]
    try:
        if a_cands and BIN_FFMPEG.exists():
            # 视频轨与音频轨并行分片下载
            with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                fv = ex.submit(_fast_download_file, v_cands, tmp_v, dl_headers, 8)
                fa = ex.submit(_fast_download_file, a_cands, tmp_a, dl_headers, 4)
                rv = fv.result()
                ra = fa.result()
            if not rv[0] or not ra[0]:
                raise RuntimeError(f"分轨下载失败（video={rv[4]}, audio={ra[4]}）")
            _update_task(
                tid,
                progress="正在无损合并音视频…",
                append_log=f"视频 {rv[3]/1048576:.2f}MB/{rv[2]:.1f}s（{rv[4]}） · 音频 {ra[3]/1048576:.2f}MB/{ra[2]:.1f}s（{ra[4]}）",
            )
            subprocess.run(
                [str(BIN_FFMPEG), "-y", "-v", "error", "-i", str(tmp_v), "-i", str(tmp_a), "-c", "copy", "-movflags", "+faststart", str(out_mp4)],
                check=True,
                timeout=120,
            )
        else:
            rv = _fast_download_file(v_cands, tmp_v, dl_headers, 8)
            if not rv[0]:
                raise RuntimeError(f"视频下载失败（{rv[4]}）")
            speed_mb = (rv[3] / 1048576) / max(0.01, rv[2])
            _update_task(tid, append_log=f"直链拉取 {rv[3]/1048576:.2f}MB 用时 {rv[2]:.1f}s（{speed_mb:.1f} MB/s · {rv[4]}）")
            tmp_v.replace(out_mp4)

        if not defer_transcode:
            codec = _probe_video_codec(out_mp4)
            fast_mp4 = _transcode_to_h264(tid, out_mp4, codec)
            if fast_mp4:
                fast_mp4.replace(out_mp4)

        size_mb = round(out_mp4.stat().st_size / (1024 * 1024), 2)
        _update_task(tid, append_log=f"下载合并完成：{out_mp4.name}（{size_mb} MB）")
        return out_mp4
    except Exception as e:
        _update_task(tid, append_log=f"直链下载/合并失败：{e}")
        return None
    finally:
        for tp in (tmp_v, tmp_a):
            if tp.exists():
                try:
                    tp.unlink()
                except Exception:
                    pass


def _download_bilibili_via_ego(tid: str, url: str, orig_dir: pathlib.Path) -> Tuple[Optional[pathlib.Path], str]:
    """Download a Bilibili video via logged-in ego-browser same-origin playurl API (bypasses HTTP 412).
    Returns (mp4_path_or_None, comma_or_space_tags_str)."""
    bv_m = re.search(r"(BV[0-9A-Za-z]{8,14})", url or "")
    if not bv_m or not BIN_EGO_BROWSER.exists():
        return None, ""
    bvid = bv_m.group(1)
    _update_task(tid, progress="dl-video 被 B站 412 拦截，正在改用 ego lite 同源接口取直链…", append_log=f"启动 B站同源直链兜底：{bvid}")
    js = f"""
const bvid = {json.dumps(bvid)};
const _space = "wb bili dl " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto("https://www.bilibili.com/", {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 2200));
  const out = await page.evaluate(async (bv) => {{
    try {{
      const v = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${{bv}}`, {{ credentials: "include" }}).then((r) => r.json());
      if (!v || v.code !== 0 || !v.data) return {{ ok: false, error: (v && v.message) || "view 接口失败" }};
      const aid = v.data.aid;
      const cid = v.data.cid;
      const title = String(v.data.title || bv).trim();
      const [pu, tg] = await Promise.all([
        fetch(`https://api.bilibili.com/x/player/playurl?bvid=${{bv}}&cid=${{cid}}&qn=64&fnval=1&platform=html5&high_quality=1`, {{ credentials: "include" }}).then((r) => r.json()),
        fetch(`https://api.bilibili.com/x/tag/archive/tags?bvid=${{bv}}`, {{ credentials: "include" }}).then((r) => r.json()).catch(() => ({{}})),
      ]);
      const durl = (pu && pu.data && pu.data.durl && pu.data.durl[0] && pu.data.durl[0].url) || "";
      if (!durl) return {{ ok: false, error: "未拿到 B站播放直链" }};
      const tags = ((tg && tg.data) || []).map((x) => String(x.tag_name || "").trim()).filter(Boolean).slice(0, 15);
      return {{ ok: true, title, aid, cid, durl, tags }};
    }} catch (e) {{
      return {{ ok: false, error: String(e && e.message || e).slice(0, 120) }};
    }}
  }}, bvid);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: String(e && e.message || e).slice(0, 120) }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=40, task_type="download", task_title=f"B站直链解析：{bvid}")
    if err or not res or not res.get("ok") or not res.get("durl"):
        _update_task(tid, append_log=f"B站同源兜底未拿到直链：{(res or {}).get('error') or err}")
        return None, ""
    safe_title = re.sub(r'[\\/:*?"<>|\r\n]+', "_", str(res.get("title") or bvid)).strip()[:60] or bvid
    out_file = orig_dir / f"{safe_title}_{bvid}.mp4"
    tags_str = " ".join(f"#{t}" for t in (res.get("tags") or []) if t)
    _update_task(tid, progress=f"已拿到 B站直链，正在下载：{safe_title[:24]}…")
    curl_cmd = [
        "curl", "-sSL", "--http1.1", "--fail", "--retry", "2", "--retry-delay", "1",
        "--max-time", "180",
        "--speed-limit", "10000", "--speed-time", "25",
        "-H", "Referer: https://www.bilibili.com/",
        "-H", "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        "-o", str(out_file),
        str(res["durl"]),
    ]
    rc_c, out_c = _run_subprocess_logged(tid, curl_cmd, timeout_sec=200)
    if rc_c != 0 or not out_file.is_file() or out_file.stat().st_size < 16384:
        try:
            if out_file.exists():
                out_file.unlink()
        except Exception:
            pass
        _update_task(tid, append_log=f"B站直链 curl 下载失败（rc={rc_c}）：{out_c[:200]}")
        return None, tags_str
    _update_task(tid, append_log=f"✓ B站同源直链下载成功：{out_file.name}（{out_file.stat().st_size / 1024 / 1024:.1f} MB）")
    return out_file, tags_str


def start_download_and_transcribe_task(
    raw_text: str,
    custom_title: str = "",
    platform_override: str = "",
    metrics: Optional[Dict[str, Any]] = None,
) -> str:
    url = extract_first_url(raw_text)
    if not url:
        raise ValueError("未检测到有效链接，请粘贴包含 http:// 或 https:// 的链接")
    if re.match(r"^https?://(www\.)?(douyin|bilibili|xiaohongshu|youtube)\.com/?$", url.strip(), re.I):
        raise ValueError("检测到的是平台首页链接，不是具体视频链接，已拒绝抓取")
    url_plat = detect_platform_from_url(url)
    platform = url_plat if url_plat != "其他" else (platform_override or url_plat)
    title_hint = custom_title.strip() or url
    if _has_running_task("download", title_hint):
        raise ValueError("该链接已在下载队列中，请勿重复提交")
    tid = _create_task("download", f"抓取素材：{title_hint[:40]}")

    # 提交任务时立刻在「本地视频素材大全」占位（带齐赞/评/藏/转），避免用户点完看不到以为没同步
    def _to_opt_int(v: Any) -> Optional[int]:
        try:
            return int(v) if v is not None and str(v).strip() != "" else None
        except Exception:
            return None

    placeholder_mid: Optional[int] = None
    try:
        ts_init = db.now_iso()
        c_init = db.get_conn()
        cid_init = db._ensure_creator(c_init, "链接采集", platform)
        ex_init = c_init.execute(
            "SELECT id FROM materials WHERE source_url=? AND platform=? AND COALESCE(content_type,'视频')!='新闻定稿' ORDER BY id DESC LIMIT 1",
            (url, platform),
        ).fetchone()
        if ex_init:
            placeholder_mid = int(ex_init["id"])
            c_init.execute(
                "UPDATE materials SET is_deleted=0, title=?, status='downloading', updated_at=? WHERE id=?",
                (title_hint, ts_init, placeholder_mid),
            )
        else:
            cur_init = c_init.execute(
                """
                INSERT INTO materials(
                    creator_id, creator_name, platform, content_type, title, source_url,
                    video_path, transcript_path, duration_sec, published_at,
                    is_viral, is_read, status, transcript_text, transcript_json,
                    created_at, updated_at
                ) VALUES (?, '链接采集', ?, '视频', ?, ?, '', '', 0, ?, 0, 0, 'downloading', '', '[]', ?, ?)
                """,
                (cid_init, platform, title_hint, url, ts_init, ts_init, ts_init),
            )
            placeholder_mid = int(cur_init.lastrowid)
        if metrics and isinstance(metrics, dict) and placeholder_mid:
            m_likes = _to_opt_int(metrics.get("likes"))
            m_comments = _to_opt_int(metrics.get("comments_count"))
            m_collects = _to_opt_int(metrics.get("collects"))
            m_shares = _to_opt_int(metrics.get("shares"))
            m_views = _to_opt_int(metrics.get("views"))
            m_tags = str(metrics.get("tags") or "").strip()[:500]
            m_updates = []
            m_params: List[Any] = []
            for col, val in (("likes", m_likes), ("comments_count", m_comments), ("collects", m_collects), ("shares", m_shares), ("views", m_views)):
                if val is not None:
                    m_updates.append(f"{col}=?")
                    m_params.append(val)
            if m_tags:
                m_updates.append("tags=?")
                m_params.append(m_tags)
            if m_updates:
                m_params.append(placeholder_mid)
                c_init.execute(f"UPDATE materials SET {', '.join(m_updates)} WHERE id=?", tuple(m_params))
        c_init.commit()
        c_init.close()
    except Exception:
        placeholder_mid = None

    def _mark_placeholder_failed() -> None:
        if not placeholder_mid:
            return
        try:
            cf = db.get_conn()
            cf.execute("UPDATE materials SET status='failed', updated_at=? WHERE id=?", (db.now_iso(), placeholder_mid))
            cf.commit()
            cf.close()
        except Exception:
            pass

    def worker() -> None:
        try:
            if not BIN_DL_VIDEO.exists():
                _mark_placeholder_failed()
                _update_task(tid, status="failed", progress="缺少 dl-video", append_log="未找到 ~/.local/bin/dl-video")
                return
            settings = db.get_settings()
            orig_dir = pathlib.Path(settings.get("orig_dir", str(db.DEFAULT_ORIG_DIR)))
            orig_dir.mkdir(parents=True, exist_ok=True)
            mp4_path: Optional[pathlib.Path] = None

            # 抖音链接优先复用预览缓存直链（1-3s 落盘），未命中再走 ego lite 异步同源取链
            deferred_douyin = False
            if platform == "抖音":
                mp4_path = _download_douyin_via_ego_browser(tid, url, orig_dir, defer_transcode=True, title_hint=title_hint)
                deferred_douyin = bool(mp4_path)

            if not mp4_path:
                before_files = set(p.resolve() for p in orig_dir.glob("*.mp4"))
                cmd = [str(BIN_DL_VIDEO)]
                if platform == "抖音":
                    cmd.append("--douyin")
                cmd.extend(["--out", str(orig_dir)])
                # 仅当用户在「设置」里显式配置了 Cookie 来源时才传给本机 yt-dlp（默认 none，绝不擅自读取）
                ck_mode = (settings.get("dl_cookie_mode") or "none").strip().lower()
                ck_file = (settings.get("dl_cookies_file") or "").strip()
                allowed_browsers = {"chrome", "edge", "safari", "chromium", "firefox", "brave"}
                if ck_mode in allowed_browsers:
                    cmd.extend(["--cookies-from-browser", ck_mode])
                    _update_task(tid, append_log=f"使用用户设置的浏览器 Cookie 来源：{ck_mode}")
                elif ck_mode == "file" and ck_file:
                    ck_path = pathlib.Path(ck_file).expanduser()
                    if ck_path.exists() and ck_path.is_file():
                        cmd.extend(["--cookies", str(ck_path)])
                        _update_task(tid, append_log=f"使用用户指定的 cookies.txt：{ck_path.name}")
                    else:
                        _update_task(tid, append_log=f"提示：cookies.txt 路径不存在：{ck_file}")
                cmd.append(url)

                _update_task(tid, progress="正在调用 dl-video 下载原片...")
                rc, out = _run_subprocess_logged(tid, cmd, timeout_sec=300)
                after_files = set(p.resolve() for p in orig_dir.glob("*.mp4"))
                new_files = sorted(after_files - before_files, key=lambda p: p.stat().st_mtime, reverse=True)

                if rc != 0 or not new_files:
                    bili_attempted = False
                    if platform == "B站" or "bilibili.com" in url:
                        bili_attempted = True
                        bili_mp4, bili_tags = _download_bilibili_via_ego(tid, url, orig_dir)
                        if bili_mp4:
                            mp4_path = bili_mp4
                            if bili_tags and placeholder_mid:
                                try:
                                    ct = db.get_conn()
                                    ct.execute("UPDATE materials SET tags=? WHERE id=? AND COALESCE(tags,'')=''", (bili_tags[:500], placeholder_mid))
                                    ct.commit()
                                    ct.close()
                                except Exception:
                                    pass
                    if not mp4_path:
                        hint = ""
                        if bili_attempted:
                            hint = "（B站 dl-video 与同源直链兜底均未完成，常见原因是网络中途断流或平台限流，可稍后点「↻ 重试下载」。）"
                        elif "412" in out:
                            hint = "（平台触发 412 风控拦截，请确认 ego lite 已登录该平台后重试。）"
                        elif "Fresh cookies" in out or "403" in out:
                            hint = "（抖音要求登录态 Cookie：请确认已在 ego lite 登录抖音，或点左下角「设置 → 下载 Cookie 来源」指定 cookies.txt。）"
                        _mark_placeholder_failed()
                        _update_task(tid, status="failed", progress="下载未完成", append_log=f"dl-video 退出码 {rc} {hint}")
                        return
                else:
                    mp4_path = new_files[0]
            _update_task(tid, progress="下载成功，正在离线转逐字稿（必要时并行转码）...", append_log=f"新视频：{mp4_path.name}")

            parsed = None
            codec = _probe_video_codec(mp4_path) if deferred_douyin else ""
            need_transcode = bool(deferred_douyin and codec and codec != "h264" and BIN_FFMPEG.exists())
            if need_transcode and BIN_MP4_TEXT.exists():
                with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
                    ft = ex.submit(_run_subprocess_logged, tid, _mp4_text_cmd(str(mp4_path), orig_dir / "逐字稿"), 600)
                    fc = ex.submit(_transcode_to_h264, tid, mp4_path, codec)
                    rc2, out2 = ft.result()
                    fast_mp4 = fc.result()
                if fast_mp4:
                    fast_mp4.replace(mp4_path)
                if rc2 == 0:
                    m = re.search(r"->\s*(/[^\n]+\.md)", out2)
                    md_path = pathlib.Path(m.group(1).strip()) if m else None
                    if md_path and md_path.exists():
                        parsed = db.parse_mp4_text_markdown(md_path)
            else:
                if BIN_MP4_TEXT.exists():
                    rc2, out2 = _run_subprocess_logged(tid, _mp4_text_cmd(str(mp4_path), orig_dir / "逐字稿"), timeout_sec=600)
                    if rc2 == 0:
                        m = re.search(r"->\s*(/[^\n]+\.md)", out2)
                        md_path = pathlib.Path(m.group(1).strip()) if m else None
                        if md_path and md_path.exists():
                            parsed = db.parse_mp4_text_markdown(md_path)
                if need_transcode:
                    fast_mp4 = _transcode_to_h264(tid, mp4_path, codec)
                    if fast_mp4:
                        fast_mp4.replace(mp4_path)

            ts = db.now_iso()
            c = db.get_conn()
            title = custom_title.strip() or (parsed["title"] if parsed else mp4_path.stem)
            cid = db._ensure_creator(c, "链接采集", platform)
            final_status = "ready" if parsed else "pending"
            ex_row = None
            if placeholder_mid:
                ex_row = c.execute("SELECT id FROM materials WHERE id=?", (placeholder_mid,)).fetchone()
            if not ex_row:
                ex_row = c.execute(
                    "SELECT id FROM materials WHERE source_url=? AND platform=? AND COALESCE(content_type,'视频')!='新闻定稿' ORDER BY id DESC LIMIT 1",
                    (url, platform),
                ).fetchone()
            if ex_row:
                mid = int(ex_row["id"])
                auto_tags = extract_material_tags(title, "链接采集", parsed["transcript_text"] if parsed else "", platform)
                c.execute(
                    """
                    UPDATE materials
                    SET creator_id=?, title=?, video_path=?, transcript_path=?, duration_sec=?,
                        tags=CASE WHEN TRIM(COALESCE(tags,''))='' THEN ? ELSE tags END,
                        is_deleted=0, status=?, transcript_text=?, transcript_json=?, updated_at=?
                    WHERE id=?
                    """,
                    (
                        cid,
                        title,
                        str(mp4_path),
                        parsed["transcript_path"] if parsed else "",
                        parsed["duration_sec"] if parsed else 0,
                        auto_tags,
                        final_status,
                        parsed["transcript_text"] if parsed else "",
                        parsed["transcript_json"] if parsed else "[]",
                        ts,
                        mid,
                    ),
                )
            else:
                auto_tags = extract_material_tags(title, "链接采集", parsed["transcript_text"] if parsed else "", platform)
                cur = c.execute(
                    """
                    INSERT INTO materials(
                        creator_id, creator_name, platform, content_type, title, source_url,
                        video_path, transcript_path, duration_sec, published_at, tags,
                        is_viral, is_read, status, transcript_text, transcript_json,
                        created_at, updated_at
                    ) VALUES (?, '链接采集', ?, '视频', ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
                    """,
                    (
                        cid,
                        platform,
                        title,
                        url,
                        str(mp4_path),
                        parsed["transcript_path"] if parsed else "",
                        parsed["duration_sec"] if parsed else 0,
                        ts,
                        auto_tags,
                        final_status,
                        parsed["transcript_text"] if parsed else "",
                        parsed["transcript_json"] if parsed else "[]",
                        ts,
                        ts,
                    ),
                )
                mid = int(cur.lastrowid)
            if metrics and isinstance(metrics, dict):
                def _to_opt_int(v: Any) -> Optional[int]:
                    try:
                        return int(v) if v is not None and str(v).strip() != "" else None
                    except Exception:
                        return None
                c.execute(
                    """UPDATE materials
                       SET likes=COALESCE(?, likes),
                           comments_count=COALESCE(?, comments_count),
                           collects=COALESCE(?, collects),
                           shares=COALESCE(?, shares),
                           views=COALESCE(?, views)
                       WHERE id=?""",
                    (
                        _to_opt_int(metrics.get("likes")),
                        _to_opt_int(metrics.get("comments_count")),
                        _to_opt_int(metrics.get("collects")),
                        _to_opt_int(metrics.get("shares")),
                        _to_opt_int(metrics.get("views")),
                        mid,
                    ),
                )
            c.commit()
            c.close()
            _update_task(
                tid,
                status="done",
                progress="已入库" + ("并完成逐字稿" if parsed else "（待转写）"),
                result={"material_id": mid, "video_path": str(mp4_path)},
            )
        except PermissionError as e:
            _mark_placeholder_failed()
            hint = (
                "macOS 拦截了后台进程读写「桌面」文件夹（Operation not permitted）。"
                "解决：打开「系统设置 → 隐私与安全性 → 文件与文件夹」，给「Python / 终端 / 谋世工作台」开启「桌面文件夹」权限；"
                "或在工作台「设置」里把原稿目录改到非桌面路径（如 ~/谋世素材）。"
            )
            _update_task(tid, status="failed", progress="缺少桌面权限", append_log=f"{e}\n{hint}")
        except Exception as e:
            _update_task(tid, status="failed", progress="异常", append_log=str(e))

    threading.Thread(target=worker, daemon=True).start()
    return tid


def get_koubo_cut_bin() -> pathlib.Path:
    """粗剪命令可从设置覆盖，便于把分发包部署到其他路径或给别人用。"""
    cfg = (db.get_settings().get("koubo_cut_bin") or "").strip()
    if cfg:
        p = pathlib.Path(os.path.expanduser(cfg))
        if p.is_file() and os.access(p, os.X_OK):
            return p
    return BIN_KOUBO_CUT


def koubo_cut_output_dir(video_path: pathlib.Path) -> pathlib.Path:
    return video_path.parent / "粗剪输出" / f"{video_path.stem}_粗剪"


def list_koubo_cut_outputs(video_path: pathlib.Path) -> List[Dict[str, Any]]:
    d = koubo_cut_output_dir(video_path)
    if not d.is_dir():
        return []
    out = []
    for f in sorted(d.iterdir()):
        if not f.is_file():
            continue
        ext = f.suffix.lower()
        kind = "video" if ext in (".mp4", ".mov", ".m4v") else (
            "subtitle" if ext == ".srt" else ("report" if ext == ".md" else "other")
        )
        out.append({"name": f.name, "size": f.stat().st_size, "kind": kind, "path": str(f)})
    return out


def start_koubo_cut_task(video_path: str, burn_sub: bool = False, gap: Optional[float] = None) -> str:
    p = db.safe_media_path(video_path)
    if not p:
        raise ValueError("视频路径不在允许目录内或文件不存在")
    cut_bin = get_koubo_cut_bin()
    if not (cut_bin.is_file() and os.access(cut_bin, os.X_OK)):
        raise ValueError(f"未找到可执行的粗剪命令：{cut_bin}，请在设置里配置 koubo_cut_bin")
    if _has_running_task("cut", p.name):
        raise ValueError("该视频正在粗剪中，请勿重复启动")
    if gap is not None and not (0.05 <= float(gap) <= 3.0):
        raise ValueError("气口阈值 gap 需在 0.05~3.0 秒之间")
    tid = _create_task("cut", f"离线粗剪：{p.name}")

    def worker() -> None:
        try:
            cmd = [str(cut_bin), str(p)]
            if burn_sub:
                cmd.append("--burn-sub")
            if gap is not None:
                cmd += ["--gap", str(float(gap))]
            _update_task(tid, progress="正在运行本机 0 元离线粗剪 (mlx-whisper + FFmpeg)...")
            rc, out = _run_subprocess_logged(tid, cmd, timeout_sec=900)
            if rc == 0:
                _update_task(
                    tid,
                    status="done",
                    progress="粗剪完成",
                    result={
                        "video_path": str(p),
                        "output_dir": str(koubo_cut_output_dir(p)),
                        "outputs": list_koubo_cut_outputs(p),
                    },
                )
            else:
                _update_task(tid, status="failed", progress="粗剪失败", append_log=f"退出码 {rc}")
        except PermissionError as e:
            hint = (
                "macOS 拦截了后台进程读写「桌面」文件夹（Operation not permitted）。"
                "解决：打开「系统设置 → 隐私与安全性 → 文件与文件夹」，给「Python / 终端 / 谋世工作台」开启「桌面文件夹」权限；"
                "或在工作台「设置」里把原稿目录改到非桌面路径（如 ~/谋世素材）。"
            )
            _update_task(tid, status="failed", progress="缺少桌面权限", append_log=f"{e}\n{hint}")
        except Exception as e:
            _update_task(tid, status="failed", progress="异常", append_log=str(e))

    threading.Thread(target=worker, daemon=True).start()
    return tid


def run_koubo_lint(text: str, strict: bool = True) -> Dict[str, Any]:
    if not text.strip():
        return {"ok": False, "exit_code": 2, "output": "正文为空，没有可质检的内容。"}
    if not BIN_KOUBO_LINT.exists():
        return {"ok": False, "exit_code": 127, "output": "未找到 ~/.local/bin/koubo-lint"}
    with tempfile.NamedTemporaryFile("w", suffix=".md", delete=False, encoding="utf-8") as tf:
        tf.write(text)
        tmp_path = tf.name
    try:
        cmd = [str(BIN_KOUBO_LINT), tmp_path]
        if strict:
            cmd.append("--strict")
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        output = (proc.stdout or "") + ("\n" + proc.stderr if proc.stderr else "")
        return {"ok": proc.returncode == 0, "exit_code": proc.returncode, "output": output.strip()}
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


def fetch_rss_or_hn(source: Dict[str, Any]) -> Tuple[List[Dict[str, Any]], str]:
    url = source["url_or_query"]
    stype = source["source_type"]
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "CreatorWorkbench/1.0 (+local-rss-reader)"},
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = resp.read()
    except Exception as e:
        return [], str(e)

    items: List[Dict[str, Any]] = []
    try:
        if stype == "hn_json":
            j = json.loads(data.decode("utf-8", errors="replace"))
            for hit in j.get("hits", [])[:20]:
                title = (hit.get("title") or "").strip()
                link = (hit.get("url") or f"https://news.ycombinator.com/item?id={hit.get('objectID')}").strip()
                if not title or not link:
                    continue
                pts = int(hit.get("points") or 0)
                cmts = int(hit.get("num_comments") or 0)
                pub = (hit.get("created_at") or "")[:19].replace("T", " ")
                heat = min(98, max(58, int(56 + pts / 25 + cmts / 45)))
                items.append({
                    "title": title,
                    "summary": f"HN 热度 {pts} 分 · {cmts} 评论",
                    "url": link,
                    "heat_score": heat,
                    "published_at": pub,
                    "category": "爆款风向" if pts >= 150 else "行业资讯",
                })
        else:
            root = ET.fromstring(data)
            # Support RSS 2.0 (<item>) and Atom (<entry>)
            rss_items = root.findall(".//item")
            if rss_items:
                for idx, el in enumerate(rss_items[:20]):
                    title = strip_html(el.findtext("title") or "")
                    link = (el.findtext("link") or "").strip()
                    desc = strip_html(el.findtext("description") or "")[:220]
                    pub_raw = (el.findtext("pubDate") or "").strip()
                    pub = _parse_date_str(pub_raw)
                    if not title or not link:
                        continue
                    items.append({
                        "title": title,
                        "summary": desc,
                        "url": link,
                        "heat_score": max(62, 92 - idx * 2),
                        "published_at": pub,
                        "category": "一手动态" if idx < 5 else "行业资讯",
                    })
            else:
                ns = {"a": "http://www.w3.org/2005/Atom"}
                entries = root.findall(".//a:entry", ns) or root.findall(".//entry")
                for idx, el in enumerate(entries[:20]):
                    title = strip_html(el.findtext("a:title", "", ns) or el.findtext("title") or "")
                    link_el = el.find("a:link", ns)
                    if link_el is None:
                        link_el = el.find("link")
                    link = (link_el.attrib.get("href", "") if link_el is not None else "").strip()
                    desc = strip_html(el.findtext("a:summary", "", ns) or el.findtext("a:content", "", ns) or el.findtext("summary") or "")[:220]
                    pub_raw = (el.findtext("a:updated", "", ns) or el.findtext("a:published", "", ns) or el.findtext("updated") or "").strip()
                    pub = pub_raw[:19].replace("T", " ") if len(pub_raw) >= 10 else db.now_iso()
                    if not title or not link:
                        continue
                    items.append({
                        "title": title,
                        "summary": desc,
                        "url": link,
                        "heat_score": max(62, 92 - idx * 2),
                        "published_at": pub,
                        "category": "一手动态" if idx < 5 else "行业资讯",
                    })
    except Exception as e:
        return [], f"解析失败: {e}"
    return items, ""


def _parse_date_str(raw: str) -> str:
    if not raw:
        return db.now_iso()
    try:
        parsed = email.utils.parsedate_to_datetime(raw)
        if parsed.tzinfo is not None:
            parsed = parsed.astimezone()
        return parsed.strftime("%Y-%m-%d %H:%M:%S")
    except Exception:
        return raw[:19].replace("T", " ") if len(raw) >= 10 else db.now_iso()


def fetch_industry_trends(industry: str) -> Dict[str, Any]:
    conn = db.get_conn()
    sources = [dict(r) for r in conn.execute("SELECT * FROM trend_sources WHERE industry=? AND enabled=1", (industry,)).fetchall()]
    conn.close()

    total_new = 0
    online = 0
    errors: List[Dict[str, str]] = []
    ts = db.now_iso()

    for src in sources:
        items, err = fetch_rss_or_hn(src)
        c = db.get_conn()
        if err:
            c.execute(
                "UPDATE trend_sources SET status='offline', last_error=?, last_fetched_at=? WHERE id=?",
                (err[:240], ts, src["id"]),
            )
            errors.append({"source": src["name"], "error": err[:160]})
        else:
            online += 1
            added = 0
            for it in items:
                cur = c.execute(
                    """
                    INSERT OR IGNORE INTO trend_items(
                        source_id, source_name, industry, category, title, summary, url,
                        heat_score, published_at, fetched_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (src["id"], src["name"], industry, it["category"], it["title"], it["summary"], it["url"], it["heat_score"], it["published_at"], ts),
                )
                if cur.rowcount > 0:
                    added += 1
            total_new += added
            c.execute(
                "UPDATE trend_sources SET status='online', last_error='', item_count=?, last_fetched_at=? WHERE id=?",
                (len(items), ts, src["id"]),
            )
        c.commit()
        c.close()

    auto_translated = 0
    if total_new > 0 and db.get_settings().get("ai_provider", "none") != "none":
        try:
            tr = translate_trend_items(industry=industry)
            auto_translated = int(tr.get("translated") or 0)
        except Exception:
            pass

    return {
        "industry": industry,
        "total_sources": len(sources),
        "online_sources": online,
        "added_items": total_new,
        "auto_translated": auto_translated,
        "errors": errors,
        "fetched_at": ts,
    }


_LLM_CALLER_LABELS = {
    "test_llm_connection": "AI 连接测试",
    "translate_trend_items": "AI 热点翻译",
    "generate_trend_angle": "AI 热点切口",
    "generate_script_from_trend": "AI 热点出稿",
    "discover_trend_sources_ai": "AI 发现信源",
    "generate_trend_daily_brief": "AI 每日简报",
    "analyze_material_breakdown": "AI 爆款拆解",
    "generate_research_report": "AI 爆款研究",
    "chat_with_assistant": "AI 主对话 / 技能 / 蒸馏口吻",
    "_call_optional_llm": "AI 辅助生成",
    "do_POST": "AI 复盘 / 接口直调",
}

_EGO_CALLER_META = {
    "search_xiaohongshu_via_ego": ("search", "小红书搜索"),
    "search_bilibili_videos_via_ego": ("search", "B站搜视频"),
    "search_douyin_videos_via_ego": ("search", "抖音搜视频"),
    "fetch_douyin_favorites_via_ego": ("creator", "拉取抖音收藏夹"),
    "fetch_url_top_comments_via_ego": ("creator", "抓取链接热评"),
    "fetch_material_comments_via_ego": ("creator", "抓取素材评论"),
    "resolve_author_url_from_video_via_ego": ("creator", "反查作者主页"),
    "fetch_creator_profile_and_works_via_ego": ("creator", "对标抓爆款 / 刷粉丝"),
}


def _safe_host_from_url(raw_url: str) -> str:
    try:
        from urllib.parse import urlparse
        return urlparse(raw_url).netloc or raw_url[:48]
    except Exception:
        return ""


def _call_llm_with_error(system_prompt: str, user_prompt: str, override: Optional[Dict[str, str]] = None, timeout_sec: int = 45, json_mode: bool = False, log_label: str = "") -> Tuple[Optional[str], str]:
    """Invoke an OpenAI-compatible LLM, log every call into tasks(task_type='llm'), and return (content, error_message)."""
    s = dict(db.get_settings())
    if override:
        for k, v in override.items():
            if v is not None and v != "":
                s[k] = str(v)
    provider = s.get("ai_provider", "none")
    base_url = s.get("ai_base_url", "").strip().rstrip("/")
    api_key = s.get("ai_api_key", "").strip()
    model = s.get("ai_model", "").strip()
    if provider == "none":
        return None, ""

    caller_name = ""
    try:
        frame = inspect.currentframe()
        if frame and frame.f_back:
            caller_name = frame.f_back.f_code.co_name
            if caller_name == "_call_optional_llm" and frame.f_back.f_back:
                caller_name = frame.f_back.f_back.f_code.co_name
    except Exception:
        pass
    label = log_label or _LLM_CALLER_LABELS.get(caller_name, f"AI 调用：{caller_name or 'llm'}")
    tid = _create_task("llm", f"{label}（{model or '未填模型'}）")
    t0 = time.time()
    host = _safe_host_from_url(base_url)

    if not base_url or not model:
        msg = "接口地址或模型名称为空，请在「设置」里补全。"
        _update_task(tid, status="failed", progress="配置缺失", append_log=msg)
        return None, msg
    if not base_url.endswith("/chat/completions"):
        base_url = base_url + "/chat/completions"

    _update_task(
        tid,
        progress=f"调用 {model}",
        append_log=f"来源：{caller_name or 'unknown'} | 网关：{host} | 模型：{model} | 输入 {len(system_prompt) + len(user_prompt)} 字",
    )

    body_obj: Dict[str, Any] = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.4 if json_mode else 0.6,
    }
    if json_mode:
        body_obj["response_format"] = {"type": "json_object"}
    payload = json.dumps(body_obj).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    last_err = ""
    for attempt in range(3):
        req = urllib.request.Request(base_url, data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
            content = data["choices"][0]["message"]["content"]
            ms = int((time.time() - t0) * 1000)
            _update_task(
                tid,
                status="done",
                progress=f"完成 ({ms}ms)",
                append_log=f"调用成功，耗时 {ms}ms，输出 {len(content or '')} 字（尝试 {attempt + 1} 次）",
            )
            return content, ""
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", errors="replace")[:260]
            except Exception:
                pass
            if e.code == 401:
                msg = f"HTTP 401：API Key 无效或已过期。{body}"
                _update_task(tid, status="failed", progress="鉴权失败 401", append_log=msg)
                return None, msg
            if e.code == 404:
                msg = f"HTTP 404：接口地址或模型名不存在，请检查 Base URL。{body}"
                _update_task(tid, status="failed", progress="接口 404", append_log=msg)
                return None, msg
            last_err = f"HTTP {e.code}：{body}"
        except Exception as e:
            last_err = f"连接失败：{e}"
        if attempt < 2 and _is_transient_llm_err(last_err):
            _update_task(tid, append_log=f"第 {attempt + 1} 次波动，准备重试：{last_err[:180]}")
            time.sleep(0.8 * (attempt + 1))
            continue
        break
    friendly = _friendly_llm_err(last_err)
    ms = int((time.time() - t0) * 1000)
    _update_task(tid, status="failed", progress=f"失败 ({ms}ms)", append_log=f"最终失败，耗时 {ms}ms：{friendly[:600]}")
    return None, friendly


def _is_transient_llm_err(msg: str) -> bool:
    """Detect flaky network / proxy-egress errors that often succeed on retry."""
    low = (msg or "").lower()
    return any(k in low for k in (
        "location is not supported", "failed_precondition", "handshake operation timed out",
        "eof occurred", "timed out", "connection reset", "connection aborted",
        "temporarily unavailable", "http 429", "http 500", "http 502", "http 503", "http 504",
    ))


def _friendly_llm_err(msg: str) -> str:
    """Translate Google's region-block 400 into an actionable Chinese hint."""
    low = (msg or "").lower()
    if "location is not supported" in low or "failed_precondition" in low:
        return (
            "HTTP 400：Google 接口拒绝当前网络出口所在地区（User location is not supported）。"
            "这不是工作台代码或 Key 填错，重试只是偶尔成功、并不稳定。"
            "根治办法：点左下角「设置」，把接口换成国内可直连的兼容服务——"
            "DeepSeek（地址 https://api.deepseek.com/v1，模型 deepseek-chat）"
            "或通义（地址 https://dashscope.aliyuncs.com/compatible-mode/v1，模型 qwen-plus），"
            "只消耗你所接 API 的 token，其他环节仍全部 0 元。"
        )
    return msg


def _call_optional_llm(system_prompt: str, user_prompt: str) -> Optional[str]:
    text, _ = _call_llm_with_error(system_prompt, user_prompt)
    return text


def test_llm_connection(override: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
    import time
    t0 = time.time()
    ov = dict(override or {})
    if ov.get("ai_provider") in (None, "", "none"):
        ov["ai_provider"] = "openai_compat"
    reply, err = _call_llm_with_error(
        "你是连通性测试助手。",
        "请只回复：连接成功",
        override=ov,
        timeout_sec=12,
    )
    ms = int((time.time() - t0) * 1000)
    if err:
        return {"ok": False, "error": err, "latency_ms": ms}
    return {"ok": True, "reply": (reply or "").strip()[:120], "latency_ms": ms}


def _has_english_text(s: str) -> bool:
    txt = (s or "").strip()
    if not txt:
        return False
    latin = len(re.findall(r"[A-Za-z]", txt))
    cjk = len(re.findall(r"[\u4e00-\u9fff]", txt))
    return latin >= 4 and latin > cjk


def translate_trend_items(industry: str = "", item_ids: Optional[List[int]] = None) -> Dict[str, Any]:
    """Batch-translate foreign trend items into simplified Chinese and cache in SQLite."""
    conn = db.get_conn()
    if item_ids:
        ph = ",".join("?" for _ in item_ids)
        rows = [dict(r) for r in conn.execute(f"SELECT id, title, summary, title_zh, summary_zh FROM trend_items WHERE id IN ({ph})", item_ids).fetchall()]
    elif industry:
        rows = [dict(r) for r in conn.execute("SELECT id, title, summary, title_zh, summary_zh FROM trend_items WHERE industry=? ORDER BY heat_score DESC LIMIT 40", (industry,)).fetchall()]
    else:
        rows = [dict(r) for r in conn.execute("SELECT id, title, summary, title_zh, summary_zh FROM trend_items ORDER BY fetched_at DESC LIMIT 40").fetchall()]

    todo = [
        r for r in rows
        if (not (r.get("title_zh") or "").strip() and _has_english_text(r.get("title", "")))
        or (not (r.get("summary_zh") or "").strip() and _has_english_text(r.get("summary", "")))
    ]
    if not todo:
        conn.close()
        return {"translated": 0, "skipped": len(rows), "message": "当前条目已是中文或已翻译缓存"}

    # 分批翻译（每批最多 12 条，降低单次失败风险）
    translated_cnt = 0
    last_err = ""
    for i in range(0, len(todo), 12):
        batch = todo[i:i + 12]
        payload = [
            {"id": r["id"], "title": r["title"], "summary": (r.get("summary") or "")[:360]}
            for r in batch
        ]
        sys_p = (
            "你是专业科技/商业编辑。请把输入的 JSON 数组中每条资讯的 title 和 summary 准确自然地翻译成简体中文（专有名词如 AI、OpenAI、LLM、Apple 可保留）。"
            "严格只返回 JSON 数组，每个对象包含 id, title_zh, summary_zh 三个字段，不要任何 markdown 代码块或多余说明。"
        )
        raw, err = _call_llm_with_error(sys_p, json.dumps(payload, ensure_ascii=False))
        if err or not raw:
            last_err = err or "大模型未返回内容"
            continue
        try:
            m = re.search(r"\[.*\]", raw, re.DOTALL)
            if not m:
                last_err = "译文格式非 JSON 数组"
                continue
            arr = json.loads(m.group(0))
            for obj in arr:
                iid = int(obj.get("id") or 0)
                tzh = str(obj.get("title_zh") or "").strip()
                szh = str(obj.get("summary_zh") or "").strip()
                if iid and (tzh or szh):
                    conn.execute(
                        "UPDATE trend_items SET title_zh=COALESCE(NULLIF(?, ''), title_zh), summary_zh=COALESCE(NULLIF(?, ''), summary_zh) WHERE id=?",
                        (tzh, szh, iid),
                    )
                    translated_cnt += 1
            conn.commit()
        except Exception as e:
            last_err = str(e)
    conn.close()
    if translated_cnt == 0 and last_err:
        raise ValueError(f"翻译失败：{last_err}")
    return {"translated": translated_cnt, "total_todo": len(todo), "error": last_err}


def generate_trend_angle(item: Dict[str, Any]) -> Dict[str, Any]:
    llm_raw, llm_err = _call_llm_with_error(
        "你是中文自媒体选题专家。根据这条热点新闻，严格返回 JSON，包含字段: why(一句话说明为什么值得聊), hooks(3个直接能开拍的反差开场钩子字符串数组), skeleton(4条口播骨架字符串数组)。大白话短句。",
        f"标题：{item['title']}\n来源：{item['source_name']}\n摘要：{item.get('summary','')}\n链接：{item.get('url','')}",
    )
    if llm_raw:
        try:
            m = re.search(r"\{.*\}", llm_raw, re.DOTALL)
            if m:
                parsed = json.loads(m.group(0))
                if parsed.get("hooks") and parsed.get("skeleton"):
                    parsed["mode"] = "llm"
                    return parsed
        except Exception:
            pass
    angle = {
        "mode": "local_rule",
        "why": f"来自「{item['source_name']}」，当前热度 {item['heat_score']}，属于「{item['category']}」信号。" + (f"（模型调用失败：{llm_err}）" if llm_err else ""),
        "hooks": [
            f"别光看热闹：「{item['title'][:28]}」这件事，真正影响普通人的是这 1 点。",
            f"一句话看懂「{item['title'][:26]}」：到底是真的机会还是又一波焦虑？",
            f"刚刷到这条动态，我马上想到了 1 个你明天就能用上的实操角度。",
        ],
        "skeleton": [
            "反差开场：用一句话翻译标题人话",
            "核心事实：只讲官方/一手信息里确认的部分",
            "对你的影响：给 1 个马上能试的动作或避坑提示",
            "结尾定调：抛二选一问题引导评论区站队",
        ],
    }
    return angle


def _parse_llm_json(raw: str) -> Dict[str, Any]:
    """Robustly parse JSON object from LLM output, handling markdown fences and trailing commas."""
    txt = (raw or "").strip()
    txt = re.sub(r"^```(?:json)?\s*", "", txt, flags=re.IGNORECASE)
    txt = re.sub(r"\s*```$", "", txt)
    m = re.search(r"\{.*\}", txt, re.DOTALL)
    candidate = m.group(0) if m else txt
    try:
        return json.loads(candidate)
    except json.JSONDecodeError:
        cleaned = re.sub(r",\s*([}\]])", r"\1", candidate)
        return json.loads(cleaned)


def _parse_cn_count(raw: Any) -> Optional[int]:
    s = str(raw or "").strip().replace(",", "").replace(" ", "")
    if not s:
        return None
    m = re.search(r"([\d.]+)\s*(亿|万|w|W|k|K)?", s)
    if not m:
        return None
    val = float(m.group(1))
    unit = m.group(2) or ""
    if unit == "亿":
        val *= 100_000_000
    elif unit in ("万", "w", "W"):
        val *= 10_000
    elif unit in ("k", "K"):
        val *= 1_000
    return int(round(val))


def _run_ego_js(js_code: str, timeout_sec: int = 45, task_type: str = "", task_title: str = "") -> Tuple[Optional[Dict[str, Any]], str]:
    """Run read-only visible DOM inspection via user's installed ego-browser (stops on login/CAPTCHA) and log to tasks table."""
    caller_name = ""
    try:
        frame = inspect.currentframe()
        if frame and frame.f_back:
            caller_name = frame.f_back.f_code.co_name
    except Exception:
        pass
    def_type, def_label = _EGO_CALLER_META.get(caller_name, ("creator", f"浏览器抓取：{caller_name or 'ego'}"))
    t_type = task_type or def_type
    t_title = task_title or def_label
    tid = _create_task(t_type, t_title)
    t0 = time.time()
    _update_task(tid, progress="正在通过 Ego Lite 读取页面…", append_log=f"调用函数：{caller_name or 'unknown'} | 超时上限：{timeout_sec}s")

    if not BIN_EGO_BROWSER.exists():
        msg = "未检测到本机 ego-browser（请先打开 Ego Lite 完成引导）"
        _update_task(tid, status="failed", progress="缺少 ego-browser", append_log=msg)
        return None, msg
    try:
        proc = subprocess.run(
            [str(BIN_EGO_BROWSER), "nodejs"],
            input=js_code,
            capture_output=True,
            text=True,
            timeout=timeout_sec,
        )
    except subprocess.TimeoutExpired:
        msg = "ego-browser 页面读取超时"
        _update_task(tid, status="failed", progress="读取超时", append_log=msg)
        return None, msg
    except Exception as e:
        msg = f"ego-browser 调用失败：{e}"
        _update_task(tid, status="failed", progress="调用失败", append_log=msg)
        return None, msg

    ms = int((time.time() - t0) * 1000)
    m = re.search(r"__WB_JSON__(\{.*\})", proc.stdout or "", re.DOTALL)
    if not m:
        raw_err = ((proc.stderr or "") + "\n" + (proc.stdout or "")).strip()
        first_err = next(
            (ln.strip() for ln in raw_err.splitlines() if ln.strip() and not ln.strip().startswith("at ") and not ln.strip().startswith("[")),
            raw_err[-240:] if raw_err else "页面未就绪",
        )
        msg = f"未拿到页面结果：{first_err[:240]}"
        _update_task(tid, status="failed", progress=f"失败 ({ms}ms)", append_log=msg)
        return None, msg
    try:
        parsed = json.loads(m.group(1))
    except Exception as e:
        msg = f"JSON 解析失败：{e}"
        _update_task(tid, status="failed", progress="解析失败", append_log=msg)
        return None, msg

    if isinstance(parsed, dict) and parsed.get("blocked"):
        bmsg = str(parsed.get("error") or "遇到登录或验证码，已停止")
        _update_task(tid, status="failed", progress="遇到验证/登录", append_log=f"耗时 {ms}ms | {bmsg}")
    elif isinstance(parsed, dict) and parsed.get("ok") is False:
        emsg = str(parsed.get("error") or "脚本执行未成功")
        _update_task(tid, status="failed", progress=f"失败 ({ms}ms)", append_log=f"耗时 {ms}ms | {emsg}")
    else:
        cnt = None
        if isinstance(parsed, dict):
            for k in ("items", "works", "comments"):
                if isinstance(parsed.get(k), list):
                    cnt = len(parsed[k])
                    break
        summary = f"读取完成，耗时 {ms}ms" + (f"，捕获 {cnt} 条记录" if cnt is not None else "")
        _update_task(tid, status="done", progress=f"完成 ({ms}ms)", append_log=summary)
    return parsed, ""


def search_xiaohongshu_via_ego(keyword: str, sort: str = "likes", limit: int = 50) -> Dict[str, Any]:
    """Search public Xiaohongshu notes/videos via user's authorized ego-browser session.
    Strictly read-only and stops on login wall or CAPTCHA."""
    import urllib.parse
    kw = (keyword or "").strip()
    if not kw:
        return {"ok": False, "error": "请输入搜索关键词", "items": []}
    if not BIN_EGO_BROWSER.exists():
        return {"ok": False, "error": "未检测到本机 ego-browser", "items": []}
    search_url = f"https://www.xiaohongshu.com/search_result?keyword={urllib.parse.quote(kw)}&source=web_search_result_notes"
    if sort == "likes":
        search_url += "&sort=popularity_descending"
    max_n = max(4, min(60, int(limit or 30)))
    js = f"""
const targetUrl = {json.dumps(search_url)};
const maxItems = {max_n};
const _space = "wb xhs search " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto(targetUrl, {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 3400));
  for (let i = 0; i < 3; i++) {{
    await page.evaluate(() => window.scrollBy(0, 950));
    await new Promise((r) => setTimeout(r, 1200));
  }}
  const out = await page.evaluate((lim) => {{
    const bodyTxt = (document.body?.innerText || "").slice(0, 900);
    if (/安全验证|拖动滑块|人机验证|扫码登录|请先登录/.test(bodyTxt) && document.querySelectorAll("section.note-item").length === 0) {{
      return {{ ok: false, blocked: true, error: "小红书需要你在 Ego Lite 中先登录或完成验证，已自动停止。", items: [] }};
    }}
    const cards = [...document.querySelectorAll("section.note-item, .note-item")];
    const items = [];
    const seen = new Set();
    for (const c of cards) {{
      const a = c.querySelector('a.cover, a[href*="/search_result/"], a[href*="/explore/"]');
      if (!a || !a.href) continue;
      const href = a.href.split("?")[0];
      if (seen.has(href)) continue;
      seen.add(href);
      const titEl = c.querySelector(".title span, .title, .footer .title");
      const title = (titEl?.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 100);
      const authEl = c.querySelector(".author .name, .name");
      const author = (authEl?.innerText || "小红书博主").trim().slice(0, 32);
      const likeEl = c.querySelector(".like-wrapper .count, .count");
      const likes_text = (likeEl?.innerText || "0").trim();
      const img = c.querySelector("img");
      const cov = img ? (img.currentSrc || img.src || "") : "";
      if (title || cov) {{
        items.push({{
          title: title || "小红书笔记",
          url: href,
          author,
          likes_text,
          cover: cov.startsWith("//") ? "https:" + cov : cov,
        }});
      }}
      if (items.length >= lim) break;
    }}
    return {{ ok: true, blocked: false, items }};
  }}, maxItems);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "抖音页面脚本异常：" + String(e && e.message || e).slice(0, 200), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=55, task_type="search", task_title=f"小红书搜索：{kw[:30]}")
    if err:
        return {"ok": False, "error": f"小红书搜索失败：{err}", "items": [], "search_url": search_url}
    if not res or res.get("blocked"):
        return {"ok": False, "error": (res or {}).get("error") or "小红书遇到登录或验证拦截，已停止。", "items": [], "search_url": search_url}
    items = []
    for it in (res.get("items") or []):
        lk = _parse_cn_count(it.get("likes_text")) or 0
        t_str = str(it.get("title") or "小红书笔记")
        xhs_tags = []
        for m in re.finditer(r"#([^\s#@]+)", t_str):
            tg = m.group(1).strip()
            if tg and tg not in xhs_tags:
                xhs_tags.append(tg)
        items.append({
            "platform": "小红书",
            "title": t_str,
            "author": it.get("author") or "小红书博主",
            "likes": lk,
            "likes_text": str(it.get("likes_text") or _fmt_cn_count(lk)),
            "metric_label": "赞",
            "tags": xhs_tags[:15],
            "cover": it.get("cover") or "",
            "url": it.get("url") or "",
        })
    if sort == "likes":
        items.sort(key=lambda x: x["likes"], reverse=True)
    return {"ok": True, "platform": "小红书", "items": items, "search_url": search_url}


def search_bilibili_videos_via_ego(keyword: str, limit: int = 8) -> List[Dict[str, Any]]:
    """Search real public Bilibili viral videos (covers, play counts, authors) via visible ego-browser DOM."""
    import urllib.parse
    kw = (keyword or "").strip()
    if not kw or not BIN_EGO_BROWSER.exists():
        return []
    url = f"https://search.bilibili.com/video?keyword={urllib.parse.quote(kw)}&order=click"
    js = f"""
const targetUrl = {json.dumps(url)};
const maxItems = {int(limit)};
const _space = "wb bili search " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto(targetUrl, {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 3200));
  const out = await page.evaluate(async (lim) => {{
    const txt = (document.body?.innerText || "").slice(0, 600);
    if (/验证码|人机验证|安全验证/.test(txt)) return {{ ok: false, blocked: true, items: [] }};
    const cards = [...document.querySelectorAll(".bili-video-card")].slice(0, lim);
    const items = cards.map((c) => {{
      const a = c.querySelector("a[href*='/video/BV']");
      const img = c.querySelector("img");
      const tit = c.querySelector(".bili-video-card__info--tit");
      const auth = c.querySelector(".bili-video-card__info--author");
      const dur = c.querySelector(".bili-video-card__stats__duration");
      const stats = [...c.querySelectorAll(".bili-video-card__stats--item")].map(s => (s.innerText || "").trim());
      const cov = img ? (img.currentSrc || img.src || "") : "";
      const href = a ? a.href.split("?")[0] : "";
      const bvm = href.match(/(BV[0-9A-Za-z]{{8,14}})/);
      return {{
        title: tit ? tit.innerText.trim() : "",
        url: href,
        bvid: bvm ? bvm[1] : "",
        cover: cov.startsWith("//") ? "https:" + cov : cov,
        author: auth ? auth.innerText.trim() : "",
        views_text: stats[0] || "",
        duration: dur ? dur.innerText.trim() : "",
        tags: [],
      }};
    }}).filter((x) => x.title && x.url);
    await Promise.all(items.map(async (it) => {{
      if (!it.bvid) return;
      try {{
        const r = await fetch(`https://api.bilibili.com/x/tag/archive/tags?bvid=${{it.bvid}}`, {{ credentials: "include" }});
        if (!r.ok) return;
        const d = await r.json();
        if (d && d.code === 0 && Array.isArray(d.data)) {{
          it.tags = d.data.map((t) => String(t.tag_name || "").trim()).filter(Boolean).slice(0, 10);
        }}
      }} catch (_) {{}}
    }}));
    return {{ ok: true, blocked: false, items }};
  }}, maxItems);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "B站页面脚本异常：" + String(e && e.message || e).slice(0, 200), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=40, task_type="search", task_title=f"B站搜视频：{kw[:30]}")
    if err or not res or res.get("blocked") or not res.get("ok"):
        return []
    out: List[Dict[str, Any]] = []
    for it in (res.get("items") or [])[:limit]:
        t_str = str(it.get("title", "") or "")
        b_tags = [str(tg).lstrip("#").strip() for tg in (it.get("tags") or []) if str(tg).strip()]
        for m in re.finditer(r"#([^\s#@]+)", t_str):
            tg = m.group(1).strip()
            if tg and tg not in b_tags:
                b_tags.append(tg)
        out.append({
            "title": t_str,
            "url": it.get("url", ""),
            "cover": it.get("cover", ""),
            "author": it.get("author", ""),
            "views_text": it.get("views_text", ""),
            "views": _parse_cn_count(it.get("views_text")) or 0,
            "duration": it.get("duration", ""),
            "tags": b_tags[:15],
        })
    return out


def _fmt_cn_count(n: Any) -> str:
    try:
        v = int(n or 0)
    except Exception:
        return "0"
    if v >= 10000:
        return f"{v / 10000:.1f}万"
    return str(v)


def search_douyin_videos_via_ego(keyword: str, sort: str = "likes", limit: int = 50, dur_filter: str = "all") -> Dict[str, Any]:
    """Search public Douyin videos inside user's logged-in ego-browser session via same-origin XHR
    so page's own signing layer signs requests. Excludes photo notes and supports server-side dur_filter.
    Default sort_type=1 (最多点赞). Strictly stops on verify_check / service_empty."""
    import urllib.parse
    kw = (keyword or "").strip()
    if not kw:
        return {"ok": False, "error": "请输入搜索关键词", "items": []}
    if not BIN_EGO_BROWSER.exists():
        return {"ok": False, "error": "未找到本机 ego-browser，无法自动读取抖音搜索结果", "items": []}
    sort_type = 2 if sort == "latest" else (0 if sort == "default" else 1)
    df = str(dur_filter or "all").strip().lower()
    search_page_url = f"https://www.douyin.com/search/{urllib.parse.quote(kw)}?type=video"
    js = _EGO_WARM_DOUYIN_OPEN_JS + f"""
const keyword = {json.dumps(kw)};
const targetCount = {int(limit)};
const sortType = {int(sort_type)};
const durFilter = {json.dumps(df)};
const tStart = Date.now();
const BUDGET_MS = 68000;
const _warm = await _openWarmDouyinPage();
const page = _warm.page;
try {{
  if (!_warm.onDouyin) {{
    console.log("__WB_JSON__" + JSON.stringify({{ ok: false, blocked: true, error: "打开抖音页面超时，请稍后重试", items: [] }}));
  }} else {{
  const headText = await page.evaluate(() => (document.title + " " + (document.body?.innerText || "").slice(0, 600))).catch(() => "");
  if (/验证码中间页|拖动滑块|人机验证|安全验证/.test(headText)) {{
    console.log("__WB_JSON__" + JSON.stringify({{ ok: false, blocked: true, error: "抖音弹出验证码，请先在 Ego Lite 手动完成验证后再试", items: [] }}));
  }} else {{
    if (!_warm.reused) await new Promise((r) => setTimeout(r, 1200));
    const BASE = "device_platform=webapp&aid=6383&channel=channel_pc_web";
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const get = async (url) => {{
      const rem = BUDGET_MS - (Date.now() - tStart);
      if (rem < 4000) return {{ __blocked: true, raw: "总耗时预算已用完" }};
      try {{
        const r = await page.fetch(url, {{ timeout: Math.min(18000, rem - 1000) }});
        if (!r || !r.ok) return {{ __blocked: true, raw: "HTTP " + (r ? r.status : "ERR") }};
        return JSON.parse(r.body || "{{}}");
      }} catch (e) {{
        const em = String(e && e.message || e);
        return {{ __blocked: true, raw: /timed out/i.test(em) ? "请求超时" : em.slice(0, 120) }};
      }}
    }};
    const items = [];
    const seen = new Set();
    let offset = 0;
    let sid = "";
    let scanned = 0;
    let out = {{ ok: true, blocked: false, scanned: 0, items }};
    const maxPages = durFilter !== "all" ? 14 : 8;
    const matchDur = (s) => {{
      if (!durFilter || durFilter === "all") return true;
      if (s <= 0) return false;
      if (durFilter === "le60") return s <= 60;
      if (durFilter === "60_180") return s > 60 && s <= 180;
      if (durFilter === "180_600") return s > 180 && s <= 600;
      if (durFilter === "gt600") return s > 600;
      return true;
    }};
    for (let p = 0; p < maxPages && items.length < targetCount; p++) {{
      if ((Date.now() - tStart) > BUDGET_MS - 3000) break;
      const size = offset ? 10 : 20;
      const apiUrl = `https://www.douyin.com/aweme/v1/web/search/item/?${{BASE}}&search_channel=aweme_video_web&keyword=${{encodeURIComponent(keyword)}}&sort_type=${{sortType}}&offset=${{offset}}&count=${{size}}&search_id=${{sid}}`;
      const d = await get(apiUrl);
      const nil = d && d.search_nil_info && d.search_nil_info.search_nil_type;
      if (!d || d.__blocked || nil === "verify_check") {{
        if (items.length > 0) break;
        const isTimeout = d && /超时|预算|timed out/i.test(String(d.raw || ""));
        out = {{
          ok: false,
          blocked: true,
          error: isTimeout
            ? "抖音搜索响应过慢（" + d.raw + "），请稍后重试；若打开抖音有滑块请先处理。"
            : "抖音弹出验证拦截或请求失败（" + ((d && d.raw) || "verify_check") + "），请先在 ego lite 浏览器打开抖音完成验证后再试",
          items,
        }};
        break;
      }}
    if (d.status_code && Number(d.status_code) !== 0) {{
      const msg = d.status_msg || ("错误码 " + d.status_code);
      out = {{ ok: false, need_login: Number(d.status_code) === 2483, error: "抖音提示：" + msg + "（请先在 ego lite 浏览器打开抖音登录或处理后再试）", items }};
      break;
    }}
    if (nil === "service_empty" && !items.length && !scanned) {{
      out = {{ ok: false, throttled: true, error: "搜索返回空（可能短时间搜太多次被临时限流），请停半小时再试", items: [] }};
      break;
    }}
    const list = (d.data || []).map((x) => x && x.aweme_info).filter(Boolean);
    scanned += list.length;
    for (const a of list) {{
      if (!a.aweme_id || seen.has(a.aweme_id)) continue;
      seen.add(a.aweme_id);
      const st = a.statistics || {{}};
      const au = a.author || {{}};
      const durMs = a.duration || (a.video && a.video.duration) || 0;
      const durS = Math.round(durMs / 1000);
      const imgList = Array.isArray(a.images) ? a.images : [];
      const isNote = Boolean(imgList.length > 0 || Number(a.aweme_type) === 68 || Number(a.aweme_type) === 2 || durS <= 0);
      if (isNote) continue;
      if (!matchDur(durS)) continue;
      const coverList = (a.video && a.video.cover && a.video.cover.url_list) || [];
      const rawDesc = String(a.desc || "");
      const tagList = [];
      if (Array.isArray(a.text_extra)) {{
        for (const te of a.text_extra) {{
          const hn = te && te.hashtag_name ? String(te.hashtag_name).trim() : "";
          if (hn && !tagList.includes(hn)) tagList.push(hn);
        }}
      }}
      for (const hm of rawDesc.matchAll(/#([^\\s#@]+)/g)) {{
        const tg = hm && hm[1] ? String(hm[1]).trim() : "";
        if (tg && !tagList.includes(tg)) tagList.push(tg);
      }}
      const _vid = a.video || {{}};
      const _brs = (Array.isArray(_vid.bit_rate) ? _vid.bit_rate : [])
        .filter((b) => b && b.is_bytevc1 === 0 && b.format !== "dash" && b.play_addr && Array.isArray(b.play_addr.url_list) && b.play_addr.url_list.length)
        .sort((x, y) => (x.bit_rate || 0) - (y.bit_rate || 0));
      const _surls = [];
      for (const b of _brs) for (const u of b.play_addr.url_list) if (u && !/media-video/i.test(u) && !_surls.includes(u)) _surls.push(u);
      const _paH = (_vid.play_addr_h264 && _vid.play_addr_h264.url_list) || [];
      for (const u of _paH) if (u && !/media-video/i.test(u) && !_surls.includes(u)) _surls.push(u);
      const _pa = (_vid.play_addr && _vid.play_addr.url_list) || [];
      for (const u of _pa) if (u && !/media-video/i.test(u) && !_surls.includes(u)) _surls.push(u);
      items.push({{
        video_id: a.aweme_id,
        title: rawDesc.replace(/\\s+/g, " ").trim().slice(0, 90) || ("抖音视频 " + a.aweme_id),
        tags: tagList.slice(0, 20),
        author: au.nickname || "抖音博主",
        followers: au.follower_count || 0,
        digg: st.digg_count || 0,
        collect: st.collect_count || 0,
        comment: st.comment_count || 0,
        share: st.share_count || 0,
        duration_s: durS,
        cover: coverList[0] || "",
        create_time: a.create_time || 0,
        stream_urls: _surls.slice(0, 8),
        url: "https://www.douyin.com/video/" + a.aweme_id,
      }});
    }}
    out.scanned = scanned;
    if (!d.has_more || !list.length) break;
    offset = d.cursor || (offset + list.length);
    sid = (d.log_pb && d.log_pb.impr_id) || sid;
    if (items.length < targetCount && (Date.now() - tStart) < BUDGET_MS - 3000) await sleep(600);
  }}
  console.log("__WB_JSON__" + JSON.stringify(out));
  }}
  }}
}} catch (e) {{
  const em = String(e && e.message || e);
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: /timed out/i.test(em) ? "抖音页面响应超时，请稍后重试" : ("抖音页面脚本异常：" + em.slice(0, 140)), items: [] }}));
}}
"""
    with _EGO_DOUYIN_WARM_LOCK:
        res, err = _run_ego_js(js, timeout_sec=95, task_type="search", task_title=f"抖音搜视频：{kw[:30]}")
    if err:
        return {"ok": False, "error": f"读取抖音搜索接口失败：{err}", "items": []}
    if not res:
        return {"ok": False, "error": "未获取到抖音搜索结果（请确认 ego lite 已登录抖音）", "items": []}
    if res.get("blocked") or res.get("throttled") or res.get("need_login") or not res.get("ok"):
        return {
            "ok": False,
            "blocked": bool(res.get("blocked")),
            "need_login": bool(res.get("need_login")),
            "error": res.get("error") or "未拿到结果",
            "items": [],
        }
    raw_items = res.get("items") or []
    now_ts = time.time()
    cleaned = []
    for it in raw_items:
        vid_s = str(it.get("video_id") or "").strip()
        s_urls = [str(u).strip() for u in (it.get("stream_urls") or []) if u and "/media-video" not in str(u).lower()]
        if vid_s and s_urls:
            _VIRAL_PLAY_CACHE[vid_s] = (now_ts, {
                "ok": True,
                "mode": "proxy",
                "stream_url": s_urls[0],
                "stream_urls": s_urls[:8],
                "src": "/api/viral-stream?url=" + urllib.parse.quote(s_urls[0], safe=""),
            })
        dur_s = int(it.get("duration_s") or 0)
        dur_str = f"{dur_s // 60}:{dur_s % 60:02d}" if dur_s > 0 else ""
        digg = int(it.get("digg") or 0)
        collect = int(it.get("collect") or 0)
        comment = int(it.get("comment") or 0)
        share = int(it.get("share") or 0)
        followers = int(it.get("followers") or 0)
        cleaned.append({
            "platform": "抖音",
            "title": it.get("title", ""),
            "tags": [str(t).lstrip("#").strip() for t in (it.get("tags") or []) if str(t).strip()][:20],
            "author": it.get("author", "抖音博主"),
            "followers": followers,
            "followers_text": _fmt_cn_count(followers) if followers else "",
            "likes": digg,
            "likes_text": _fmt_cn_count(digg),
            "collects": collect,
            "collects_text": _fmt_cn_count(collect),
            "comments": comment,
            "comments_text": _fmt_cn_count(comment),
            "shares": share,
            "shares_text": _fmt_cn_count(share),
            "duration": dur_str,
            "cover": it.get("cover", ""),
            "url": it.get("url", ""),
        })
    if sort_type == 1:
        cleaned.sort(key=lambda x: x["likes"], reverse=True)
    return {"ok": True, "platform": "抖音", "items": cleaned[:limit], "search_url": search_page_url}


def generate_script_from_trend(title: str, summary: str = "", url: str = "", source_name: str = "") -> Dict[str, Any]:
    """Turn a live news item into a structured, conversational oral script and save it as a new topic draft."""
    t = (title or "").strip()
    if not t:
        raise ValueError("新闻标题不能为空")
    sm = (summary or "").strip()
    src = (source_name or "行业新闻").strip()
    u = (url or "").strip()

    sys_prompt = (
        "你是资深短视频口播编导，擅长把刚发生的科技/商业新闻改写成可直接开拍、高完播的真人口播稿。\n"
        "风格硬要求：\n"
        "- 全程大白话、短句、像朋友当面聊天，不端着、不写官话、绝对不要 AI 腔；\n"
        "- 禁用“不是……而是……”“总而言之”“值得注意的是”“在这个时代”“赋能”“闭环”等套话；\n"
        "- 严格按以下 Markdown 小标题分层输出，保持清晰留白：\n"
        "### 备选标题（3 个：抖音≤16字 / 小红书≤20字）\n"
        "### 1. 开头钩子（前 3 秒）\n"
        "### 2. 发生了什么（讲人话）\n"
        "### 3. 跟普通人有什么关系 / 怎么用\n"
        "### 4. 金句 / 反转观点\n"
        "### 5. 结尾互动钩子\n"
        "正文直接能照着念，总长度约 400~650 字。"
    )
    user_prompt = f"新闻标题：{t}\n来源：{src}\n摘要：{sm or '暂无详细摘要，请围绕标题做客观解读。'}\n原文链接：{u or '无'}"
    llm_text, llm_err = _call_llm_with_error(sys_prompt, user_prompt, timeout_sec=50, json_mode=False)

    if llm_text and not llm_err:
        script = llm_text.strip()
        mode = "llm"
    else:
        mode = "template"
        script = (
            f"### 备选标题（3 个）\n"
            f"- {t[:16]}\n"
            f"- 刚看到一个大消息：{t[:12]}\n"
            f"- 普通人该怎么看这件事？\n\n"
            f"### 1. 开头钩子（前 3 秒）\n"
            f"刚刷到一个消息，很多人可能还没注意到：{t}。\n\n"
            f"### 2. 发生了什么（讲人话）\n"
            f"{sm or '（这里结合原文补充 2 句核心事实，用最直白的话讲清楚发生了什么。）'}\n"
            f"信息来源：{src}\n\n"
            f"### 3. 跟普通人有什么关系 / 怎么用\n"
            f"（这里写出对你或观众的 2 个直接影响：省时间、省钱、还是新机会？）\n\n"
            f"### 4. 金句 / 反转观点\n"
            f"热闹看归看，真正能落地到自己手上的东西才值钱。\n\n"
            f"### 5. 结尾互动钩子\n"
            f"这件事你怎么看？评论区聊聊你的真实想法。"
        )

    def _md_to_html(md_txt: str) -> str:
        parts = []
        for raw in md_txt.replace("\r", "").split("\n"):
            line = raw.strip()
            if not line:
                continue
            esc_line = html.escape(line)
            if line.startswith("### "):
                parts.append(f"<h3>{html.escape(line[4:].strip())}</h3>")
            elif line.startswith("## "):
                parts.append(f"<h2>{html.escape(line[3:].strip())}</h2>")
            elif line.startswith("- ") or line.startswith("* "):
                parts.append(f"<p>• {html.escape(line[2:].strip())}</p>")
            else:
                parts.append(f"<p>{esc_line}</p>")
        if u:
            parts.append(f'<p><br></p><p style="color:#9ca3af;font-size:12px;">参考来源：{html.escape(src)} · {html.escape(u)}</p>')
        return "\n".join(parts)

    content_html = _md_to_html(script)
    wc = len(re.sub(r"\s+", "", script))
    ts = db.now_iso()
    topic_title = t[:42]

    conn = db.get_conn()
    cur = conn.execute(
        """
        INSERT INTO topics(
            title, status, content_html, content_text, summary, word_count, version, source_file, created_at, updated_at
        ) VALUES (?, 'writing', ?, ?, ?, ?, 1, ?, ?, ?)
        """,
        (topic_title, content_html, script, (sm or t)[:160], wc, u, ts, ts),
    )
    tid = int(cur.lastrowid)
    conn.execute(
        """
        INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at)
        VALUES (?, 1, ?, ?, ?, ?, ?)
        """,
        (tid, content_html, script, wc, f"实时新闻 AI 生成口播稿（{src}）", ts),
    )
    conn.commit()
    conn.close()
    return {
        "ok": True,
        "topic_id": tid,
        "title": topic_title,
        "script": script,
        "word_count": wc,
        "mode": mode,
        "note": llm_err if mode == "template" else "",
    }


def _fav_cache_path() -> pathlib.Path:
    return db.DATA_DIR / "douyin_favorites_cache.json"


def _parse_cn_count(val: Any) -> int:
    if isinstance(val, (int, float)):
        return max(0, int(val))
    s = str(val or "").strip().lower().replace(",", "")
    if not s:
        return 0
    try:
        if s.endswith("万") or s.endswith("w"):
            return max(0, int(float(s[:-1]) * 10000))
        if s.endswith("亿"):
            return max(0, int(float(s[:-1]) * 100000000))
        return max(0, int(float(s)))
    except Exception:
        return 0


def read_douyin_favorites_cache() -> Dict[str, Any]:
    p = _fav_cache_path()
    if not p.exists():
        return {"ok": True, "synced_at": "", "items": []}
    try:
        d = json.loads(p.read_text(encoding="utf-8", errors="replace"))
        items = d.get("items") or []
        for it in items:
            if not isinstance(it, dict):
                continue
            if it.get("likes") is None:
                it["likes"] = _parse_cn_count(it.get("likes_text"))
            if it.get("collects") is None:
                it["collects"] = _parse_cn_count(it.get("collects_text"))
            if it.get("comments_count") is None:
                it["comments_count"] = _parse_cn_count(it.get("comments_text"))
            if it.get("shares") is None:
                it["shares"] = _parse_cn_count(it.get("shares_text"))
            if not it.get("content_type"):
                u_low = str(it.get("url") or "").lower()
                is_img = ("/note/" in u_low) or (not str(it.get("duration") or "").strip())
                it["content_type"] = "图文" if is_img else "视频"
        return {"ok": True, "synced_at": d.get("synced_at", ""), "items": items}
    except Exception:
        return {"ok": True, "synced_at": "", "items": []}


def fetch_douyin_favorites_via_ego(limit: int = 30) -> Dict[str, Any]:
    """Fetch user's latest Douyin favorites inside logged-in ego-browser via same-origin POST.
    Strictly read-only and stops on login wall or verification."""
    if not BIN_EGO_BROWSER.exists():
        return {"ok": False, "error": "未找到本机 ego-browser，无法读取抖音收藏", "items": []}
    js = _EGO_WARM_DOUYIN_OPEN_JS + f"""
const targetCount = {int(limit)};
const tStart = Date.now();
const BUDGET_MS = 95000;
let phase = "goto";
try {{
  const _warm = await _openWarmDouyinPage();
  const page = _warm.page;
  const onDouyin = _warm.onDouyin;
  if (!onDouyin) {{
    console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "打开抖音页面超时（ego lite 连接抖音较慢），请稍后重试", items: [] }}));
  }} else {{
    phase = "check_verify";
    const headText = await page.evaluate(() => (document.title + " " + (document.body?.innerText || "").slice(0, 600))).catch(() => "");
    if (/验证码中间页|拖动滑块|人机验证|安全验证/.test(headText)) {{
      console.log("__WB_JSON__" + JSON.stringify({{ ok: false, blocked: true, error: "抖音弹出验证码，请先在 Ego Lite 手动完成验证后再同步收藏", items: [] }}));
    }} else {{
      if (!_warm.reused) await new Promise((r) => setTimeout(r, 500));
      phase = "dispatch_fav_job";
      // 异步启动页内 fetch + Node 轮询，避开 ego-browser 单次 page.evaluate 15 秒硬超时
      // （抖音 listcollection 返回约 1.2MB JSON，冷态常见耗时 14~20 秒）
      await page.evaluate(({{ count }}) => {{
        window.__wbDyFavJob = {{ done: false, ok: false, blocked: false, error: "", items: [], page: 0 }};
        const job = window.__wbDyFavJob;
        (async () => {{
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const seen = new Set();
          let cursor = 0;
          try {{
            for (let p = 0; p < 4 && job.items.length < count; p++) {{
              job.page = p + 1;
              const reqCount = Math.min(20, count - job.items.length);
              let d = null;
              try {{
                const r = await fetch(`/aweme/v1/web/aweme/listcollection/?device_platform=webapp&aid=6383&channel=channel_pc_web&count=${{reqCount}}&cursor=${{cursor}}`, {{
                  method: "POST",
                  credentials: "include",
                  headers: {{ "Content-Type": "application/x-www-form-urlencoded" }},
                  body: `count=${{reqCount}}&cursor=${{cursor}}`,
                }});
                const txt = await r.text();
                d = JSON.parse(txt);
              }} catch (e) {{
                if (job.items.length > 0) break;
                job.blocked = true;
                job.error = "读取抖音收藏失败（可能未登录或遇到验证）";
                job.done = true;
                return;
              }}
              if (!d || d.status_code !== 0) {{
                if (job.items.length > 0) break;
                job.error = "请先在 ego lite 浏览器登录抖音账号后再同步收藏";
                job.done = true;
                return;
              }}
              const list = d.aweme_list || [];
              for (const a of list) {{
                if (!a || !a.aweme_id || seen.has(a.aweme_id)) continue;
                seen.add(a.aweme_id);
                const st = a.statistics || {{}};
                const au = a.author || {{}};
                const durMs = a.duration || (a.video && a.video.duration) || 0;
                const imgList = Array.isArray(a.images) ? a.images : [];
                const isNote = Boolean(imgList.length > 0 || Number(a.aweme_type) === 68 || Number(a.aweme_type) === 2 || durMs <= 0);
                const coverList = (a.video && a.video.cover && a.video.cover.url_list) || (imgList[0] && imgList[0].url_list) || [];
                const rawDesc = String(a.desc || "");
                const tagList = [];
                if (Array.isArray(a.text_extra)) {{
                  for (const te of a.text_extra) {{
                    const hn = te && te.hashtag_name ? String(te.hashtag_name).trim() : "";
                    if (hn && !tagList.includes(hn)) tagList.push(hn);
                  }}
                }}
                for (const hm of rawDesc.matchAll(/#([^\\s#@]+)/g)) {{
                  const tg = hm && hm[1] ? String(hm[1]).trim() : "";
                  if (tg && !tagList.includes(tg)) tagList.push(tg);
                }}
                job.items.push({{
                  video_id: a.aweme_id,
                  title: rawDesc.replace(/\\s+/g, " ").trim().slice(0, 90) || ("抖音视频 " + a.aweme_id),
                  tags: tagList.slice(0, 20),
                  author: au.nickname || "抖音博主",
                  author_url: au.sec_uid ? ("https://www.douyin.com/user/" + au.sec_uid) : "",
                  author_followers: au.follower_count || 0,
                  author_avatar: ((au.avatar_thumb && au.avatar_thumb.url_list) || [])[0] || "",
                  digg: st.digg_count || 0,
                  collect: st.collect_count || 0,
                  comment: st.comment_count || 0,
                  share: st.share_count || 0,
                  duration_s: isNote ? 0 : Math.round(durMs / 1000),
                  content_type: isNote ? "图文" : "视频",
                  cover: coverList[0] || "",
                  url: (isNote ? "https://www.douyin.com/note/" : "https://www.douyin.com/video/") + a.aweme_id,
                }});
              }}
              if (!d.has_more || !list.length) break;
              cursor = d.cursor || cursor + list.length;
              await sleep(600);
            }}
            job.ok = true;
          }} catch (err) {{
            if (job.items.length > 0) {{
              job.ok = true;
            }} else {{
              job.error = "抖音收藏接口解析异常：" + String(err && err.message || err).slice(0, 120);
            }}
          }} finally {{
            job.done = true;
          }}
        }})();
      }}, {{ count: targetCount }});

      phase = "poll_fav_job";
      let out = null;
      while ((Date.now() - tStart) < BUDGET_MS - 3000) {{
        await new Promise((r) => setTimeout(r, 700));
        const st = await page.evaluate(() => {{
          const j = window.__wbDyFavJob;
          return j ? {{ done: !!j.done, count: (j.items || []).length, page: j.page || 0 }} : null;
        }}).catch(() => null);
        if (st && st.done) {{
          out = await page.evaluate(() => {{
            const j = window.__wbDyFavJob || {{}};
            return {{ ok: !!j.ok, blocked: !!j.blocked, error: j.error || "", items: j.items || [] }};
          }});
          break;
        }}
      }}
      if (!out) {{
        const partial = await page.evaluate(() => (window.__wbDyFavJob && window.__wbDyFavJob.items) || []).catch(() => []);
        if (partial.length > 0) {{
          out = {{ ok: true, items: partial }};
        }} else {{
          const sec = Math.round((Date.now() - tStart) / 1000);
          out = {{ ok: false, error: `拉取抖音收藏接口超时（已等待 ${{sec}} 秒，抖音接口响应较慢），请稍后重试`, items: [] }};
        }}
      }}
      console.log("__WB_JSON__" + JSON.stringify(out));
    }}
  }}
}} catch (e) {{
  const em = String(e && e.message || e);
  const label = phase === "goto" ? "打开抖音页面超时" : `拉取抖音收藏在 ${{phase}} 步骤超时`;
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: /timed out/i.test(em) ? `${{label}}，请稍后重试` : ("抖音页面脚本异常：" + em.slice(0, 140)), items: [] }}));
}}
"""
    with _EGO_DOUYIN_WARM_LOCK:
        res, err = _run_ego_js(js, timeout_sec=110, task_type="creator", task_title="拉取抖音收藏夹")
    if err:
        return {"ok": False, "error": f"同步收藏失败：{err}", "items": []}
    if not res or not res.get("ok"):
        return {"ok": False, "error": (res or {}).get("error") or "未拿到收藏列表（请确认 ego lite 已登录抖音）", "items": []}
    cleaned = []
    for it in (res.get("items") or []):
        dur_s = int(it.get("duration_s") or 0)
        cleaned.append({
            "platform": "抖音",
            "video_id": it.get("video_id", ""),
            "title": it.get("title", ""),
            "tags": [str(t).lstrip("#").strip() for t in (it.get("tags") or []) if str(t).strip()][:20],
            "author": it.get("author", "抖音博主"),
            "author_url": it.get("author_url", ""),
            "author_followers": int(it.get("author_followers") or 0),
            "author_avatar": it.get("author_avatar", ""),
            "likes": int(it.get("digg") or 0),
            "collects": int(it.get("collect") or 0),
            "comments_count": int(it.get("comment") or 0),
            "shares": int(it.get("share") or 0),
            "likes_text": _fmt_cn_count(it.get("digg") or 0),
            "collects_text": _fmt_cn_count(it.get("collect") or 0),
            "comments_text": _fmt_cn_count(it.get("comment") or 0),
            "shares_text": _fmt_cn_count(it.get("share") or 0),
            "duration": f"{dur_s // 60}:{dur_s % 60:02d}" if dur_s > 0 else "",
            "content_type": str(it.get("content_type") or ("视频" if dur_s > 0 else "图文")),
            "cover": it.get("cover", ""),
            "url": it.get("url", ""),
        })
    synced_at = db.now_iso()
    db.DATA_DIR.mkdir(parents=True, exist_ok=True)
    _fav_cache_path().write_text(json.dumps({"synced_at": synced_at, "items": cleaned}, ensure_ascii=False, indent=2), encoding="utf-8")
    return {"ok": True, "synced_at": synced_at, "items": cleaned}


_VIRAL_CMT_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_VIRAL_CMT_TTL = 1800.0


def _local_or_cached_viral_play(target: str, vid: str = "") -> Optional[Dict[str, Any]]:
    import urllib.parse
    try:
        conn = db.get_conn()
        row = conn.execute(
            "SELECT video_path FROM materials WHERE is_deleted=0 AND source_url=? AND COALESCE(video_path,'')!='' ORDER BY id DESC LIMIT 1",
            (target,),
        ).fetchone()
        conn.close()
        if row and row[0] and pathlib.Path(row[0]).is_file():
            return {
                "ok": True,
                "mode": "local",
                "src": "/api/media?path=" + urllib.parse.quote(str(row[0]), safe=""),
            }
    except Exception:
        pass
    if vid:
        hit = _VIRAL_PLAY_CACHE.get(vid)
        if hit and (time.time() - hit[0]) < _VIRAL_PLAY_TTL:
            return dict(hit[1])
    return None


_CMT_TOPIC_STOPWORDS = {
    "我们", "你们", "他们", "她们", "这个", "那个", "什么", "怎么", "怎样", "可以", "不是", "就是",
    "没有", "还是", "真的", "感觉", "一下", "一个", "一些", "已经", "现在", "觉得", "不要", "不能",
    "因为", "所以", "如果", "但是", "然后", "这么", "那么", "自己", "别人", "大家", "知道", "看到",
    "时候", "这种", "那样", "哈哈", "哈哈哈", "视频", "博主", "谢谢", "感谢", "厉害", "支持", "确实",
    "还有", "其实", "应该", "需要", "可能", "肯定", "非常", "比较", "一点", "直接", "开始", "出来",
    "进去", "这样", "一样", "很多", "完全", "或者", "不过", "只是", "一直", "而且", "为了", "虽然",
    "只要", "关于", "来说", "之后", "之前", "这里", "那里", "多少", "为什么", "多少钱", "怎么弄",
    "能不能", "是不是", "有没有", "不知道", "我觉得", "感觉这", "我感觉", "也是", "都是", "这是",
    "那是", "我的", "你的", "他的", "她的", "真的太", "太牛", "牛逼", "有用", "没用",
}


def _fmt_cmt_time(ts_sec: Any) -> str:
    try:
        t = int(ts_sec or 0)
    except Exception:
        return ""
    if t <= 0:
        return ""
    try:
        d = dt.datetime.fromtimestamp(t)
        now_y = dt.datetime.now().year
        if d.hour == 0 and d.minute == 0 and d.second == 0:
            return d.strftime("%m-%d") if d.year == now_y else d.strftime("%Y-%m-%d")
        return d.strftime("%m-%d %H:%M") if d.year == now_y else d.strftime("%Y-%m-%d %H:%M")
    except Exception:
        return ""


def _extract_hot_comment_topics(items: List[Dict[str, Any]], max_topics: int = 5) -> List[Dict[str, Any]]:
    if not items or len(items) < 2:
        return []
    term_docs: Dict[str, int] = {}
    for it in items:
        raw = str(it.get("content") or "")
        cleaned = re.sub(r"\[[^\]]{1,8}\]", " ", raw)
        cleaned = re.sub(r"https?://\S+", " ", cleaned)
        seen_in_doc = set()
        for m in re.findall(r"[A-Za-z][A-Za-z0-9_+.-]{2,18}", cleaned):
            w = m.lower()
            if w in ("http", "https", "www", "com", "amp", "quot"):
                continue
            seen_in_doc.add(w)
        for seg in re.findall(r"[\u4e00-\u9fff]{2,}", cleaned):
            n = len(seg)
            for size in (2, 3):
                if n < size:
                    continue
                for i in range(n - size + 1):
                    g = seg[i : i + size]
                    if g in _CMT_TOPIC_STOPWORDS:
                        continue
                    if g[0] in "的了是在和有我就你他她它这那也都很还就去到说看用把被让给对从着过吗呢吧啊哦嘛呀":
                        continue
                    if g[-1] in "的了着过吗呢吧啊哦嘛呀啦哈":
                        continue
                    seen_in_doc.add(g)
        for t in seen_in_doc:
            term_docs[t] = term_docs.get(t, 0) + 1
    cands = [(t, c) for t, c in term_docs.items() if c >= 2]
    cands.sort(key=lambda kv: (kv[1], len(kv[0])), reverse=True)
    picked: List[Dict[str, Any]] = []
    for t, c in cands:
        if any(t in p["term"] and c <= p["count"] for p in picked):
            continue
        if any(p["term"] in t and len(p["term"]) < len(t) and p["count"] == c for p in picked):
            picked = [p for p in picked if not (p["term"] in t and p["count"] == c)]
        picked.append({"term": t, "count": c})
        if len(picked) >= max_topics:
            break
    return picked


_JUNK_CMT_EXACT = {
    "沙发", "第一", "前排", "打卡", "签到", "蹲", "蹲一个", "蹲后续", "插眼", "眼",
    "mark", "马住", "码住", "收藏", "收藏了", "已收藏", "赞", "赞一个", "顶", "顶一个",
    "好", "好的", "不错", "挺好", "真好", "牛", "牛逼", "牛啊", "厉害", "绝了", "太绝了",
    "笑死", "笑死我了", "哈哈", "哈哈哈", "哈哈哈哈", "呵呵", "嘻嘻", "确实", "是的", "对",
    "对对对", "支持", "加油", "路过", "来了", "围观", "吃瓜", "感谢", "谢谢", "感谢分享",
    "谢谢分享", "学习了", "学到了", "有用", "干货", "真实", "太真实了", "nb", "yyds", "nice",
    "good", "cool", "ok", "yes", "lol", "omg", "泪目", "破防了", "无语", "离谱", "服了",
    "泪崩", "泪奔", "泣不成声", "哭死", "呜呜", "呜呜呜", "啊啊", "啊啊啊", "awsl",
}


def _is_meaningless_comment(raw: str) -> bool:
    s = str(raw or "").strip()
    if not s:
        return True
    cleaned = re.sub(r"[\[［][^\]］]{1,12}[\]］]", "", s)
    cleaned = re.sub(r"https?://\S+", "", cleaned)
    cleaned = re.sub(r"@[^\s@]{1,24}", "", cleaned)
    letters = "".join(re.findall(r"[\u4e00-\u9fffA-Za-z]", cleaned)).lower()
    if len(letters) < 2 or len(set(letters)) == 1 or letters in _JUNK_CMT_EXACT:
        return True
    return False


def _build_cmt_payload(
    raw_items: List[Dict[str, Any]],
    *,
    platform: str,
    url: str,
    sort_mode: str = "hot",
    max_c: int = 5,
    total_comments: int = 0,
    exhausted: bool = False,
    cached: bool = False,
    ok: bool = True,
    error: str = "",
    blocked: bool = False,
    native_latest: bool = False,
) -> Dict[str, Any]:
    mode = "latest" if str(sort_mode or "").lower() == "latest" else "hot"
    enriched: List[Dict[str, Any]] = []
    seen = set()
    filtered_junk = 0
    for it in raw_items:
        txt = str(it.get("content") or "").strip()
        if not txt or txt in seen:
            continue
        seen.add(txt)
        if _is_meaningless_comment(txt):
            filtered_junk += 1
            continue
        lk = int(it.get("likes") or 0)
        rp = int(it.get("replies") or 0)
        ct = int(it.get("create_time") or 0)
        enriched.append({
            "author": str(it.get("author") or "网友")[:20],
            "content": txt[:180],
            "likes": lk,
            "likes_text": str(it.get("likes_text") or _fmt_cn_count(lk)),
            "replies": rp,
            "replies_text": _fmt_cn_count(rp) if rp > 0 else "0",
            "create_time": ct,
            "time_text": _fmt_cmt_time(ct),
            "hot_score": lk + rp * 5,
        })
    items_hot = sorted(enriched, key=lambda x: (x["hot_score"], x["likes"], x["create_time"]), reverse=True)[:50]
    items_latest = sorted(enriched, key=lambda x: (x["create_time"], x["likes"]), reverse=True)[:50]
    active_full = items_latest if mode == "latest" else items_hot
    return {
        "ok": ok,
        "platform": platform,
        "url": url,
        "sort_mode": mode,
        "native_latest": native_latest,
        "items": active_full[:max_c],
        "items_hot": items_hot,
        "items_latest": items_latest,
        "hot_topics": _extract_hot_comment_topics(items_hot),
        "sampled_count": len(enriched),
        "filtered_junk_count": filtered_junk,
        "total_comments": int(total_comments or len(enriched)),
        "exhausted": exhausted,
        "cached": cached,
        "error": error,
        "blocked": blocked,
    }


def fetch_url_top_comments_via_ego(url: str, limit: int = 5, force: bool = False, include_play: bool = False, sort: str = "hot") -> Dict[str, Any]:
    """Read top visible comments for a viral video URL via authorized ego-browser session.
    Strictly stops on login wall or CAPTCHA. Cached in memory for 30 minutes.
    When include_play=True on Douyin videos, also resolves H.264 stream URL in the same browser session."""
    import urllib.parse
    target = (url or "").strip()
    if not target.startswith(("http://", "https://")):
        return {"ok": False, "status": "missing_url", "error": "缺少有效的视频链接", "items": []}

    plat = detect_platform_from_url(target)
    sort_mode = "latest" if str(sort or "").lower() == "latest" else "hot"
    max_c = max(3, min(20, int(limit or 10)))
    now = time.time()

    dy_m = re.search(r"douyin\.com/(video|note)/(\d+)", target, re.I)
    dy_kind = dy_m.group(1).lower() if dy_m else ""
    dy_vid = dy_m.group(2) if dy_m else ""
    bv_m = re.search(r"(BV[0-9A-Za-z]{8,14})", target)
    cache_key = f"{target}#bili_{sort_mode}" if ("bilibili.com" in target and bv_m) else target

    cached_cmt: Optional[Dict[str, Any]] = None
    if not force:
        hit = _VIRAL_CMT_CACHE.get(cache_key)
        if hit and (now - hit[0]) < _VIRAL_CMT_TTL:
            hp = hit[1]
            pool_key = "items_latest" if sort_mode == "latest" else "items_hot"
            h_items = hp.get(pool_key) if isinstance(hp.get(pool_key), list) else (hp.get("items") or [])
            if len(h_items) >= max_c or hp.get("exhausted"):
                cached_cmt = {**hp, "sort_mode": sort_mode, "items": h_items[:max_c], "exhausted": len(h_items) <= max_c, "cached": True}

    cached_play: Optional[Dict[str, Any]] = None
    if include_play:
        if "bilibili.com" in target and bv_m:
            cached_play = {
                "ok": True,
                "mode": "iframe",
                "src": f"https://player.bilibili.com/player.html?bvid={bv_m.group(1)}&high_quality=1&danmaku=0&autoplay=1",
            }
        elif dy_vid and dy_kind == "video":
            cached_play = _local_or_cached_viral_play(target, dy_vid)
        elif dy_vid and dy_kind == "note":
            cached_play = {"ok": False, "mode": "external", "error": "该条为抖音图文，请点原链接查看"}

    need_play = bool(include_play and cached_play is None and dy_vid and dy_kind == "video")
    if cached_cmt is not None and not need_play:
        if include_play and cached_play is not None:
            cached_cmt["play"] = cached_play
        return cached_cmt

    # B站直接走官方同源评论接口（彻底避免 Shadow DOM 抓出 CSS 垃圾代码）
    if "bilibili.com" in target and bv_m:
        bvid = bv_m.group(1)
        b_mode = 2 if sort_mode == "latest" else 3
        b_fallback_sort = 0 if sort_mode == "latest" else 2
        bjs = f"""
const bvid = {json.dumps(bvid)};
const bMode = {b_mode};
const bFallbackSort = {b_fallback_sort};
const tStart = Date.now();
const BUDGET_MS = 28000;
const _space = "wb bili comments " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  try {{
    await page.goto("https://www.bilibili.com/", {{ waitUntil: "domcontentloaded", timeout: 20000 }});
  }} catch (_) {{
    await new Promise((r) => setTimeout(r, 1200));
  }}
  for (let w = 0; w < 4; w++) {{
    if ((Date.now() - tStart) > BUDGET_MS - 10000) break;
    try {{
      const st = await page.evaluate(() => ({{ host: location.hostname || "", rs: document.readyState }}));
      if (st && st.host.includes("bilibili.com") && (st.rs === "complete" || st.rs === "interactive")) break;
    }} catch (_) {{}}
    await new Promise((r) => setTimeout(r, 500));
  }}
  const out = await page.evaluate(async (bv, mode, fbSort) => {{
    const fetchJson = async (u, ms) => {{
      const ac = new AbortController();
      const tm = setTimeout(() => ac.abort(), ms);
      try {{
        const r = await fetch(u, {{ credentials: "include", signal: ac.signal }});
        if (!r.ok) return {{ __err: "HTTP " + r.status }};
        return await r.json();
      }} catch (e) {{
        return {{ __err: e && e.name === "AbortError" ? "TIMEOUT" : String(e && e.message || e).slice(0, 80) }};
      }} finally {{
        clearTimeout(tm);
      }}
    }};
    const v = await fetchJson(`https://api.bilibili.com/x/web-interface/view?bvid=${{encodeURIComponent(bv)}}`, 8000);
    if (!v || v.__err) return {{ ok: false, error: (v && v.__err) || "未获取到 B站视频信息", items: [] }};
    const aid = v && v.data && v.data.aid;
    const total = Number((v && v.data && v.data.stat && v.data.stat.reply) || 0);
    if (!aid) return {{ ok: false, error: "未获取到 B站视频 aid", items: [] }};
    let rep = await fetchJson(`https://api.bilibili.com/x/v2/reply/main?type=1&oid=${{aid}}&mode=${{mode}}&ps=30`, 8000);
    let list = (rep && rep.data && rep.data.replies) || [];
    if (!list.length) {{
      rep = await fetchJson(`https://api.bilibili.com/x/v2/reply?type=1&oid=${{aid}}&sort=${{fbSort}}&ps=30`, 8000);
      list = (rep && rep.data && rep.data.replies) || [];
    }}
    const items = list.map((r) => ({{
      author: String((r.member && r.member.uname) || "观众").slice(0, 20),
      content: String((r.content && r.content.message) || "").replace(/\\s+/g, " ").trim().slice(0, 180),
      likes: Number(r.like || 0),
      replies: Number(r.rcount || 0),
      create_time: Number(r.ctime || 0),
    }})).filter((x) => x.content);
    return {{ ok: true, blocked: false, total: Number((rep && rep.data && rep.data.page && rep.data.page.count) || total || items.length), items }};
  }}, bvid, bMode, bFallbackSort);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "B站评论脚本异常：" + String(e && e.message || e).slice(0, 140), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
        bres, berr = _run_ego_js(bjs, timeout_sec=40, task_type="creator", task_title=f"抓取 B站{'最新' if sort_mode == 'latest' else '热'}评：{bvid}")
        if berr:
            return {"ok": False, "status": "error", "error": berr, "items": [], "play": cached_play}
        if not bres or not bres.get("ok"):
            return {"ok": False, "status": "error", "error": (bres or {}).get("error") or "未拿到 B站评论", "items": [], "play": cached_play}
        cache_obj_b = _build_cmt_payload(
            bres.get("items") or [],
            platform="B站",
            url=target,
            sort_mode=sort_mode,
            max_c=50,
            total_comments=int(bres.get("total") or 0),
            exhausted=True,
            cached=False,
            native_latest=(sort_mode == "latest"),
        )
        if cache_obj_b["items"]:
            _VIRAL_CMT_CACHE[cache_key] = (now, cache_obj_b)
        res_b: Dict[str, Any] = {
            **cache_obj_b,
            "items": (cache_obj_b["items_latest"] if sort_mode == "latest" else cache_obj_b["items_hot"])[:max_c],
        }
        if include_play and cached_play is not None:
            res_b["play"] = cached_play
        return res_b

    # 抖音统一走同源 page.evaluate(fetch)（1 次请求拿 50 条按真实点赞排，并可同会话顺带拿 H.264 播放直链）
    if dy_vid and BIN_EGO_BROWSER.exists():
        need_cmt_js = "true" if cached_cmt is None else "false"
        need_play_js = "true" if need_play else "false"
        djs = _EGO_WARM_DOUYIN_OPEN_JS + f"""
const vid = {json.dumps(dy_vid)};
const needCmt = {need_cmt_js};
const needPlay = {need_play_js};
const tStart = Date.now();
const BUDGET_MS = 50000;
try {{
  const _warm = await _openWarmDouyinPage();
  const page = _warm.page;
  const headText = await page.evaluate(() => (document.title + " " + (document.body?.innerText || "").slice(0, 600))).catch(() => "");
  if (/验证码中间页|拖动滑块|人机验证|安全验证/.test(headText)) {{
    console.log("__WB_JSON__" + JSON.stringify({{ ok: false, blocked: true, error: "抖音弹出验证码，请先在 Ego Lite 手动完成验证后重试", items: [] }}));
  }} else {{
    const remMs = Math.max(20000, Math.min(35000, BUDGET_MS - (Date.now() - tStart) - 2000));
    await page.evaluate(({{ awemeId, doCmt, doPlay, ms }}) => {{
      window.__wbDySingle = {{ done: false, ok: false, blocked: false, cmt: null, play: null }};
      (async () => {{
        const fetchJson = async (u) => {{
          const ac = new AbortController();
          const tm = setTimeout(() => ac.abort(), ms);
          try {{
            const r = await fetch(u, {{ credentials: "include", signal: ac.signal }});
            if (!r.ok) return {{ __err: "HTTP " + r.status }};
            return await r.json();
          }} catch (e) {{
            return {{ __err: e && e.name === "AbortError" ? "TIMEOUT" : String(e && e.message || e).slice(0, 100) }};
          }} finally {{
            clearTimeout(tm);
          }}
        }};
        const tasks = [];
        let cmtRes = null;
        let playRes = null;
        if (doCmt) {{
          const cu = `/aweme/v1/web/comment/list/?device_platform=webapp&aid=6383&channel=channel_pc_web&aweme_id=${{awemeId}}&cursor=0&count=50&item_type=0`;
          tasks.push(fetchJson(cu).then((d) => {{ cmtRes = d; }}));
        }}
        if (doPlay) {{
          const du = `/aweme/v1/web/aweme/detail/?device_platform=webapp&aid=6383&channel=channel_pc_web&aweme_id=${{awemeId}}`;
          tasks.push(fetchJson(du).then((d) => {{ playRes = d; }}));
        }}
        await Promise.all(tasks);
        let cmtOut = null;
        if (doCmt) {{
          if (!cmtRes || cmtRes.__err) {{
            cmtOut = {{ ok: false, error: (cmtRes && cmtRes.__err) || "未读到评论", items: [] }};
          }} else {{
            const cs = (cmtRes && cmtRes.comments) || [];
            const items = cs.map((c) => ({{
              author: String((c.user && c.user.nickname) || "网友").slice(0, 20),
              content: String(c.text || "").trim().slice(0, 180),
              likes: Number(c.digg_count || 0),
              replies: Number(c.reply_comment_total || 0),
              create_time: Number(c.create_time || 0),
            }})).filter((x) => x.content);
            items.sort((a, b) => b.likes - a.likes);
            cmtOut = {{ ok: true, items: items.slice(0, 50), has_more: Boolean(cmtRes.has_more), total: Number(cmtRes.total || items.length) }};
          }}
        }}
        let playOut = null;
        if (doPlay) {{
          const aw = playRes && playRes.aweme_detail;
          if (!playRes || playRes.__err || !aw || !aw.video) {{
            playOut = {{ ok: false, error: (playRes && playRes.__err) || "未获取到视频播放直链" }};
          }} else {{
            const brs = (Array.isArray(aw.video.bit_rate) ? aw.video.bit_rate : [])
              .filter((b) => b && b.is_bytevc1 === 0 && b.format !== "dash" && b.play_addr && Array.isArray(b.play_addr.url_list) && b.play_addr.url_list.length)
              .sort((a, b) => (a.bit_rate || 0) - (b.bit_rate || 0));
            const cands = [];
            for (const b of brs) for (const u of b.play_addr.url_list) if (u && !/media-video/i.test(u) && !cands.includes(u)) cands.push(u);
            const paH264 = (aw.video.play_addr_h264 && aw.video.play_addr_h264.url_list) || [];
            for (const u of paH264) if (u && !/media-video/i.test(u) && !cands.includes(u)) cands.push(u);
            const pa = (aw.video.play_addr && aw.video.play_addr.url_list) || [];
            for (const u of pa) if (u && !/media-video/i.test(u) && !cands.includes(u)) cands.push(u);
            playOut = cands.length ? {{ ok: true, stream_url: cands[0], stream_urls: cands.slice(0, 8) }} : {{ ok: false, error: "未解析到可用播放直链" }};
          }}
        }}
        window.__wbDySingle = {{ done: true, ok: true, blocked: false, cmt: cmtOut, play: playOut }};
      }})().catch((e) => {{
        window.__wbDySingle = {{ done: true, ok: false, error: String(e && e.message || e).slice(0, 140), blocked: false, cmt: null, play: null }};
      }});
    }}, {{ awemeId: vid, doCmt: needCmt, doPlay: needPlay, ms: remMs }});
    let out = null;
    while ((Date.now() - tStart) < BUDGET_MS - 1000) {{
      await new Promise((r) => setTimeout(r, 600));
      const snap = await page.evaluate(() => (window.__wbDySingle && window.__wbDySingle.done ? window.__wbDySingle : null)).catch(() => null);
      if (snap) {{ out = snap; break; }}
    }}
    console.log("__WB_JSON__" + JSON.stringify(out || {{ ok: false, error: "抖音读取超时，请稍后重试", blocked: false, cmt: null, play: null }}));
  }}
}} catch (e) {{
  const em = String(e && e.message || e);
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: /timed out/i.test(em) ? "抖音读取超时，请稍后重试" : ("抖音页面脚本异常：" + em.slice(0, 140)), items: [] }}));
}}
"""
        with _EGO_DOUYIN_WARM_LOCK:
            dres, derr = _run_ego_js(djs, timeout_sec=65, task_type="creator", task_title=f"读取抖音热评与直链：{dy_vid}")
        if derr or not dres:
            if cached_cmt is not None:
                if include_play:
                    cached_cmt["play"] = cached_play or {"ok": False, "mode": "external", "error": derr or "直链读取失败"}
                return cached_cmt
            return {"ok": False, "status": "error", "error": derr or "抖音读取失败", "items": [], "play": cached_play}
        if dres.get("blocked"):
            return {"ok": False, "status": "blocked_auth", "error": dres.get("error") or "遇到验证已停止", "items": [], "play": cached_play}

        play_payload = cached_play
        pinfo = dres.get("play")
        if isinstance(pinfo, dict):
            if pinfo.get("ok") and pinfo.get("stream_url"):
                su = str(pinfo["stream_url"]).strip()
                sus = [str(x).strip() for x in (pinfo.get("stream_urls") or []) if x]
                if su not in sus:
                    sus.insert(0, su)
                play_payload = {
                    "ok": True,
                    "mode": "proxy",
                    "stream_url": su,
                    "stream_urls": sus[:8],
                    "src": "/api/viral-stream?url=" + urllib.parse.quote(su, safe=""),
                }
                _VIRAL_PLAY_CACHE[dy_vid] = (now, play_payload)
            else:
                play_payload = {"ok": False, "mode": "external", "error": pinfo.get("error") or "未拿到视频直链"}

        if cached_cmt is not None:
            if include_play:
                cached_cmt["play"] = play_payload
            return cached_cmt

        cinfo = dres.get("cmt") or {}
        if not cinfo.get("ok"):
            err_msg = str(cinfo.get("error") or "暂未读到评论")
            out_fail: Dict[str, Any] = {"ok": False, "platform": "抖音", "url": target, "error": err_msg, "items": []}
            if include_play:
                out_fail["play"] = play_payload
            return out_fail

        sort_mode = "latest" if str(sort or "hot").strip().lower() == "latest" else "hot"
        cache_obj = _build_cmt_payload(
            cinfo.get("items") or [],
            platform="抖音",
            url=target,
            sort_mode=sort_mode,
            max_c=50,
            total_comments=int(cinfo.get("total") or 0),
            exhausted=not bool(cinfo.get("has_more")) or len(cinfo.get("items") or []) >= 20,
            cached=False,
        )
        full_dy = cache_obj["items_latest"] if sort_mode == "latest" else cache_obj["items_hot"]
        if cache_obj["items"]:
            _VIRAL_CMT_CACHE[target] = (now, cache_obj)
        res_dy: Dict[str, Any] = {
            **cache_obj,
            "items": full_dy[:max_c],
            "exhausted": len(full_dy) <= max_c,
            "cached": False,
        }
        if include_play:
            res_dy["play"] = play_payload
        return res_dy

    js = f"""
const targetUrl = {json.dumps(target)};
const maxC = {max_c};
const _space = "wb hover comments " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  try {{
    await page.goto(targetUrl, {{ waitUntil: "domcontentloaded", timeout: 18000 }});
  }} catch (_) {{
    await new Promise((r) => setTimeout(r, 1500));
  }}
  await new Promise((r) => setTimeout(r, 2200));
  for (let i = 0; i < 2; i++) {{
    await page.evaluate(() => window.scrollBy(0, 720));
    await new Promise((r) => setTimeout(r, 950));
  }}
  const out = await page.evaluate((lim) => {{
    const bodyHead = (document.body?.innerText || "").slice(0, 1200);
    if (/请先登录|扫码登录|安全验证|拖动滑块|人机验证/.test(bodyHead) && location.href.includes("login")) {{
      return {{ ok: false, blocked: true, error: "需在 Ego Lite 登录或完成验证后查看热评", items: [] }};
    }}
    const host = location.hostname || "";
    const items = [];
    if (host.includes("douyin.com")) {{
      const rows = [...document.querySelectorAll('[data-e2e="comment-item"], [class*="comment-item"]')];
      for (const el of rows.slice(0, lim * 3)) {{
        const txt = (el.innerText || "").trim();
        if (!txt || txt.length < 3) continue;
        const lines = txt.split(/\\n+/).map(x => x.trim()).filter(Boolean);
        if (lines.length < 2) continue;
        const author = lines[0].slice(0, 20);
        const content = lines.slice(1).filter(l => !/^回复$|^展开|^收起$|^分享$|^赞$/.test(l) && !/^\\d+天前|^\\d+小时前|^\\d+分钟前|^刚刚$|^IP属地/.test(l)).slice(0, 2).join(" ").slice(0, 180);
        if (!content || content.length < 2) continue;
        const likeLine = lines.find(l => /^\\d+(?:\\.\\d+)?[万wW]?$/.test(l)) || "0";
        items.push({{ author, content, likes_text: likeLine }});
      }}
    }} else if (host.includes("bilibili.com")) {{
      const classic = [...document.querySelectorAll(".reply-item")];
      for (const el of classic.slice(0, lim * 3)) {{
        const author = (el.querySelector(".user-name, .sub-user-name")?.innerText || "观众").trim().slice(0, 20);
        const content = (el.querySelector(".reply-content")?.innerText || "").trim().slice(0, 180);
        const likes_text = (el.querySelector(".reply-like span")?.innerText || "0").trim();
        if (content) items.push({{ author, content, likes_text }});
      }}
      if (!items.length) {{
        const hostEl = document.querySelector("bili-comments");
        const sr = hostEl && hostEl.shadowRoot;
        if (sr) {{
          const threads = [...sr.querySelectorAll("bili-comment-thread-renderer")].slice(0, lim * 3);
          for (const th of threads) {{
            const cr = th.shadowRoot?.querySelector("bili-comment-renderer")?.shadowRoot;
            if (!cr) continue;
            const rich = cr.querySelector("bili-rich-text")?.shadowRoot?.textContent?.trim() || "";
            const user = cr.querySelector("bili-comment-user-info")?.shadowRoot?.querySelector("#user-name")?.textContent?.trim() || "观众";
            const action = cr.querySelector("bili-comment-action-buttons-renderer")?.shadowRoot;
            const likeTxt = action?.querySelector("#like #count")?.textContent?.trim() || "0";
            if (rich) items.push({{ author: user.slice(0, 20), content: rich.slice(0, 180), likes_text: likeTxt }});
          }}
        }}
      }}
    }} else if (host.includes("xiaohongshu.com")) {{
      const rows = [...document.querySelectorAll(".comment-item, .parent-comment")].slice(0, lim * 3);
      for (const el of rows) {{
        const author = (el.querySelector(".name, .author-wrapper")?.innerText || "网友").trim().slice(0, 20);
        const content = (el.querySelector(".content, .note-text")?.innerText || "").trim().slice(0, 180);
        const likes_text = (el.querySelector(".like .count")?.innerText || "0").trim();
        if (content) items.push({{ author, content, likes_text }});
      }}
    }}
    return {{ ok: true, blocked: false, host, items }};
  }}, maxC);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "抖音页面脚本异常：" + String(e && e.message || e).slice(0, 200), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=40, task_type="creator", task_title=f"抓取链接热评：{url[:36]}")
    if err:
        return {"ok": False, "status": "error", "error": err, "items": []}
    if not res or res.get("blocked"):
        return {"ok": False, "status": "blocked_auth", "error": (res or {}).get("error") or "需登录或验证，已停止读取", "items": []}

    raw_items_g: List[Dict[str, Any]] = []
    for it in (res.get("items") or []):
        c = str(it.get("content") or "").strip()
        if not c:
            continue
        lk = _parse_cn_count(it.get("likes_text")) or 0
        rp = _parse_cn_count(it.get("replies_text")) or 0
        ct = int(it.get("create_time") or 0)
        raw_items_g.append({
            "author": str(it.get("author") or "网友")[:20],
            "content": c[:180],
            "likes": lk,
            "likes_text": str(it.get("likes_text") or str(lk)),
            "replies": rp,
            "replies_text": str(rp),
            "create_time": ct,
        })
    payload = _build_cmt_payload(
        raw_items_g,
        platform=plat,
        url=target,
        sort_mode=sort_mode,
        max_c=50,
        total_comments=len(raw_items_g),
        exhausted=True,
        cached=False,
        native_latest=False,
    )
    if payload["items"]:
        _VIRAL_CMT_CACHE[target] = (now, payload)
    active = payload["items_latest"] if sort_mode == "latest" else payload["items_hot"]
    return {**payload, "items": active[:max_c]}


def batch_fetch_url_top_comments_via_ego(urls: List[str], limit: int = 5) -> Dict[str, Any]:
    """在 1 个已登录 ego lite 标签页内批量调用同源 comment/list 接口极速预读热评（支持最多 20 条视频 × 20 条热评）。"""
    t0 = time.monotonic()
    clean_urls: List[str] = []
    for u in (urls or [])[:20]:
        su = str(u or "").strip()
        if su.startswith(("http://", "https://")) and su not in clean_urls:
            clean_urls.append(su)
    if not clean_urls:
        return {"ok": True, "results": {}, "elapsed_s": 0.0}

    max_c = max(3, min(20, int(limit or 5)))
    now = time.time()
    results: Dict[str, Dict[str, Any]] = {}
    dy_todo: List[Tuple[str, str]] = []
    bili_todo: List[Tuple[str, str]] = []
    for u in clean_urls:
        hit = _VIRAL_CMT_CACHE.get(u)
        if hit and (now - hit[0]) < _VIRAL_CMT_TTL:
            hp = hit[1]
            h_items = hp.get("items") or []
            if len(h_items) >= max_c or hp.get("exhausted"):
                results[u] = {**hp, "items": h_items[:max_c], "exhausted": len(h_items) <= max_c, "cached": True}
                continue
        m = re.search(r"douyin\.com/(?:video|note)/(\d+)", u, re.I)
        bv_m = re.search(r"bilibili\.com/video/(BV[0-9A-Za-z]{8,14})", u, re.I)
        if m:
            dy_todo.append((u, m.group(1)))
        elif bv_m:
            bili_todo.append((u, bv_m.group(1)))
        else:
            results[u] = {"ok": True, "url": u, "items": [], "cached": False, "skipped": True}

    if bili_todo and BIN_EGO_BROWSER.exists():
        b_items = json.dumps([{"url": u, "bvid": bv} for u, bv in bili_todo])
        bjs = f"""
const targets = {b_items};
const tStart = Date.now();
const BUDGET_MS = 45000;
const _space = "wb batch bili cmt " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  try {{
    await page.goto("https://www.bilibili.com/", {{ waitUntil: "domcontentloaded", timeout: 20000 }});
  }} catch (_) {{
    await new Promise((r) => setTimeout(r, 1200));
  }}
  for (let w = 0; w < 4; w++) {{
    if ((Date.now() - tStart) > BUDGET_MS - 12000) break;
    try {{
      const st = await page.evaluate(() => ({{ host: location.hostname || "", rs: document.readyState }}));
      if (st && st.host.includes("bilibili.com") && (st.rs === "complete" || st.rs === "interactive")) break;
    }} catch (_) {{}}
    await new Promise((r) => setTimeout(r, 600));
  }}
  const headText = await page.evaluate(() => (document.title + " " + (document.body?.innerText || "").slice(0, 500))).catch(() => "");
  if (/安全验证|拖动滑块|人机验证/.test(headText)) {{
    console.log("__WB_JSON__" + JSON.stringify({{ ok: false, blocked: true, error: "B站弹出验证码，请先在 Ego Lite 手动完成验证后重试", out: {{}} }}));
  }} else {{
    await new Promise((r) => setTimeout(r, 800));
    // 必须用 page.evaluate 内原生 fetch 携带 B站 Referer/Origin/Cookie，避免 page.fetch 触发 412
    const out = await page.evaluate(async (list) => {{
      const res = {{}};
      let cursor = 0;
      const WORKERS = 3;
      const t0 = Date.now();
      const BUDGET = 35000;
      const fetchJson = async (u, ms) => {{
        const ac = new AbortController();
        const tm = setTimeout(() => ac.abort(), ms);
        try {{
          const r = await fetch(u, {{ credentials: "include", signal: ac.signal }});
          if (!r.ok) return {{ __err: "HTTP " + r.status }};
          return await r.json();
        }} catch (e) {{
          return {{ __err: e && e.name === "AbortError" ? "TIMEOUT" : String(e && e.message || e).slice(0, 80) }};
        }} finally {{
          clearTimeout(tm);
        }}
      }};
      const one = async (t) => {{
        if ((Date.now() - t0) > BUDGET) return;
        const vd = await fetchJson("https://api.bilibili.com/x/web-interface/view?bvid=" + encodeURIComponent(t.bvid), 8000);
        if (!vd || vd.__err) {{
          res[t.url] = {{ ok: false, error: (vd && vd.__err) || "未获取到 B站视频信息", items: [] }};
          return;
        }}
        const aid = vd.data && vd.data.aid;
        if (!aid) {{
          res[t.url] = {{ ok: false, error: "未获取到 B站视频 aid", items: [] }};
          return;
        }}
        let d1 = await fetchJson(`https://api.bilibili.com/x/v2/reply/main?type=1&oid=${{aid}}&mode=3&ps=20`, 8000);
        let replies = (d1 && d1.data && d1.data.replies) || [];
        if (!replies.length) {{
          const d2 = await fetchJson(`https://api.bilibili.com/x/v2/reply?type=1&oid=${{aid}}&sort=2&ps=20`, 8000);
          replies = (d2 && d2.data && d2.data.replies) || [];
        }}
        const mapped = replies.map((r) => ({{
          author: String((r.member && r.member.uname) || "观众").slice(0, 20),
          content: String((r.content && r.content.message) || "").replace(/\\s+/g, " ").trim().slice(0, 180),
          likes: Number(r.like || 0),
          likes_text: String(r.like || 0),
        }})).filter((x) => x.content);
        mapped.sort((a, b) => b.likes - a.likes);
        res[t.url] = {{ ok: true, items: mapped.slice(0, 50) }};
      }};
      const worker = async () => {{
        while ((Date.now() - t0) < BUDGET) {{
          const idx = cursor++;
          if (idx >= list.length) break;
          await one(list[idx]);
        }}
      }};
      await Promise.all(Array.from({{ length: Math.min(WORKERS, list.length) }}, () => worker()));
      return res;
    }}, targets);
    console.log("__WB_JSON__" + JSON.stringify({{ ok: true, blocked: false, out: out || {{}} }}));
  }}
}} catch (e) {{
  const em = String(e && e.message || e);
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: /timed out/i.test(em) ? "B站评论读取超时，请稍后重试" : ("B站评论脚本异常：" + em.slice(0, 120)), out: {{}} }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
        bres, berr = _run_ego_js(bjs, timeout_sec=65, task_type="creator", task_title=f"批量预读 {len(bili_todo)} 条 B站热评")
        if bres and isinstance(bres.get("out"), dict) and bres["out"]:
            fallback_err = str(bres.get("error") or "暂未读到 B站热评")
            for u, _ in bili_todo:
                info = bres["out"].get(u)
                if info is None:
                    results[u] = {"ok": False, "platform": "B站", "url": u, "items": [], "error": fallback_err, "cached": False}
                    continue
                items_fmt = []
                for c in (info.get("items") or []):
                    lk = int(c.get("likes") or 0)
                    items_fmt.append({
                        "author": str(c.get("author") or "观众")[:20],
                        "content": str(c.get("content") or "")[:180],
                        "likes": lk,
                        "likes_text": _fmt_cn_count(lk),
                    })
                cache_payload = {
                    "ok": bool(info.get("ok", False)),
                    "platform": "B站",
                    "url": u,
                    "items": items_fmt,
                    "exhausted": True,
                    "error": info.get("error") or "",
                    "cached": False,
                }
                if cache_payload["ok"] and items_fmt:
                    _VIRAL_CMT_CACHE[u] = (now, cache_payload)
                results[u] = {**cache_payload, "items": items_fmt[:max_c], "exhausted": len(items_fmt) <= max_c}
        else:
            fallback_err = berr or (bres or {}).get("error") or "暂未读到 B站热评"
            is_blocked = bool((bres or {}).get("blocked"))
            for u, _ in bili_todo:
                results[u] = {"ok": False, "platform": "B站", "url": u, "items": [], "error": fallback_err, "blocked": is_blocked, "cached": False}

    if dy_todo and BIN_EGO_BROWSER.exists():
        js_items = json.dumps([{"url": u, "id": vid} for u, vid in dy_todo])
        js = _EGO_WARM_DOUYIN_OPEN_JS + f"""
const targets = {js_items};
const tStart = Date.now();
const BUDGET_MS = 65000;
try {{
  const _warm = await _openWarmDouyinPage();
  const page = _warm.page;
  const headText = await page.evaluate(() => (document.title + " " + (document.body?.innerText || "").slice(0, 600))).catch(() => "");
  if (/验证码中间页|拖动滑块|人机验证|安全验证/.test(headText)) {{
    console.log("__WB_JSON__" + JSON.stringify({{ ok: false, blocked: true, error: "抖音弹出验证码，请先在 Ego Lite 手动完成验证后重试", out: {{}} }}));
  }} else {{
    const remainEval = Math.max(25000, BUDGET_MS - (Date.now() - tStart) - 2500);
    // 异步启动 + Node 轮询取回，彻底避开 ego-browser page.evaluate 15s 默认超时
    await page.evaluate(({{ list, budget }}) => {{
      window.__wbDyBatch = {{ done: false, blocked: false, out: {{}} }};
      (async () => {{
        const out = {{}};
        let blocked = false;
        let cursor = 0;
        const WORKERS = 5;
        const t0 = Date.now();
        const fetchOne = async (t) => {{
          const rem = budget - (Date.now() - t0);
          if (rem < 4000) return;
          const apiUrl = `/aweme/v1/web/comment/list/?device_platform=webapp&aid=6383&channel=channel_pc_web&aweme_id=${{t.id}}&cursor=0&count=50&item_type=0`;
          const ac = new AbortController();
          const tm = setTimeout(() => ac.abort(), Math.min(30000, rem - 800));
          try {{
            const resp = await fetch(apiUrl, {{ credentials: "include", signal: ac.signal }});
            if (!resp.ok) {{
              out[t.url] = {{ ok: false, error: "HTTP " + resp.status, items: [] }};
              return;
            }}
            let d = null;
            try {{
              d = await resp.json();
            }} catch (_) {{
              blocked = true;
              out[t.url] = {{ ok: false, blocked: true, error: "遇到验证已停止", items: [] }};
              return;
            }}
            const cs = (d && d.comments) || [];
            const mapped = cs.map((c) => ({{
              author: String((c.user && c.user.nickname) || "网友").slice(0, 20),
              content: String(c.text || "").trim().slice(0, 180),
              likes: Number(c.digg_count || 0),
            }})).filter((x) => x.content);
            mapped.sort((a, b) => b.likes - a.likes);
            out[t.url] = {{ ok: true, items: mapped.slice(0, 50), has_more: Boolean(d && d.has_more), total: Number((d && d.total) || mapped.length) }};
          }} catch (e) {{
            out[t.url] = {{ ok: false, error: e && e.name === "AbortError" ? "评论读取超时，可稍后重试" : "评论读取失败，可稍后重试", items: [] }};
          }} finally {{
            clearTimeout(tm);
          }}
        }};
        const worker = async () => {{
          while (true) {{
            if (blocked || (Date.now() - t0) > budget - 2000) break;
            const idx = cursor++;
            if (idx >= list.length) break;
            await fetchOne(list[idx]);
          }}
        }};
        await Promise.all(Array.from({{ length: Math.min(WORKERS, list.length) }}, () => worker()));
        window.__wbDyBatch = {{ done: true, blocked, out }};
      }})().catch((e) => {{
        window.__wbDyBatch = {{ done: true, blocked: false, error: String(e && e.message || e).slice(0, 120), out: {{}} }};
      }});
    }}, {{ list: targets, budget: remainEval }});
    let evalRes = null;
    while ((Date.now() - tStart) < BUDGET_MS - 1000) {{
      await new Promise((r) => setTimeout(r, 700));
      const snap = await page.evaluate(() => (window.__wbDyBatch && window.__wbDyBatch.done ? window.__wbDyBatch : null)).catch(() => null);
      if (snap) {{ evalRes = snap; break; }}
    }}
    console.log("__WB_JSON__" + JSON.stringify({{ ok: Boolean(evalRes), blocked: Boolean(evalRes && evalRes.blocked), error: evalRes ? (evalRes.error || "") : "批量评论读取超时，可稍后重试", out: (evalRes && evalRes.out) || {{}} }}));
  }}
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: String(e && e.message || e).slice(0, 160), out: {{}} }}));
}}
"""
        with _EGO_DOUYIN_WARM_LOCK:
            res, err = _run_ego_js(js, timeout_sec=80, task_type="creator", task_title=f"批量预读 {len(dy_todo)} 条爆款热评")
        if res and isinstance(res.get("out"), dict) and res["out"]:
            fallback_err = str(res.get("error") or ("遇到验证已停止" if res.get("blocked") else "暂未读到热评"))
            for u, _ in dy_todo:
                info = res["out"].get(u)
                if info is None:
                    results[u] = {"ok": False, "platform": "抖音", "url": u, "items": [], "error": fallback_err, "blocked": bool(res.get("blocked")), "cached": False}
                    continue
                items_fmt = []
                seen_dy = set()
                for c in (info.get("items") or []):
                    txt = str(c.get("content") or "").strip()
                    if not txt or txt in seen_dy:
                        continue
                    seen_dy.add(txt)
                    lk = int(c.get("likes") or 0)
                    items_fmt.append({
                        "author": str(c.get("author") or "网友")[:20],
                        "content": txt[:180],
                        "likes": lk,
                        "likes_text": _fmt_cn_count(lk),
                    })
                exhausted = not bool(info.get("has_more")) or len(items_fmt) >= 20
                cache_payload = {
                    "ok": bool(info.get("ok", False)),
                    "platform": "抖音",
                    "url": u,
                    "items": items_fmt,
                    "total_comments": int(info.get("total") or len(items_fmt)),
                    "exhausted": exhausted,
                    "error": info.get("error") or "",
                    "blocked": bool(info.get("blocked") or res.get("blocked")),
                    "cached": False,
                }
                if cache_payload["ok"] and items_fmt:
                    _VIRAL_CMT_CACHE[u] = (now, cache_payload)
                results[u] = {**cache_payload, "items": items_fmt[:max_c], "exhausted": len(items_fmt) <= max_c}
        else:
            fallback_err = err or (res or {}).get("error") or "暂未读到热评"
            is_blocked = bool((res or {}).get("blocked"))
            for u, _ in dy_todo:
                results[u] = {"ok": False, "platform": "抖音", "url": u, "items": [], "error": fallback_err, "blocked": is_blocked, "cached": False}

    return {"ok": True, "results": results, "elapsed_s": round(time.monotonic() - t0, 2)}


_VIRAL_PLAY_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_VIRAL_PLAY_TTL = 1200  # 20 min


_VIRAL_TRANS_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_VIRAL_TRANS_TTL = 3600
_VIRAL_TRANS_LOCK = threading.Lock()


def _find_library_transcript(url: str) -> Optional[Dict[str, Any]]:
    raw = str(url or "").strip()
    if not raw:
        return None
    base_u = raw.split("?")[0].rstrip("/")
    bv_m = re.search(r"(BV[0-9A-Za-z]{8,14})", raw)
    dy_m = re.search(r"douyin\.com/(?:video|note)/(\d+)", raw, re.I)
    conn = db.get_conn()
    try:
        row = conn.execute(
            "SELECT id, title, transcript_text, duration_sec, status FROM materials WHERE is_deleted=0 AND (source_url=? OR source_url LIKE ?) ORDER BY id DESC LIMIT 1",
            (raw, base_u + "%"),
        ).fetchone()
        if not row and bv_m:
            row = conn.execute(
                "SELECT id, title, transcript_text, duration_sec, status FROM materials WHERE is_deleted=0 AND source_url LIKE ? ORDER BY id DESC LIMIT 1",
                (f"%{bv_m.group(1)}%",),
            ).fetchone()
        if not row and dy_m:
            row = conn.execute(
                "SELECT id, title, transcript_text, duration_sec, status FROM materials WHERE is_deleted=0 AND source_url LIKE ? ORDER BY id DESC LIMIT 1",
                (f"%{dy_m.group(1)}%",),
            ).fetchone()
        if not row:
            return None
        txt = str(row["transcript_text"] or "").strip()
        dur = float(row["duration_sec"] or 0.0)
        if not txt or db.is_garbage_transcript(txt, dur):
            return {"in_library": True, "material_id": int(row["id"]), "title": row["title"] or "", "text": "", "duration_sec": dur}
        return {"in_library": True, "material_id": int(row["id"]), "title": row["title"] or "", "text": txt, "duration_sec": dur}
    finally:
        conn.close()


def extract_viral_transcript(url: str, extract: bool = False, force: bool = False) -> Dict[str, Any]:
    """Peek library/cache transcript for a viral video URL, or extract offline on demand (0 yuan, temp dir auto-cleaned)."""
    target = str(url or "").strip()
    if not target:
        return {"ok": False, "error": "缺少视频链接", "text": ""}
    lib = _find_library_transcript(target)
    if lib and lib.get("text"):
        return {"ok": True, "in_library": True, "material_id": lib["material_id"], "text": lib["text"], "duration_sec": lib.get("duration_sec", 0.0), "source": "library", "cached": True}
    now = time.time()
    cache_key = target.split("?")[0].rstrip("/")
    if not force:
        hit = _VIRAL_TRANS_CACHE.get(cache_key)
        if hit and (now - hit[0]) < _VIRAL_TRANS_TTL:
            return {**hit[1], "in_library": bool(lib), "material_id": lib["material_id"] if lib else None, "cached": True}
    if not extract:
        return {"ok": True, "in_library": bool(lib), "material_id": lib["material_id"] if lib else None, "text": "", "source": "none", "cached": False}
    if not BIN_MP4_TEXT.exists():
        return {"ok": False, "error": "未找到本机 ~/.local/bin/mp4-text", "text": ""}
    with _VIRAL_TRANS_LOCK:
        if not force:
            hit2 = _VIRAL_TRANS_CACHE.get(cache_key)
            if hit2 and (time.time() - hit2[0]) < _VIRAL_TRANS_TTL:
                return {**hit2[1], "in_library": bool(lib), "material_id": lib["material_id"] if lib else None, "cached": True}
        with tempfile.TemporaryDirectory(prefix="wb_vtrans_") as td:
            tmp_dir = pathlib.Path(td)
            dl_file: Optional[pathlib.Path] = None
            is_dy = "douyin.com" in target.lower()
            if is_dy:
                try:
                    pinfo = resolve_viral_play_info_via_ego(target)
                    psrc = str((pinfo or {}).get("stream_url") or "").strip()
                    if psrc.startswith("http"):
                        out_mp4 = tmp_dir / "dy_audio.mp4"
                        subprocess.run([
                            "curl", "-sSL", "--max-time", "60",
                            "-A", "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
                            "-H", "Referer: https://www.douyin.com/",
                            "-o", str(out_mp4), psrc,
                        ], timeout=65, check=False)
                        if out_mp4.is_file() and out_mp4.stat().st_size > 8192:
                            dl_file = out_mp4
                except Exception:
                    pass
            if not dl_file and BIN_DL_VIDEO.exists():
                cmd = [str(BIN_DL_VIDEO)] + (["--douyin"] if is_dy else []) + ["--out", str(tmp_dir), "-f", "bestaudio[ext=m4a]/bestaudio/worst[ext=mp4]/best", target]
                subprocess.run(cmd, capture_output=True, text=True, timeout=120, check=False)
                cands = [p for p in tmp_dir.iterdir() if p.is_file() and p.suffix.lower() in (".mp4", ".m4a", ".mp3", ".webm", ".mkv", ".wav") and p.stat().st_size > 4096]
                if not cands:
                    cmd2 = [str(BIN_DL_VIDEO)] + (["--douyin"] if is_dy else []) + ["--out", str(tmp_dir), target]
                    subprocess.run(cmd2, capture_output=True, text=True, timeout=120, check=False)
                    cands = [p for p in tmp_dir.iterdir() if p.is_file() and p.suffix.lower() in (".mp4", ".m4a", ".mp3", ".webm", ".mkv", ".wav") and p.stat().st_size > 4096]
                if cands:
                    dl_file = sorted(cands, key=lambda x: x.stat().st_size, reverse=True)[0]
            if not dl_file:
                return {"ok": False, "error": "临时读取音视频失败（可能受平台风控或需要登录），可点「+ 收录进本地仓库」重试", "text": ""}
            md_dir = tmp_dir / "md"
            proc = subprocess.run(_mp4_text_cmd(str(dl_file), out_dir=md_dir), capture_output=True, text=True, timeout=240)
            out_log = (proc.stdout or "") + "\n" + (proc.stderr or "")
            if proc.returncode != 0:
                return {"ok": False, "error": f"本机离线转写失败：{out_log[-180:]}", "text": ""}
            m = re.search(r"->\s*(/[^\n]+\.md)", out_log)
            md_path = pathlib.Path(m.group(1).strip()) if m else None
            if not md_path or not md_path.exists():
                mds = sorted(md_dir.glob("*.md")) if md_dir.is_dir() else []
                md_path = mds[0] if mds else None
            if not md_path:
                return {"ok": False, "error": "转写完成但未生成逐字稿文件", "text": ""}
            parsed = db.parse_mp4_text_markdown(md_path)
            txt = str(parsed.get("transcript_text") or "").strip()
            dur = float(parsed.get("duration_sec") or 0.0)
            if not txt or db.is_garbage_transcript(txt, dur):
                return {"ok": False, "error": "这条视频可能是纯音乐或无清晰人声，未识别到有效口播", "text": ""}
            res_obj = {"ok": True, "text": txt, "duration_sec": dur, "source": "offline_tmp", "cached": False}
            _VIRAL_TRANS_CACHE[cache_key] = (time.time(), res_obj)
            return {**res_obj, "in_library": bool(lib), "material_id": lib["material_id"] if lib else None}


def resolve_viral_play_info_via_ego(url: str) -> Dict[str, Any]:
    """Resolve playable video source for a viral video URL:
    1) Local downloaded MP4 in materials DB (instant 0ms)
    2) Bilibili official iframe embed (instant 0ms)
    3) Douyin H.264 play_addr via logged-in ego-browser session (proxied same-origin)
    """
    import urllib.parse
    target = (url or "").strip()
    if not target.startswith(("http://", "https://")):
        return {"ok": False, "mode": "external", "error": "缺少有效的视频链接"}

    # 1) 本地已下载原片优先
    try:
        conn = db.get_conn()
        row = conn.execute(
            "SELECT video_path FROM materials WHERE is_deleted=0 AND source_url=? AND COALESCE(video_path,'')!='' ORDER BY id DESC LIMIT 1",
            (target,),
        ).fetchone()
        conn.close()
        if row and row[0] and pathlib.Path(row[0]).is_file():
            return {
                "ok": True,
                "mode": "local",
                "src": "/api/media?path=" + urllib.parse.quote(str(row[0]), safe=""),
            }
    except Exception:
        pass

    # 2) B站直接走官方内嵌播放器
    bv_m = re.search(r"(BV[0-9A-Za-z]{8,14})", target)
    if "bilibili.com" in target and bv_m:
        bvid = bv_m.group(1)
        return {
            "ok": True,
            "mode": "iframe",
            "src": f"https://player.bilibili.com/player.html?bvid={bvid}&high_quality=1&danmaku=0&autoplay=1",
        }

    # 3) 抖音走 ego-browser 取 H.264 直链并经本地安全代理播放
    dy_m = re.search(r"/video/(\d{15,22})", target)
    if "douyin.com" not in target or not dy_m:
        return {"ok": False, "mode": "external", "error": "该平台暂不支持弹窗内直播，请点右上角「原平台打开 ↗」观看。"}

    vid = dy_m.group(1)
    now = time.time()
    hit = _VIRAL_PLAY_CACHE.get(vid)
    if hit and (now - hit[0]) < _VIRAL_PLAY_TTL:
        return dict(hit[1])

    if not BIN_EGO_BROWSER.exists():
        return {"ok": False, "mode": "external", "error": "未找到本机 ego lite 浏览器，无法取抖音直链播放。"}

    js = _EGO_WARM_DOUYIN_OPEN_JS + f"""
const vid = {json.dumps(vid)};
const tStart = Date.now();
const BUDGET_MS = 32000;
try {{
  const _warm = await _openWarmDouyinPage();
  const page = _warm.page;
  if (!_warm.reused) await new Promise((r) => setTimeout(r, 1200));
  await page.evaluate((awemeId) => {{
    window.__wbDyPlay = {{ done: false, ok: false, error: "" }};
    (async () => {{
      try {{
        const r = await fetch(`/aweme/v1/web/aweme/detail/?device_platform=webapp&aid=6383&channel=channel_pc_web&aweme_id=${{awemeId}}`, {{ credentials: "include" }});
        if (!r.ok) {{ window.__wbDyPlay = {{ done: true, ok: false, error: "HTTP " + r.status }}; return; }}
        const d = await r.json();
        const aw = d && d.aweme_detail;
        if (!aw || !aw.video) {{ window.__wbDyPlay = {{ done: true, ok: false, error: "未获取到视频详情" }}; return; }}
        const brs = (Array.isArray(aw.video.bit_rate) ? aw.video.bit_rate : [])
          .filter((b) => b && b.is_bytevc1 === 0 && b.format !== "dash" && b.play_addr && Array.isArray(b.play_addr.url_list) && b.play_addr.url_list.length)
          .sort((a, b) => (a.bit_rate || 0) - (b.bit_rate || 0));
        const cands = [];
        for (const b of brs) for (const u of b.play_addr.url_list) if (u && !/media-video/i.test(u) && !cands.includes(u)) cands.push(u);
        const paH264 = (aw.video.play_addr_h264 && aw.video.play_addr_h264.url_list) || [];
        for (const u of paH264) if (u && !/media-video/i.test(u) && !cands.includes(u)) cands.push(u);
        const pa = (aw.video.play_addr && aw.video.play_addr.url_list) || [];
        for (const u of pa) if (u && !/media-video/i.test(u) && !cands.includes(u)) cands.push(u);
        if (!cands.length) {{ window.__wbDyPlay = {{ done: true, ok: false, error: "未解析到可用播放直链" }}; return; }}
        window.__wbDyPlay = {{ done: true, ok: true, stream_url: cands[0], stream_urls: cands.slice(0, 8) }};
      }} catch (e) {{
        window.__wbDyPlay = {{ done: true, ok: false, error: String(e && e.message || e).slice(0, 120) }};
      }}
    }})();
  }}, vid);
  let out = null;
  while ((Date.now() - tStart) < BUDGET_MS - 1500) {{
    await new Promise((r) => setTimeout(r, 450));
    const snap = await page.evaluate(() => (window.__wbDyPlay && window.__wbDyPlay.done ? window.__wbDyPlay : null)).catch(() => null);
    if (snap) {{ out = snap; break; }}
  }}
  console.log("__WB_JSON__" + JSON.stringify(out || {{ ok: false, error: "读取抖音直链超时，请稍后重试" }}));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: String(e && e.message || e).slice(0, 120) }}));
}}
"""
    with _EGO_DOUYIN_WARM_LOCK:
        res, err = _run_ego_js(js, timeout_sec=40, task_type="creator", task_title=f"读取原视频直链：{vid}")
    if err or not res or not res.get("ok") or not res.get("stream_url"):
        return {
            "ok": False,
            "mode": "external",
            "error": (res or {}).get("error") or err or "未能读取抖音直链，可点右上角去原平台打开。",
        }
    stream_url = str(res["stream_url"]).strip()
    stream_urls = [str(x).strip() for x in (res.get("stream_urls") or []) if x]
    if stream_url not in stream_urls:
        stream_urls.insert(0, stream_url)
    payload = {
        "ok": True,
        "mode": "proxy",
        "stream_url": stream_url,
        "stream_urls": stream_urls[:8],
        "src": "/api/viral-stream?url=" + urllib.parse.quote(stream_url, safe=""),
    }
    _VIRAL_PLAY_CACHE[vid] = (now, payload)
    return payload



def fetch_material_comments_via_ego(material_id: int, limit: int = 40) -> Dict[str, Any]:
    """Read visible top comments on a material's source_url using user's authorized ego-browser session.
    Strictly stops on login wall or CAPTCHA."""
    conn = db.get_conn()
    mat = conn.execute("SELECT id, title, platform, source_url FROM materials WHERE id=?", (material_id,)).fetchone()
    conn.close()
    if not mat:
        raise ValueError("素材不存在")
    url = (mat["source_url"] or "").strip()
    if not url or not url.startswith(("http://", "https://")):
        return {"ok": False, "status": "missing_url", "error": "该素材缺少原视频链接，请先补全 source_url 再获取热评。"}

    plat = mat["platform"] or detect_platform_from_url(url)
    js = f"""
const targetUrl = {json.dumps(url)};
const maxC = {int(min(50, max(5, limit)))};
const _space = "wb fetch comments " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto(targetUrl, {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 3500));
  for (let i = 0; i < 3; i++) {{
    await page.evaluate(() => window.scrollBy(0, 750));
    await new Promise((r) => setTimeout(r, 1200));
  }}
  const out = await page.evaluate((lim) => {{
    const bodyHead = (document.body?.innerText || "").slice(0, 1200);
    if (/请先登录|扫码登录|安全验证|拖动滑块|人机验证/.test(bodyHead) && location.href.includes("login")) {{
      return {{ ok: false, blocked: true, error: "遇到登录或验证码，已停止读取，请在 Ego Lite 中处理后再试。", items: [] }};
    }}
    const host = location.hostname || "";
    const items = [];
    if (host.includes("douyin.com")) {{
      const rows = [...document.querySelectorAll('[data-e2e="comment-item"], [class*="comment-item"]')];
      for (const el of rows.slice(0, lim)) {{
        const txt = (el.innerText || "").trim();
        if (!txt || txt.length < 3) continue;
        const lines = txt.split(/\\n+/).map(x => x.trim()).filter(Boolean);
        if (lines.length < 2) continue;
        const author = lines[0].slice(0, 24);
        const content = lines.slice(1).filter(l => !/^回复$|^展开|^收起$|^分享$|^赞$/.test(l) && !/^\\d+天前|^\\d+小时前|^\\d+分钟前|^刚刚$|^IP属地/.test(l)).slice(0, 2).join(" ").slice(0, 260);
        if (!content || content.length < 2) continue;
        const likeLine = lines.find(l => /^\\d+(?:\\.\\d+)?[万wW]?$/.test(l)) || "0";
        items.push({{ author, content, likes_text: likeLine, replies: 0 }});
      }}
    }} else if (host.includes("bilibili.com")) {{
      // Support both classic .reply-item and modern bili-comments shadow DOM
      const classic = [...document.querySelectorAll(".reply-item")];
      for (const el of classic.slice(0, lim)) {{
        const author = (el.querySelector(".user-name, .sub-user-name")?.innerText || "观众").trim();
        const content = (el.querySelector(".reply-content")?.innerText || "").trim().slice(0, 260);
        const likes_text = (el.querySelector(".reply-like span")?.innerText || "0").trim();
        if (content) items.push({{ author, content, likes_text, replies: 0 }});
      }}
      if (!items.length) {{
        const hostEl = document.querySelector("bili-comments");
        const sr = hostEl && hostEl.shadowRoot;
        if (sr) {{
          const threads = [...sr.querySelectorAll("bili-comment-thread-renderer")].slice(0, lim);
          for (const th of threads) {{
            const cr = th.shadowRoot?.querySelector("bili-comment-renderer")?.shadowRoot;
            if (!cr) continue;
            const rich = cr.querySelector("bili-rich-text")?.shadowRoot?.textContent?.trim() || "";
            const user = cr.querySelector("bili-comment-user-info")?.shadowRoot?.querySelector("#user-name")?.textContent?.trim() || "观众";
            const action = cr.querySelector("bili-comment-action-buttons-renderer")?.shadowRoot;
            const likeTxt = action?.querySelector("#like #count")?.textContent?.trim() || "0";
            if (rich) items.push({{ author: user.slice(0, 24), content: rich.slice(0, 260), likes_text: likeTxt, replies: 0 }});
          }}
        }}
      }}
    }} else if (host.includes("xiaohongshu.com")) {{
      const rows = [...document.querySelectorAll(".comment-item, .parent-comment")].slice(0, lim);
      for (const el of rows) {{
        const author = (el.querySelector(".name, .author-wrapper")?.innerText || "网友").trim().slice(0, 24);
        const content = (el.querySelector(".content, .note-text")?.innerText || "").trim().slice(0, 260);
        const likes_text = (el.querySelector(".like .count")?.innerText || "0").trim();
        if (content) items.push({{ author, content, likes_text, replies: 0 }});
      }}
    }}
    return {{ ok: true, blocked: false, host, items }};
  }}, maxC);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "抖音页面脚本异常：" + String(e && e.message || e).slice(0, 200), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=50, task_type="creator", task_title=f"抓取素材评论：# {material_id}")
    if err:
        return {"ok": False, "status": "error", "error": err}
    if not res or res.get("blocked"):
        return {"ok": False, "status": "blocked_auth", "error": (res or {}).get("error") or "遇到验证或登录限制，已停止。"}

    raw_items = res.get("items") or []
    if not raw_items:
        return {"ok": True, "added": 0, "total_seen": 0, "message": f"页面已打开（{plat}），但暂未检测到可见评论（可能无评论、需先在 Ego Lite 登录，或页面结构已改版）。"}

    conn = db.get_conn()
    existing = {r[0] for r in conn.execute("SELECT content FROM comments WHERE material_id=?", (material_id,)).fetchall()}
    added = 0
    ts = db.now_iso()
    for it in raw_items:
        content = str(it.get("content") or "").strip()
        if not content or content in existing:
            continue
        existing.add(content)
        likes = _parse_cn_count(it.get("likes_text")) or 0
        conn.execute(
            "INSERT INTO comments(material_id, author, content, likes, replies, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (material_id, str(it.get("author") or "网友")[:24], content[:300], likes, int(it.get("replies") or 0), ts),
        )
        added += 1
    total_cnt = conn.execute("SELECT COUNT(*) FROM comments WHERE material_id=?", (material_id,)).fetchone()[0]
    conn.execute("UPDATE materials SET comments_count=MAX(COALESCE(comments_count,0), ?), updated_at=? WHERE id=?", (total_cnt, ts, material_id))
    conn.commit()
    conn.close()
    return {"ok": True, "added": added, "total_comments": total_cnt}


def resolve_author_url_from_video_via_ego(video_url: str) -> str:
    """Resolve a creator's homepage URL from a video page using user's authorized ego-browser session."""
    target = (video_url or "").strip()
    if not target.startswith(("http://", "https://")):
        return ""
    js = f"""
const targetUrl = {json.dumps(target)};
const _space = "wb resolve author " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto(targetUrl, {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 2600));
  const out = await page.evaluate(async () => {{
    const host = location.hostname || "";
    if (host.includes("douyin.com")) {{
      // 1. 优先调抖音同源视频详情 API 拿真实作者 sec_uid（绝不误抓评论区/推荐栏里的陌生人！）
      const vm = location.pathname.match(/\\/video\\/(\\d+)/);
      if (vm && vm[1]) {{
        try {{
          const dr = await fetch(`/aweme/v1/web/aweme/detail/?device_platform=webapp&aid=6383&aweme_id=${{vm[1]}}`, {{ credentials: "include" }});
          if (dr.ok) {{
            const dd = await dr.json();
            const sec = dd && dd.aweme_detail && dd.aweme_detail.author && dd.aweme_detail.author.sec_uid;
            const nick = (dd && dd.aweme_detail && dd.aweme_detail.author && dd.aweme_detail.author.nickname) || "";
            if (sec) return {{ author_url: `https://www.douyin.com/user/${{sec}}`, author_nickname: nick }};
          }}
        }} catch (_) {{}}
      }}
      // 2. DOM 兜底严格限定在视频主信息区，禁止全页面盲抓第一个 /user/ 链接
      const scoped = document.querySelector('[data-e2e="detail-video-info"] a[href*="/user/MS4w"], [data-e2e="video-info"] a[href*="/user/MS4w"]');
      if (scoped && scoped.href) return {{ author_url: scoped.href.split("?")[0] }};
      return {{ author_url: "" }};
    }} else if (host.includes("bilibili.com")) {{
      const a = document.querySelector('.up-info-container a[href*="space.bilibili.com/"], .up-detail-top a[href*="space.bilibili.com/"]');
      if (a && a.href) return {{ author_url: a.href.split("?")[0] }};
    }} else if (host.includes("xiaohongshu.com")) {{
      const a = document.querySelector('.author-container a[href*="/user/profile/"]');
      if (a && a.href) return {{ author_url: a.href.split("?")[0] }};
    }}
    return {{ author_url: "" }};
  }});
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "抖音页面脚本异常：" + String(e && e.message || e).slice(0, 200), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=30, task_type="creator", task_title=f"反查作者主页：{video_url[:36]}")
    if err or not res:
        return ""
    u = str(res.get("author_url") or "").strip()
    return u if u.startswith(("http://", "https://")) else ""


def fetch_creator_profile_and_works_via_ego(creator_id: int, fetch_limit: Optional[int] = None) -> Dict[str, Any]:
    """Refresh creator full metrics (followers, total_likes, following, works_count, bio, ip_location, avatar)
    and collect/update recent works (likes, comments, collects, shares, views, cover, duration, published_at)
    via user's authorized ego-browser session (same-origin API for Douyin + scrolled DOM fallback)."""
    conn = db.get_conn()
    cr = conn.execute("SELECT * FROM creators WHERE id=?", (creator_id,)).fetchone()
    conn.close()
    if not cr:
        raise ValueError("对标账号不存在")
    url = (cr["url"] or "").strip()
    if not url or not url.startswith(("http://", "https://")):
        return {"ok": False, "status": "missing_url", "error": "请先点击「编辑链接」填入该博主主页 URL（不盲目抓取同名账号）。"}
    # 硬拦截：禁止把搜索结果页当个人主页去抓（否则会抓错人、还会把抖音号误识别成几亿赞！）
    if re.search(r"/search/|/search_result|\?type=user", url, re.IGNORECASE):
        msg = "当前保存的是「搜索结果页」链接，不是博主个人主页！请点「编辑链接」填入真实的 /user/ 主页地址。"
        tid = _create_task("creator", f"抓取爆款拦截：{cr['name']}")
        _update_task(tid, status="failed", progress="链接类型错误", append_log=f"{msg}\n错误链接：{url}")
        return {"ok": False, "status": "invalid_url", "error": msg}
    top_n = int(fetch_limit or 5)
    top_n = max(1, min(50, top_n))
    scan_pool = max(60, top_n)
    plat = cr["platform"] or detect_platform_from_url(url)

    js = f"""
const targetUrl = {json.dumps(url)};
const maxW = {scan_pool};
const _space = "wb creator sync " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto(targetUrl, {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 3800));
  for (let i = 0; i < 5; i++) {{
    await page.evaluate(() => window.scrollBy(0, 1000));
    await new Promise((r) => setTimeout(r, 950));
  }}
  await page.evaluate(() => window.scrollTo(0, 0));
  await new Promise((r) => setTimeout(r, 600));

  const out = await page.evaluate(async (lim) => {{
    const txt = (document.body?.innerText || "");
    if (/扫码登录|请先登录|安全验证|人机验证/.test(txt.slice(0, 600)) && location.href.includes("login")) {{
      return {{ ok: false, blocked: true, error: "遇到登录或验证码，已停止读取，请在 Ego Lite 中处理。" }};
    }}
    const host = location.hostname || "";
    const pick = (re) => {{ const m = txt.match(re); return m ? m[1].trim() : ""; }};
    let followers_text = pick(/([\\d.]+\\s*[亿万wWkK]?)\\s*(?:粉丝|关注者|订阅者)/) || pick(/粉丝\\s*([\\d.]+\\s*[亿万wWkK]?)/);
    let total_likes_text = pick(/([\\d.]+\\s*[亿万wWkK]?)\\s*(?:获赞|点赞)/) || pick(/(?:获赞|总赞)\\s*([\\d.]+\\s*[亿万wWkK]?)/);
    let following_text = pick(/([\\d.]+\\s*[亿万wWkK]?)\\s*关注/) || pick(/关注\\s*([\\d.]+\\s*[亿万wWkK]?)/);
    let works_count_text = pick(/作品\\s*(\\d+)/) || pick(/(\\d+)\\s*作品/);
    let bio = "";
    let author_nickname = (document.querySelector('[data-e2e="user-info"] h1, h1')?.innerText || "").trim().slice(0, 60);
    let ip_location = pick(/IP属地[：:]\\s*([^\\s\\n]+)/);
    let avatar = document.querySelector('meta[property="og:image"]')?.content || "";
    let works = [];
    const seen = new Set();

    // Channel 1: Douyin same-origin API for full profile stats & rich post metrics
    if (host.includes("douyin.com")) {{
      const sm = location.pathname.match(/\\/user\\/([^/?#]+)/);
      const secUid = sm ? sm[1] : "";
      if (secUid) {{
        try {{
          const pr = await fetch(`/aweme/v1/web/user/profile/other/?device_platform=webapp&aid=6383&sec_user_id=${{encodeURIComponent(secUid)}}`, {{ credentials: "include" }});
          if (pr.ok) {{
            const pd = await pr.json();
            const u = pd && pd.user;
            if (u) {{
              if (u.nickname) author_nickname = String(u.nickname).trim();
              if (u.follower_count != null) followers_text = String(u.follower_count);
              if (u.total_favorited != null) total_likes_text = String(u.total_favorited);
              if (u.following_count != null) following_text = String(u.following_count);
              if (u.aweme_count != null) works_count_text = String(u.aweme_count);
              if (u.signature) bio = String(u.signature).trim().slice(0, 220);
              if (u.ip_location) ip_location = String(u.ip_location).replace(/^IP属地[：:]/, "").trim();
              const av = (u.avatar_larger && u.avatar_larger.url_list && u.avatar_larger.url_list[0]) || (u.avatar_thumb && u.avatar_thumb.url_list && u.avatar_thumb.url_list[0]) || "";
              if (av) avatar = av;
            }}
          }}
        }} catch (_) {{}}
        try {{
          let maxCursor = 0;
          for (let round = 0; round < 3 && works.length < lim; round++) {{
            const cnt = Math.min(20, lim - works.length);
            const ar = await fetch(`/aweme/v1/web/aweme/post/?device_platform=webapp&aid=6383&sec_user_id=${{encodeURIComponent(secUid)}}&count=${{cnt}}&max_cursor=${{maxCursor}}`, {{ credentials: "include" }});
            if (!ar.ok) break;
            const ad = await ar.json();
            const list = (ad && ad.aweme_list) || [];
            if (!list.length) break;
            for (const a of list) {{
              const id = a.aweme_id;
              if (!id) continue;
              const href = `https://www.douyin.com/video/${{id}}`;
              if (seen.has(href)) continue;
              seen.add(href);
              const st = a.statistics || {{}};
              const cv = (a.video && a.video.cover && a.video.cover.url_list && a.video.cover.url_list[0]) || "";
              const durMs = a.duration || (a.video && a.video.duration) || 0;
              const pubTs = a.create_time ? new Date(a.create_time * 1000).toISOString().slice(0, 19).replace("T", " ") : "";
              const rawDesc = String(a.desc || ("抖音视频 " + id)).trim();
              const tagList = [];
              if (Array.isArray(a.text_extra)) {{
                for (const te of a.text_extra) {{
                  if (te && te.hashtag_name) tagList.push(String(te.hashtag_name).trim());
                }}
              }}
              for (const m of rawDesc.matchAll(/#([^\\s#@]+)/g)) {{
                if (m[1] && !tagList.includes(m[1])) tagList.push(m[1]);
              }}
              works.push({{
                title: rawDesc.replace(/\\s+/g, " ").slice(0, 120),
                description: rawDesc.slice(0, 2000),
                tags: tagList.slice(0, 20).join(","),
                url: href,
                likes: st.digg_count || 0,
                comments: st.comment_count || 0,
                collects: st.collect_count || 0,
                shares: st.share_count || 0,
                views: st.play_count || 0,
                duration_sec: Math.round(durMs / 1000),
                cover: cv,
                published_at: pubTs,
              }});
              if (works.length >= lim) break;
            }}
            if (!ad.has_more) break;
            maxCursor = ad.max_cursor || 0;
          }}
        }} catch (_) {{}}
      }}
      // Fallback: scrolled DOM scraping
      if (!works.length) {{
        for (const a of document.querySelectorAll('a[href*="/video/"], a[href*="/note/"]')) {{
          const href = a.href.split("?")[0];
          if (!/\\/(video|note)\\/\\d+/.test(href) || seen.has(href)) continue;
          seen.add(href);
          const cardText = (a.innerText || "").replace(/\\s+/g, " ").trim();
          const img = a.querySelector("img");
          const alt = img ? (img.getAttribute("alt") || "").trim() : "";
          const title = (alt || cardText.replace(/^\\d+(?:\\.\\d+)?[万wW]?\\s*/, "")).slice(0, 120);
          const lm = cardText.match(/([\\d.]+\\s*[万wW]?)/);
          if (title) works.push({{
            title,
            url: href,
            likes_text: lm ? lm[1] : "",
            cover: img ? (img.currentSrc || img.src || "") : "",
          }});
          if (works.length >= lim) break;
        }}
      }}
    }} else if (host.includes("bilibili.com")) {{
      for (const a of document.querySelectorAll('a[href*="/video/BV"]')) {{
        const href = a.href.split("?")[0];
        if (seen.has(href)) continue;
        const title = (a.getAttribute("title") || a.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 120);
        if (!title || title.length < 3) continue;
        seen.add(href);
        const img = a.querySelector("img") || a.parentElement?.querySelector("img");
        works.push({{ title, url: href, cover: img ? (img.currentSrc || img.src || "") : "" }});
        if (works.length >= lim) break;
      }}
    }} else if (host.includes("xiaohongshu.com")) {{
      for (const a of document.querySelectorAll('a[href*="/explore/"], a[href*="/discovery/item/"]')) {{
        const href = a.href.split("?")[0];
        if (!/\\/explore\\/|\\/discovery\\/item\\//.test(href) || seen.has(href)) continue;
        seen.add(href);
        const title = (a.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 120);
        const img = a.querySelector("img");
        if (title) works.push({{ title, url: href, cover: img ? (img.currentSrc || img.src || "") : "" }});
        if (works.length >= lim) break;
      }}
    }}
    return {{ ok: true, blocked: false, author_nickname, followers_text, total_likes_text, following_text, works_count_text, bio, ip_location, avatar, works }};
  }}, maxW);
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "抖音页面脚本异常：" + String(e && e.message || e).slice(0, 200), items: [] }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
    res, err = _run_ego_js(js, timeout_sec=65, task_type="creator", task_title=f"抓取爆款：{cr['name']}（{plat}）")
    if err:
        return {"ok": False, "status": "error", "error": err}
    if not res or res.get("blocked"):
        return {"ok": False, "status": "blocked_auth", "error": (res or {}).get("error") or "遇到登录或验证码，已停止。"}

    ts = db.now_iso()
    actual_nick = str(res.get("author_nickname") or "").strip()
    # 硬校验：核对主页实际昵称与库里博主名是否相关，防止绑错主页链接抓来卖鞋/跳舞视频污染数据库
    if actual_nick:
        def _norm_nick(s: str) -> str:
            s = re.sub(r"[（(].*?[）)]", "", s or "")
            s = re.sub(r"(?i)clips?", "", s)
            return re.sub(r"[\s_\-·.,，。!！?？]+", "", s).lower()
        exp_n = _norm_nick(cr["name"])
        act_n = _norm_nick(actual_nick)
        overlap = (len(exp_n) >= 2 and (exp_n in act_n or act_n in exp_n)) or (
            len(set(exp_n) & set(act_n)) >= min(2, max(1, len(set(exp_n))))
        )
        if exp_n and act_n and not overlap:
            msg = f"主页账号不匹配！库里是「{cr['name']}」，但该链接实际主页是「{actual_nick}」。已拦截，未写入任何视频。"
            tid = _create_task("creator", f"抓取爆款拦截：{cr['name']} ≠ {actual_nick}")
            _update_task(tid, status="failed", progress="账号不匹配", append_log=f"{msg}\n链接：{url}")
            return {"ok": False, "status": "nickname_mismatch", "error": msg}

    followers = _parse_cn_count(res.get("followers_text"))
    total_likes = _parse_cn_count(res.get("total_likes_text"))
    # 防误解析：超过 50 亿视为把抖音号/手机号误读成获赞，丢弃不用
    if total_likes is not None and total_likes > 5_000_000_000:
        total_likes = None
    following_count = _parse_cn_count(res.get("following_text"))
    works_count = _parse_cn_count(res.get("works_count_text"))
    bio = str(res.get("bio") or "").strip()[:220]
    ip_location = str(res.get("ip_location") or "").strip()[:40]
    avatar = (res.get("avatar") or "").strip()
    raw_works = res.get("works") or []

    # 过滤掉用户已标记「不喜欢」的视频，下次抓取自动跳过并由后面高热度视频补满 Top N
    conn = db.get_conn()
    disliked_urls = {
        r["source_url"]
        for r in conn.execute(
            "SELECT source_url FROM creator_works WHERE creator_id=? AND is_disliked=1",
            (creator_id,),
        ).fetchall()
    }
    raw_works_filtered = [
        w for w in raw_works
        if str(w.get("url") or "").strip() not in disliked_urls
    ]

    # 按「最多点赞 / 最多收藏 / 最多分享」爆款综合权重排序，每次精准挑前 top_n（默认 5 条）
    def _viral_score(item: Dict[str, Any]) -> int:
        lk = int(item["likes"]) if item.get("likes") is not None else (_parse_cn_count(item.get("likes_text")) or 0)
        cl = int(item.get("collects") or 0)
        sh = int(item.get("shares") or 0)
        return lk + cl * 2 + sh * 3

    works = sorted(raw_works_filtered, key=_viral_score, reverse=True)[:top_n]
    scanned_count = len(raw_works)
    skipped_disliked = len(raw_works) - len(raw_works_filtered)
    stats_snap = {
        "followers": followers,
        "total_likes": total_likes,
        "following_count": following_count,
        "works_count": works_count,
        "ip_location": ip_location,
        "updated_at": ts,
    }
    sets = ["updated_at=?", "followers_updated_at=?", "stats_json=?"]
    vals: List[Any] = [ts, ts, json.dumps(stats_snap, ensure_ascii=False)]
    if followers is not None:
        sets.append("followers=?"); vals.append(followers)
    if total_likes is not None:
        sets.append("total_likes=?"); vals.append(total_likes)
    if following_count is not None:
        sets.append("following_count=?"); vals.append(following_count)
    if works_count is not None:
        sets.append("works_count=?"); vals.append(works_count)
    if bio:
        sets.append("bio=?"); vals.append(bio)
    if ip_location:
        sets.append("ip_location=?"); vals.append(ip_location)
    if avatar.startswith("http"):
        sets.append("avatar_url=?"); vals.append(avatar)
    vals.append(creator_id)
    conn.execute(f"UPDATE creators SET {', '.join(sets)} WHERE id=?", vals)

    added = 0
    updated = 0
    for w in works:
        title = str(w.get("title") or "").strip()
        wurl = str(w.get("url") or "").strip()
        if not title or not wurl:
            continue
        desc = str(w.get("description") or title).strip()[:2000]
        tags_str = str(w.get("tags") or "").strip()
        if not tags_str:
            tags_str = ",".join(re.findall(r"#([^\s#@]+)", desc)[:20])
        likes = int(w["likes"]) if w.get("likes") is not None else (_parse_cn_count(w.get("likes_text")) or 0)
        comments_cnt = int(w.get("comments") or 0)
        collects = int(w.get("collects") or 0)
        shares = int(w.get("shares") or 0)
        views = int(w.get("views") or 0)
        dur = float(w.get("duration_sec") or 0)
        cover = str(w.get("cover") or "").strip()
        pub = str(w.get("published_at") or ts)

        # Save into staging pool creator_works (NEVER auto-pollute materials / 全部平台)
        existing_w = conn.execute("SELECT id, is_adopted, adopted_material_id FROM creator_works WHERE source_url=?", (wurl,)).fetchone()
        if existing_w:
            conn.execute(
                """
                UPDATE creator_works SET
                    creator_id=?,
                    title=?,
                    description=CASE WHEN ?<>'' THEN ? ELSE description END,
                    tags=CASE WHEN ?<>'' THEN ? ELSE tags END,
                    likes=CASE WHEN ?>0 THEN ? ELSE likes END,
                    comments_count=CASE WHEN ?>0 THEN ? ELSE comments_count END,
                    collects=CASE WHEN ?>0 THEN ? ELSE collects END,
                    shares=CASE WHEN ?>0 THEN ? ELSE shares END,
                    views=CASE WHEN ?>0 THEN ? ELSE views END,
                    duration_sec=CASE WHEN ?>0 THEN ? ELSE duration_sec END,
                    cover_path=CASE WHEN ?<>'' THEN ? ELSE cover_path END,
                    published_at=CASE WHEN ?<>'' THEN ? ELSE published_at END,
                    updated_at=?
                WHERE id=?
                """,
                (creator_id, title, desc, desc, tags_str, tags_str, likes, likes, comments_cnt, comments_cnt, collects, collects, shares, shares, views, views, dur, dur, cover, cover, pub, pub, ts, existing_w["id"]),
            )
            updated += 1
        else:
            # Check if already present in materials from earlier adoption
            mat_hit = conn.execute("SELECT id FROM materials WHERE source_url=? AND is_deleted=0", (wurl,)).fetchone()
            conn.execute(
                """
                INSERT INTO creator_works(
                    creator_id, platform, title, description, tags, source_url, cover_path,
                    duration_sec, views, likes, comments_count, collects, shares, published_at,
                    is_adopted, adopted_material_id, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (creator_id, plat, title, desc, tags_str, wurl, cover, dur, views, likes, comments_cnt, collects, shares, pub, 1 if mat_hit else 0, mat_hit["id"] if mat_hit else None, ts, ts),
            )
            added += 1

        # If user previously adopted it into materials, keep its metrics fresh
        existing_mat = conn.execute("SELECT id FROM materials WHERE source_url=? AND is_deleted=0", (wurl,)).fetchone()
        if existing_mat:
            is_viral = 1 if (likes or 0) >= 1000 else 0
            conn.execute(
                """
                UPDATE materials SET
                    likes=CASE WHEN ?>0 THEN ? ELSE likes END,
                    comments_count=CASE WHEN ?>0 THEN ? ELSE comments_count END,
                    collects=CASE WHEN ?>0 THEN ? ELSE collects END,
                    shares=CASE WHEN ?>0 THEN ? ELSE shares END,
                    views=CASE WHEN ?>0 THEN ? ELSE views END,
                    cover_path=CASE WHEN ?<>'' THEN ? ELSE cover_path END,
                    is_viral=MAX(is_viral, ?),
                    updated_at=?
                WHERE id=?
                """,
                (likes, likes, comments_cnt, comments_cnt, collects, collects, shares, shares, views, views, cover, cover, is_viral, ts, existing_mat["id"]),
            )
    conn.commit()
    conn.close()
    return {
        "ok": True,
        "followers": followers,
        "total_likes": total_likes,
        "following_count": following_count,
        "works_count": works_count,
        "ip_location": ip_location,
        "seen_works": len(works),
        "scanned_works": scanned_count,
        "added_works": added,
        "updated_works": updated,
        "updated_at": ts,
    }


def adopt_creator_works(creator_id: int, work_ids: List[int]) -> Dict[str, Any]:
    """Promote ONLY user-selected creator_works into materials (全部平台 / 本地采集仓库)."""
    ids = [int(x) for x in (work_ids or []) if str(x).isdigit()]
    if not ids:
        raise ValueError("请先勾选要采纳的视频")
    conn = db.get_conn()
    cr = conn.execute("SELECT id, name, platform FROM creators WHERE id=?", (creator_id,)).fetchone()
    if not cr:
        conn.close()
        raise ValueError("对标账号不存在")
    ts = db.now_iso()
    adopted = 0
    already = 0
    mat_ids: List[int] = []
    for wid in ids:
        w = conn.execute("SELECT * FROM creator_works WHERE id=? AND creator_id=?", (wid, creator_id)).fetchone()
        if not w:
            continue
        existing = conn.execute("SELECT id FROM materials WHERE source_url=? AND is_deleted=0", (w["source_url"],)).fetchone()
        if existing:
            mid = int(existing["id"])
            already += 1
        else:
            is_viral = 1 if int(w["likes"] or 0) >= 1000 else 0
            cur = conn.execute(
                """
                INSERT INTO materials(
                    creator_id, creator_name, platform, content_type, title, source_url,
                    cover_path, duration_sec, views, likes, comments_count, collects, shares,
                    tags, is_viral, is_read, status, published_at, created_at, updated_at
                ) VALUES (?, ?, ?, '视频', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'metadata', ?, ?, ?)
                """,
                (
                    cr["id"], cr["name"], w["platform"] or cr["platform"], w["title"], w["source_url"],
                    w["cover_path"], w["duration_sec"], w["views"], w["likes"], w["comments_count"],
                    w["collects"], w["shares"], w["tags"], is_viral, w["published_at"] or ts, ts, ts,
                ),
            )
            mid = int(cur.lastrowid)
            adopted += 1
        conn.execute(
            "UPDATE creator_works SET is_adopted=1, adopted_material_id=?, updated_at=? WHERE id=?",
            (mid, ts, wid),
        )
        mat_ids.append(mid)
    conn.commit()
    conn.close()
    return {"ok": True, "adopted": adopted, "already": already, "material_ids": mat_ids}


def sync_all_active_creators() -> Dict[str, Any]:
    """Sequentially refresh all active non-bucket creators with valid profile URLs (top 5 viral works each)."""
    conn = db.get_conn()
    rows = conn.execute(
        "SELECT id, name, platform, url, fetch_limit FROM creators WHERE is_system_bucket=0 AND COALESCE(status,'active')!='paused' ORDER BY id ASC"
    ).fetchall()
    conn.close()
    targets = [dict(r) for r in rows if str(r["url"] or "").strip().startswith(("http://", "https://"))]
    skipped = len(rows) - len(targets)
    ok_cnt = 0
    fail_cnt = 0
    added_total = 0
    updated_total = 0
    details: List[Dict[str, Any]] = []
    for c in targets:
        try:
            r = fetch_creator_profile_and_works_via_ego(int(c["id"]))
            if r.get("ok"):
                ok_cnt += 1
                added_total += int(r.get("added_works") or 0)
                updated_total += int(r.get("updated_works") or 0)
            else:
                fail_cnt += 1
            details.append({"id": c["id"], "name": c["name"], "ok": bool(r.get("ok")), "error": r.get("error", ""), "added": r.get("added_works", 0), "updated": r.get("updated_works", 0)})
        except Exception as e:
            fail_cnt += 1
            details.append({"id": c["id"], "name": c["name"], "ok": False, "error": str(e)})
    ts = db.now_iso()
    db.update_settings({"creators_last_auto_sync": ts, "creators_last_auto_sync_date": ts[:10]})
    return {
        "ok": True,
        "total_targets": len(targets),
        "skipped_missing_url": skipped,
        "synced_ok": ok_cnt,
        "failed": fail_cnt,
        "added_works": added_total,
        "updated_works": updated_total,
        "synced_at": ts,
        "details": details,
    }


def discover_trend_sources_ai(industry: str) -> Dict[str, Any]:
    """Use Gemini to recommend public no-key RSS/Atom/HN sources for ANY industry, live-test every single one, and save."""
    ind = (industry or "").strip()
    if not ind:
        raise ValueError("请输入赛道/领域名称")
    db.update_settings({"industry_focus": ind})

    llm_raw, llm_err = _call_llm_with_error(
        "你是资深互联网情报架构师。用户会给你一个任意中文行业/赛道（例如：香港保险、美妆护肤、宠物萌宠、咖啡餐饮、AI 编程）。\n"
        "请推荐 6~8 个真实存在、免费免登录、可直接抓取的公开 RSS/Atom XML 源或 Hacker News Algolia JSON 查询源（格式如 `https://hn.algolia.com/api/v1/search?query=关键词&tags=story&hitsPerPage=15`）。\n"
        "严格返回 JSON（不要 markdown 代码块）：{\"sources\":[{\"name\":\"显示名\",\"source_type\":\"rss|hn_json\",\"url_or_query\":\"https://...\",\"description\":\"一句话说明\"}]}。\n"
        "优先推荐知名稳定官方源（如 36kr.com/feed、sspai.com/feed、ifanr.com/feed、huxiu.com/rss/0.xml、tmtpost.com/feed、techcrunch.com 等或贴合该行业的英文权威 RSS 与 HN 英文关键词查询）。绝不编造域名。",
        f"目标赛道：{ind}",
        timeout_sec=50,
        json_mode=True,
    )
    if llm_err or not llm_raw:
        raise ValueError(f"AI 发现信源失败：{llm_err or '未配置大模型'}")
    parsed = _parse_llm_json(llm_raw)
    cands = parsed.get("sources") if isinstance(parsed, dict) else []
    if not isinstance(cands, list) or not cands:
        raise ValueError("AI 未返回有效信源候选")

    ts = db.now_iso()
    online_cnt = 0
    added_cnt = 0
    details: List[Dict[str, Any]] = []
    for c in cands[:10]:
        url = str(c.get("url_or_query") or "").strip()
        name = str(c.get("name") or url).strip()[:40]
        stype = "hn_json" if "hn.algolia.com" in url else "rss"
        desc = str(c.get("description") or "AI 自动发现").strip()[:120]
        if not url.startswith(("https://", "http://")):
            continue
        items, err = fetch_rss_or_hn({"url_or_query": url, "source_type": stype})
        ok = (not err) and len(items) > 0
        conn = db.get_conn()
        conn.execute(
            """
            INSERT INTO trend_sources(industry, name, source_type, origin, url_or_query, description, enabled, status, last_error, item_count, last_fetched_at)
            VALUES (?, ?, ?, 'ai_discovered', ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(industry, url_or_query) DO UPDATE SET
              status=excluded.status, enabled=excluded.enabled, last_error=excluded.last_error,
              item_count=excluded.item_count, last_fetched_at=excluded.last_fetched_at
            """,
            (ind, name, stype, url, desc, 1 if ok else 0, "online" if ok else "offline", "" if ok else (err or "返回 0 条")[:200], len(items), ts),
        )
        if ok:
            online_cnt += 1
            for it in items:
                cur = conn.execute(
                    "INSERT OR IGNORE INTO trend_items(source_name, industry, category, title, summary, url, heat_score, published_at, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (name, ind, it["category"], it["title"], it["summary"], it["url"], it["heat_score"], it["published_at"], ts),
                )
                if cur.rowcount > 0:
                    added_cnt += 1
        conn.commit()
        conn.close()
        details.append({"name": name, "url": url, "ok": ok, "count": len(items), "error": err[:100] if err else ""})

    return {"industry": ind, "tested": len(details), "online": online_cnt, "added_items": added_cnt, "details": details}


def generate_trend_daily_brief(industry: str, force: bool = False) -> Dict[str, Any]:
    """Generate and cache today's industry overview + 3 AI topic recommendations."""
    d_str = db.today_str()
    conn = db.get_conn()
    if not force:
        cached = conn.execute(
            "SELECT * FROM trend_briefs WHERE industry=? AND date_str=?",
            (industry, d_str),
        ).fetchone()
        if cached:
            conn.close()
            d = dict(cached)
            d["picks"] = json.loads(d.pop("picks_json") or "[]")
            return d

    rows = [
        dict(r)
        for r in conn.execute(
            "SELECT id, title, title_zh, summary, summary_zh, source_name, category, heat_score, url, published_at FROM trend_items WHERE industry=? ORDER BY heat_score DESC, published_at DESC LIMIT 15",
            (industry,),
        ).fetchall()
    ]
    conn.close()
    if not rows:
        return {
            "industry": industry,
            "date_str": d_str,
            "mode": "empty",
            "summary": "当前赛道还没有抓到热点，先点右上角「立即抓取」。",
            "picks": [],
            "item_count": 0,
            "created_at": db.now_iso(),
        }

    digest_lines = []
    for i, it in enumerate(rows, 1):
        t = (it.get("title_zh") or it.get("title") or "").strip()
        digest_lines.append(f"{i}. [热度{it['heat_score']}|{it['source_name']}] {t} (url:{it['url']})")

    llm_raw, llm_err = _call_llm_with_error(
        "你是资深中文自媒体总编。根据提供的当日实时热点列表，严格返回 JSON（不要 markdown 代码块），包含：\n"
        "- summary: 2~3句大白话今日行业总览（发生了什么、风向往哪走）；\n"
        "- picks: 恰好 3 个对象数组，每个含 title(口播选题标题), heat(整数0-100), angle(一句话切入角度), hook(直接能开拍的第1句反差钩子), ref_title(关联的热点简称), ref_url(取自输入列表中真实的 url)。严禁编造输入里没有的事件或链接。",
        f"赛道：{industry}\n今日热点 Top {len(rows)}：\n" + "\n".join(digest_lines),
        timeout_sec=60,
        json_mode=True,
    )

    mode = "local_rule"
    summary = f"基于「{industry}」最近 {len(rows)} 条热点自动汇总（{('模型调用失败：' + llm_err) if llm_err else '未配置大模型'}）。"
    picks: List[Dict[str, Any]] = []
    if llm_raw:
        try:
            m = re.search(r"\{.*\}", llm_raw, re.DOTALL)
            if m:
                parsed = json.loads(m.group(0))
                if parsed.get("summary") and isinstance(parsed.get("picks"), list) and parsed["picks"]:
                    summary = str(parsed["summary"]).strip()
                    picks = [
                        {
                            "title": str(p.get("title") or "").strip(),
                            "heat": int(p.get("heat") or 80),
                            "angle": str(p.get("angle") or "").strip(),
                            "hook": str(p.get("hook") or "").strip(),
                            "ref_title": str(p.get("ref_title") or "").strip(),
                            "ref_url": str(p.get("ref_url") or "").strip(),
                        }
                        for p in parsed["picks"][:3]
                        if str(p.get("title") or "").strip()
                    ]
                    if picks:
                        mode = "llm"
        except Exception:
            pass

    if not picks:
        for it in rows[:3]:
            t = (it.get("title_zh") or it.get("title") or "").strip()
            picks.append({
                "title": t[:36],
                "heat": int(it.get("heat_score") or 75),
                "angle": f"借「{it['source_name']}」一手信号，翻译成普通人能用上的实操或避坑结论。",
                "hook": f"刚刷到这条动态：「{t[:26]}」，其实真正跟你有关系的是这 1 点。",
                "ref_title": t[:24],
                "ref_url": it.get("url") or "",
            })

    ts = db.now_iso()
    conn = db.get_conn()
    conn.execute(
        """
        INSERT INTO trend_briefs(industry, date_str, mode, summary, picks_json, item_count, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(industry, date_str) DO UPDATE SET
          mode=excluded.mode, summary=excluded.summary, picks_json=excluded.picks_json,
          item_count=excluded.item_count, created_at=excluded.created_at
        """,
        (industry, d_str, mode, summary, json.dumps(picks, ensure_ascii=False), len(rows), ts),
    )
    conn.commit()
    conn.close()
    return {
        "industry": industry,
        "date_str": d_str,
        "mode": mode,
        "summary": summary,
        "picks": picks,
        "item_count": len(rows),
        "created_at": ts,
    }


def search_github_repos(keyword: str, limit: int = 6) -> List[Dict[str, Any]]:
    """Fetch real, public, no-auth GitHub repository evidence matching keyword."""
    import urllib.parse
    kw = (keyword or "").strip()
    if not kw:
        return []
    q = urllib.parse.urlencode({"q": kw, "sort": "stars", "order": "desc", "per_page": str(limit)})
    url = f"https://api.github.com/search/repositories?{q}"
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "CreatorWorkbench/1.0 (+local-research)",
            "Accept": "application/vnd.github+json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            data = json.loads(resp.read().decode("utf-8", errors="replace"))
    except Exception:
        return []
    out: List[Dict[str, Any]] = []
    for item in (data.get("items") or [])[:limit]:
        out.append({
            "name": item.get("full_name") or item.get("name") or "",
            "url": item.get("html_url") or "",
            "description": (item.get("description") or "").strip()[:180],
            "stars": int(item.get("stargazers_count") or 0),
            "language": item.get("language") or "",
            "updated_at": (item.get("pushed_at") or "")[:10],
        })
    return out


def analyze_material_breakdown(material_id: int, use_comments: bool = True) -> Dict[str, Any]:
    """Semantic breakdown via configured LLM (prefers corrected transcript), honest local fallback."""
    conn = db.get_conn()
    mat = conn.execute("SELECT * FROM materials WHERE id=?", (material_id,)).fetchone()
    cmt_rows = []
    if use_comments:
        cmt_rows = conn.execute(
            "SELECT author, content, likes, replies FROM comments WHERE material_id=? ORDER BY likes DESC, id DESC LIMIT 20",
            (material_id,),
        ).fetchall()
    conn.close()
    if not mat:
        raise ValueError("素材不存在")

    s_now = db.get_settings()
    ops_snapshot = {
        "revision": int(s_now.get("ops_revision") or "0"),
        "updated_at": s_now.get("ops_updated_at") or "",
        "who": (s_now.get("ops_who") or "").strip(),
        "audience": (s_now.get("ops_audience") or "").strip(),
        "style": (s_now.get("ops_style") or "").strip(),
        "product": (s_now.get("ops_product") or "").strip(),
    }
    has_ops = any((ops_snapshot["who"], ops_snapshot["audience"], ops_snapshot["style"], ops_snapshot["product"]))
    comments_used = len(cmt_rows) if use_comments else 0
    ops_prompt = ""
    if has_ops:
        ops_prompt = (
            f"\n运营资料（修订 v{ops_snapshot['revision']}）：\n"
            f"- 我是谁：{ops_snapshot['who'] or '未填'}\n"
            f"- 目标受众：{ops_snapshot['audience'] or '未填'}\n"
            f"- 表达风格：{ops_snapshot['style'] or '未填'}\n"
            f"- 商业与产品：{ops_snapshot['product'] or '未填'}\n"
            "请把借鉴建议和痛点迁移紧扣以上账号定位输出。"
        )
    cmt_prompt = ""
    if cmt_rows:
        cmt_lines = "\n".join(
            f"- [{r['likes']}赞] {r['author']}：{str(r['content'])[:120]}" for r in cmt_rows
        )
        cmt_prompt = f"\n评论区高赞反馈（共 {len(cmt_rows)} 条，请结合受众真实需求/疑虑做拆解与借鉴）：\n{cmt_lines}"

    mat_d = dict(mat)
    used_corrected = False
    corr_json = (mat_d.get("transcript_corrected_json") or "").strip()
    corr_text = (mat_d.get("transcript_corrected_text") or "").strip()
    if corr_json and corr_json != "[]":
        segs = json.loads(corr_json)
        full_text = corr_text or "\n".join(s.get("text", "") for s in segs)
        used_corrected = True
    else:
        segs = json.loads(mat_d.get("transcript_json") or "[]")
        full_text = (mat_d.get("transcript_text") or "").strip()

    if not segs and full_text:
        for i, line in enumerate([l.strip() for l in re.split(r"[。！？\n]+", full_text) if l.strip()]):
            segs.append({"start": i * 5, "end": (i + 1) * 5, "label": f"{(i*5)//60:02d}:{(i*5)%60:02d}", "text": line})

    if not segs:
        raise ValueError("该素材暂无逐字稿，请先点击「离线转写」提取逐字稿。")

    # Try configured LLM first for real semantic breakdown
    excerpt_lines = "\n".join(f"{i}:[{s.get('label','')}]{s.get('text','')}" for i, s in enumerate(segs[:160]))
    llm_raw, llm_err = _call_llm_with_error(
        "你是顶级短视频爆款文案拆解专家。请忽略明显的语音识别同音错字按语义理解，严格返回 JSON（不要 markdown 代码块），包含字段：\n"
        "- summary: 2~3句核心总结（为什么火、受众是谁、核心承诺是什么）；\n"
        "- structure: 3~5个结构块数组，每项含 title(阶段名), seg_start(0-based整数), seg_end(整数), range_label(如'第1-8段'), preview(原句摘录≤140字), analysis(为什么这样编排)；\n"
        "- hooks: 1~3个开场钩子对象数组，每项含 seg_index(整数), label(时间), text(原句), analysis, borrow；\n"
        "- pains: 0~4个真实痛点对象数组（如果全文没有明确痛点请返回空数组 []，绝不硬凑！），每项含 seg_index, label, text, analysis, borrow；\n"
        "- quotes: 2~5个高价值金句对象数组，每项含 seg_index, label, text, analysis, borrow；\n"
        "- takeaways: 3~4条具体可复用借鉴要点字符串数组。",
        f"标题：{mat_d['title']}\n作者：{mat_d.get('creator_name','')}\n平台：{mat_d.get('platform','')}{ops_prompt}{cmt_prompt}\n"
        f"分段逐字稿（共 {len(segs)} 段，前 160 段索引:时间:原文）：\n{excerpt_lines}",
        timeout_sec=75,
        json_mode=True,
    )
    if llm_raw:
        try:
            parsed = _parse_llm_json(llm_raw)
            if isinstance(parsed, dict):
                parsed["mode"] = "llm"
                parsed["used_corrected"] = used_corrected
                parsed["ops_snapshot"] = ops_snapshot
                parsed["comments_used"] = comments_used
                parsed["updated_at"] = db.now_iso()
                # Ensure safe defaults
                parsed.setdefault("structure", [])
                parsed.setdefault("hooks", [])
                parsed.setdefault("pains", [])
                parsed.setdefault("quotes", [])
                parsed.setdefault("takeaways", [])
                _save_breakdown(material_id, parsed)
                return parsed
        except Exception as e:
            llm_err = f"JSON 解析失败：{e}"

    # Honest local rule-based fallback
    n = len(segs)
    opening_end = min(3, n)
    hooks = []
    for i in range(opening_end):
        t = segs[i]["text"]
        if len(t) >= 4:
            hooks.append({
                "seg_index": i,
                "label": segs[i].get("label", "00:00"),
                "text": t,
                "analysis": "位于开场前 3 句黄金区，承担抓注意力与立承诺作用。",
                "borrow": "保留反差或直抛结论的节奏，把主语换成你自己的真实经历。",
            })

    pain_kws = ("痛", "难", "坑", "亏", "怕", "焦虑", "迷茫", "没钱", "骂", "翻车", "踩坑", "别", "千万", "为什么", "怎么", "?", "？", "问题")
    pains = []
    for i, s in enumerate(segs):
        t = s["text"]
        if any(k in t for k in pain_kws) and 6 <= len(t) <= 120:
            pains.append({
                "seg_index": i,
                "label": s.get("label", ""),
                "text": t,
                "analysis": "命中痛点/反问/避坑词，容易触发观众代入与评论区争论。",
                "borrow": "可放在开场后 15 秒或收尾前，直答观众真实卡点。",
            })
        if len(pains) >= 6:
            break

    quotes = []
    for i, s in enumerate(segs):
        t = s["text"]
        if len(t) < 12 or len(t) > 100:
            continue
        has_num = bool(re.search(r"\d+\s*(?:%|万|亿|倍|元|块|天|小时|分钟|秒|年|个|条|次|万字)?", t))
        has_contrast = any(w in t for w in ("其实", "说白了", "本质", "唯一", "永远", "千万", "根本", "就像", "秘诀", "真相"))
        if has_num or has_contrast:
            analysis = "含具体数字或量化指标，信息密度高。" if has_num else "含强判断或反差口语词，容易引发共鸣。"
            borrow = "保留数字对比结构，换成你自己的真实案例。" if has_num else "借用这种下判断的干脆语气，换成你的核心观点。"
            quotes.append({
                "seg_index": i,
                "label": s.get("label", ""),
                "text": t,
                "analysis": analysis,
                "borrow": borrow,
            })
        if len(quotes) >= 6:
            break
    if not quotes:
        for i in range(min(3, n)):
            quotes.append({
                "seg_index": i,
                "label": segs[i].get("label", ""),
                "text": segs[i]["text"],
                "analysis": "开场核心表达句（本地规则提取）。",
                "borrow": "对照播放检查节奏与语气重音。",
            })

    # 4-part structure segmentation
    chunks = [
        ("01 开场立钩子", 0, max(1, int(n * 0.12))),
        ("02 抛痛点 / 反差展开", max(1, int(n * 0.12)), max(2, int(n * 0.45))),
        ("03 核心论据 / 案例实测", max(2, int(n * 0.45)), max(3, int(n * 0.82))),
        ("04 收尾定调 / 引导互动", max(3, int(n * 0.82)), n),
    ]
    structure = []
    for label, a, b in chunks:
        if a >= n:
            continue
        b = min(b, n)
        snippet = " ".join(s["text"] for s in segs[a:b])[:180]
        structure.append({
            "title": label,
            "seg_start": a,
            "seg_end": max(a, b - 1),
            "range_label": f"第 {a + 1}–{b} 段",
            "preview": snippet,
            "analysis": f"占全稿约 {max(1, round((b - a) / n * 100))}%（本地规则切分）。",
        })

    total_chars = len(re.sub(r"\s+", "", full_text))
    err_note = f"大模型调用失败已降级（{llm_err}）。" if llm_err else "当前未启用大模型。"
    breakdown = {
        "mode": "local_rule",
        "used_corrected": used_corrected,
        "ops_snapshot": ops_snapshot,
        "comments_used": comments_used,
        "llm_error": llm_err or "",
        "updated_at": db.now_iso(),
        "summary": f"本稿共 {n} 段 / 约 {total_chars} 字（{'基于人工校正稿' if used_corrected else '基于识别原文'}）。{err_note}已用本地规则提取 {len(hooks)} 个钩子、{len(pains)} 条痛点/反问、{len(quotes)} 句金句。",
        "structure": structure,
        "hooks": hooks,
        "pains": pains,
        "quotes": quotes,
        "takeaways": [
            "开场尽量在 1–2 句内抛结论或反常识，别做自我介绍铺垫。",
            "全稿保留具体数字（时间、金额、次数）增强可信度。",
            "只借结构与选题切口，文案用你自己的话自由口播。",
        ],
    }
    _save_breakdown(material_id, breakdown)
    return breakdown


def _save_breakdown(material_id: int, breakdown: Dict[str, Any]) -> None:
    conn = db.get_conn()
    conn.execute(
        "UPDATE materials SET breakdown_json=?, updated_at=? WHERE id=?",
        (json.dumps(breakdown, ensure_ascii=False), db.now_iso(), material_id),
    )
    conn.commit()
    conn.close()


def _kw_relevant(text: str, kw: str) -> bool:
    """Word-boundary check for short ASCII keywords like 'AI' to avoid substring false hits."""
    if not text or not kw:
        return False
    if re.fullmatch(r"[A-Za-z0-9._-]+", kw):
        return bool(re.search(rf"(?<![A-Za-z0-9]){re.escape(kw)}(?![A-Za-z0-9])", text, re.IGNORECASE))
    return kw.lower() in text.lower()


def generate_research_report(keyword: str) -> Dict[str, Any]:
    """Generate a grounded research report from relevant local materials, comments, trends, GitHub & LLM."""
    kw = keyword.strip()
    if not kw:
        raise ValueError("请输入研究关键词")
    conn = db.get_conn()
    like_pat = f"%{kw}%"
    raw_mats = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM materials WHERE is_deleted=0 AND (title LIKE ? OR transcript_text LIKE ? OR transcript_corrected_text LIKE ? OR tags LIKE ?) ORDER BY COALESCE(likes, 0) DESC LIMIT 60",
            (like_pat, like_pat, like_pat, like_pat),
        ).fetchall()
    ]
    # Strict relevance filter: title/tags hit OR >=2 keyword occurrences in body (prevents cross-topic bleed!)
    mats: List[Dict[str, Any]] = []
    for m in raw_mats:
        title_hit = _kw_relevant(m.get("title") or "", kw) or _kw_relevant(m.get("tags") or "", kw)
        body_txt = (m.get("transcript_corrected_text") or m.get("transcript_text") or "")
        body_hits = len(re.findall(rf"(?<![A-Za-z0-9]){re.escape(kw)}(?![A-Za-z0-9])", body_txt, re.IGNORECASE)) if re.fullmatch(r"[A-Za-z0-9._-]+", kw) else body_txt.lower().count(kw.lower())
        if title_hit or body_hits >= 2:
            mats.append(m)
        if len(mats) >= 24:
            break

    raw_trends = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM trend_items WHERE title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_zh LIKE ? ORDER BY heat_score DESC LIMIT 24",
            (like_pat, like_pat, like_pat, like_pat),
        ).fetchall()
    ]
    trends = [
        t for t in raw_trends
        if _kw_relevant(f"{t.get('title','')} {t.get('title_zh','')} {t.get('summary','')} {t.get('summary_zh','')}", kw)
    ][:12]

    mat_ids = [m["id"] for m in mats]
    cmts = []
    if mat_ids:
        ph = ",".join("?" for _ in mat_ids)
        cmts = [
            dict(r)
            for r in conn.execute(
                f"SELECT * FROM comments WHERE material_id IN ({ph}) ORDER BY likes DESC LIMIT 40",
                mat_ids,
            ).fetchall()
        ]
    conn.close()

    # Real public GitHub open-source evidence (no login required) + Bilibili viral video covers via ego-browser
    gh_repos = search_github_repos(kw, limit=6)
    bili_videos = search_bilibili_videos_via_ego(kw, limit=6)

    # Dynamic transparent scoring based on REAL sample counts
    has_ready = sum(1 for m in mats if m["status"] == "ready")
    max_likes = max([m["likes"] or 0 for m in mats] + [v["views"] for v in bili_videos], default=0)
    total_evidence = len(mats) + len(trends) + len(gh_repos) + len(bili_videos)
    if total_evidence == 0:
        practical = diff_score = cmt_score = evid_score = time_score = 20
        overall = 20
        verdict = "暂无样本，先补素材"
    else:
        practical = min(96, 30 + has_ready * 8 + min(24, len(trends) * 3 + len(gh_repos) * 3 + len(bili_videos) * 3))
        diff_score = min(95, 35 + (20 if 0 < len(mats) <= 8 else 10) + min(22, len(trends) * 3 + len(bili_videos) * 2))
        cmt_score = min(96, 20 + min(52, len(cmts) * 4) + (18 if max_likes >= 10000 else (12 if max_likes >= 1000 else 0)))
        evid_score = min(98, 22 + has_ready * 10 + min(28, len(trends) * 3 + len(gh_repos) * 4 + len(bili_videos) * 3))
        time_score = min(95, 30 + min(45, len(trends) * 6 + len(bili_videos) * 3 + len(gh_repos) * 2))
        overall = round((practical + diff_score + cmt_score + evid_score + time_score) / 5)
        verdict = "强烈建议拍" if overall >= 78 else ("值得实测" if overall >= 62 else "样本偏少，建议先补素材")

    top_titles = [m["title"] for m in mats[:3]]
    red_blue: Dict[str, Any] = {
        "avoid": [
            f"避免重复同行已讲烂的表面科普：{top_titles[0][:38]}…" if top_titles else "避免空泛讲概念，无个人真实案例或数字。",
            "避免只贴参数/搬运新闻，不给观众「对我有什么用」的结论。",
        ],
        "must": [
            f"直接结合命中的 {has_ready} 篇逐字稿、{len(trends)} 条热点与 {len(gh_repos)} 个开源项目，讲清真实坑点与算账。",
            "前 2 秒直抛反常识结论或具体数字，不用“大家好”开场。",
            "保留明确行动建议与评论区讨论口子。",
        ],
        "redlines": [
            "未核实的价格、收益、数据绝不写死或承诺，标注测试日期。",
            "不抄同行原句，按你的口播语感自由重说。",
        ],
        "claims": [],
    }

    questions = []
    seen_q = set()
    for c in cmts[:8]:
        qt = c["content"].strip()
        if qt and qt not in seen_q:
            seen_q.add(qt)
            questions.append({"text": qt, "likes": c["likes"], "selected": True, "source": c["author"]})
    if not questions:
        # Strict keyword-anchored question extraction from title-matched materials only
        for m in mats[:8]:
            if not _kw_relevant(m.get("title") or "", kw):
                continue
            raw_txt = m.get("transcript_corrected_text") or m.get("transcript_text") or ""
            for line in raw_txt.splitlines():
                lt = line.strip()
                if not lt or "|" in lt or "`" in lt or lt.startswith(("#", "---", "```", ">")):
                    continue
                if not _kw_relevant(lt, kw):
                    continue
                for q in re.findall(r"[^。！？\n]{8,60}[？?]", lt)[:2]:
                    qt = re.sub(r"^\d+[\.\、\s-]+", "", q).strip()
                    if qt and _kw_relevant(qt, kw) and qt not in seen_q and not any(qt in x or x in qt for x in seen_q):
                        seen_q.add(qt)
                        questions.append({"text": qt, "likes": m.get("likes") or 0, "selected": True, "source": m["creator_name"] or m["platform"]})
                    if len(questions) >= 8:
                        break
                if len(questions) >= 8:
                    break
            if len(questions) >= 8:
                break

    titles_hooks = {
        "titles": [
            f"关于「{kw}」，扒完 {len(mats)} 条素材和 {len(gh_repos)} 个开源项目后，我劝你先避这 2 个坑",
            f"别被带节奏了：普通人做「{kw}」，到底值不值得投入？",
            f"聊透「{kw}」：为什么大多数人看完了还是做不出结果？",
        ],
        "hooks": [
            {"type": "主语+反差", "text": f"都在聊「{kw}」，但看了一圈实证资料我发现，真正卡住人的根本不是你以为的那个点。"},
            {"type": "真金白银算账", "text": f"先别急着跟风「{kw}」，30 秒我给你把真实成本和回报算清楚。"},
            {"type": "痛点直击", "text": f"如果你也在「{kw}」里反复内耗，今天这条只讲实话，不讲鸡汤。"},
        ],
    }

    outline = [
        {"idx": "01", "range": "0:00 - 0:15", "title": "前 15 秒破冰钩子", "desc": "直抛结论与最大反差，锁住停留。", "tips": ["对镜近景直抛观点", "字幕高亮反差词"], "sources": ["S1"] if mats else []},
        {"idx": "02", "range": "0:15 - 1:00", "title": "拆解常见误区 / 现状", "desc": f"对照命中的 {len(mats)} 条相关素材，指出同质化废话。", "tips": ["带数字举 1 个真实案例"], "sources": []},
        {"idx": "03", "range": "1:00 - 2:15", "title": "核心干货与真实账本", "desc": f"结合 {len(gh_repos)} 个开源/行业证据，算清成本与避坑边界。", "tips": ["插入最多 3 个辅助画面片段"], "sources": [f"G1"] if gh_repos else []},
        {"idx": "04", "range": "2:15 - 收尾", "title": "直答疑问 + 评论口子", "desc": "犀利定调，抛出二选一问题引导留言。", "tips": ["不加多余片尾求关注废话"], "sources": []},
    ]

    ledger = [
        {"plan": f"{kw} · 0 元起步", "audience": "先验证需求的新手", "cost": "0 元，只花个人时间实测", "shortfall": "需自己筛信息", "advice": "先跑通最小闭环"},
        {"plan": f"{kw} · 主力方案", "audience": "高频产出创作者", "cost": "按需付费（先算回本）", "shortfall": "容易盲买顶配", "advice": "省时超费用再升级"},
    ]
    if gh_repos:
        ledger.append({
            "plan": f"开源参考 · {gh_repos[0]['name']}",
            "audience": "想低成本自建的人",
            "cost": f"开源免费（GitHub {gh_repos[0]['stars']}★）",
            "shortfall": "需要部署配置",
            "advice": gh_repos[0]["description"][:40] or "先看 README 评估门槛",
        })

    sources: List[Dict[str, Any]] = [
        {
            "code": f"S{i+1}",
            "kind": "material",
            "material_id": m["id"],
            "platform": m["platform"],
            "creator": m["creator_name"],
            "title": m["title"],
            "likes": m["likes"] or 0,
            "views": m["views"] or 0,
            "status": m["status"],
            "duration_sec": m["duration_sec"],
            "url": m["source_url"],
        }
        for i, m in enumerate(mats)
    ]
    for i, b in enumerate(bili_videos):
        sources.append({
            "code": f"B{i+1}",
            "kind": "bilibili",
            "platform": "B站",
            "creator": b["author"],
            "title": b["title"],
            "views": b["views"],
            "views_text": b["views_text"],
            "cover": b["cover"],
            "duration": b["duration"],
            "status": "online",
            "url": b["url"],
        })
    for i, g in enumerate(gh_repos):
        sources.append({
            "code": f"G{i+1}",
            "kind": "github",
            "platform": "GitHub",
            "creator": g["name"].split("/")[0] if "/" in g["name"] else "GitHub",
            "title": f"{g['name']} — {g['description']}",
            "stars": g["stars"],
            "language": g["language"],
            "updated_at": g["updated_at"],
            "status": "online",
            "url": g["url"],
        })
    for i, t in enumerate(trends[:6]):
        sources.append({
            "code": f"T{i+1}",
            "kind": "trend",
            "platform": t["source_name"],
            "creator": t["source_name"],
            "title": t.get("title_zh") or t["title"],
            "heat": t["heat_score"],
            "status": "online",
            "url": t["url"],
        })

    cmt_note = f"{len(cmts)} 条评论" if cmts else f"0 条评论（已从相关稿件提取 {len(questions)} 个候选反问）"
    summary = f"精准命中 {len(mats)} 条本地素材（{has_ready} 条有逐字稿）、{len(bili_videos)} 条 B站爆款、{len(trends)} 条相关热点、{len(gh_repos)} 个 GitHub 开源项目、{cmt_note}。"
    mode = "local_rule"

    # Grounded LLM synthesis (uses ONLY real matched evidence above!)
    evidence_block = (
        f"研究关键词：{kw}\n"
        f"相关本地素材（{len(mats)} 条）：\n" + ("\n".join(f"- [S{i+1}] {m['title']} ({m['likes'] or 0}赞)" for i, m in enumerate(mats[:10])) or "无") + "\n"
        f"B站公开爆款视频（{len(bili_videos)} 条）：\n" + ("\n".join(f"- [B{i+1}] {b['title']}（{b['author']} · {b['views_text']}播 · {b['duration']}）" for i, b in enumerate(bili_videos)) or "无") + "\n"
        f"相关行业热点（{len(trends)} 条）：\n" + ("\n".join(f"- [T{i+1}] {(t.get('title_zh') or t['title'])} ({t['source_name']})" for i, t in enumerate(trends[:8])) or "无") + "\n"
        f"GitHub 开源项目（{len(gh_repos)} 个）：\n" + ("\n".join(f"- [G{i+1}] {g['name']} ({g['stars']} Stars): {g['description']}" for i, g in enumerate(gh_repos)) or "无") + "\n"
        f"真实评论样本（{len(cmts)} 条）：\n" + ("\n".join(f"- {c['content'][:80]} ({c['likes']}赞)" for c in cmts[:10]) or "无")
    )

    llm_raw, llm_err = _call_llm_with_error(
        "你是顶级中文短视频爆款研究员。严格只依据我提供的真实证据（严禁编造不存在的数据或数字！严禁把无关话题混进来！），返回 JSON（不要 markdown 代码块）：\n"
        "- summary: 2句大白话总评（是否值得拍、核心差异切口在哪）；\n"
        "- avoid: 2~3条红海别讲字符串数组（紧扣当前关键词，引用具体编号如[S1]）；\n"
        "- must: 2~3条蓝海必讲字符串数组；\n"
        "- redlines: 2条风险/事实核查红线字符串数组；\n"
        "- ledger: 3行对象数组，围绕当前关键词做真实对比账，每项含 plan, audience, cost, shortfall, advice；\n"
        "- claims: 3条正反论点核查对象数组，每项含 fact(关键事实), support(支持论点), counter(反面争议), ref(依据编号如[T1]/[G1]/[S1])；\n"
        "- titles: 3个高点击短标题字符串数组；\n"
        "- hooks: 3个开场钩子对象数组，每项含 type 与 text；\n"
        "- outline: 4段脚本架构对象数组，每项含 idx('01'..'04'), range('0:00 - 0:15'等), title, desc, tips(数组), sources(编号数组)。",
        evidence_block,
        timeout_sec=75,
        json_mode=True,
    )
    if llm_raw:
        try:
            parsed = _parse_llm_json(llm_raw)
            if isinstance(parsed, dict):
                if parsed.get("summary"):
                    summary = str(parsed["summary"]).strip()
                if isinstance(parsed.get("avoid"), list) and parsed["avoid"]:
                    red_blue["avoid"] = [str(x) for x in parsed["avoid"][:3]]
                if isinstance(parsed.get("must"), list) and parsed["must"]:
                    red_blue["must"] = [str(x) for x in parsed["must"][:4]]
                if isinstance(parsed.get("redlines"), list) and parsed["redlines"]:
                    red_blue["redlines"] = [str(x) for x in parsed["redlines"][:3]]
                if isinstance(parsed.get("claims"), list) and parsed["claims"]:
                    red_blue["claims"] = parsed["claims"][:6]
                if isinstance(parsed.get("ledger"), list) and parsed["ledger"]:
                    ledger = parsed["ledger"][:5]
                if isinstance(parsed.get("titles"), list) and parsed["titles"]:
                    titles_hooks["titles"] = [str(x) for x in parsed["titles"][:3]]
                if isinstance(parsed.get("hooks"), list) and parsed["hooks"]:
                    titles_hooks["hooks"] = parsed["hooks"][:3]
                if isinstance(parsed.get("outline"), list) and parsed["outline"]:
                    outline = parsed["outline"][:5]
                mode = "llm"
        except Exception as e:
            summary += f"（大模型 JSON 解析失败，已回退本地规则：{e}）"
    elif llm_err:
        summary += f"（大模型调用失败：{llm_err}）"

    ts = db.now_iso()
    conn = db.get_conn()
    cur = conn.execute(
        """
        INSERT INTO research_reports(
            keyword, score, verdict, mode, summary,
            dims_json, red_blue_json, questions_json, ledger_json,
            titles_hooks_json, outline_json, sources_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            kw,
            overall,
            verdict,
            mode,
            summary,
            json.dumps({"实用价值": practical, "切口差异": diff_score, "评论共鸣": cmt_score, "证据扎实": evid_score, "时效窗口": time_score}, ensure_ascii=False),
            json.dumps(red_blue, ensure_ascii=False),
            json.dumps(questions, ensure_ascii=False),
            json.dumps(ledger, ensure_ascii=False),
            json.dumps(titles_hooks, ensure_ascii=False),
            json.dumps(outline, ensure_ascii=False),
            json.dumps(sources, ensure_ascii=False),
            ts,
        ),
    )
    rid = int(cur.lastrowid)
    conn.commit()
    conn.close()
    return get_research_report(rid)


def get_research_report(rid: int) -> Dict[str, Any]:
    conn = db.get_conn()
    r = conn.execute("SELECT * FROM research_reports WHERE id=?", (rid,)).fetchone()
    conn.close()
    if not r:
        raise ValueError("研究报告不存在")
    d = dict(r)
    for k in ("dims_json", "red_blue_json", "questions_json", "ledger_json", "titles_hooks_json", "outline_json", "sources_json"):
        d[k[:-5]] = json.loads(d.pop(k) or ("[]" if k in ("questions_json", "ledger_json", "outline_json", "sources_json") else "{}"))
    return d


AGENT_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "search_materials",
            "description": "按关键词检索本地素材库（返回 material_id、material:<id> 引用编号、标题、平台、作者、点赞数、状态）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "检索关键词（留空则返回最新素材）"},
                    "limit": {"type": "integer", "description": "最多返回条数，1-15，默认 8"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_material_transcript",
            "description": "读取指定素材的逐字稿全文摘录（优先读人工校正稿）及已保存的爆款拆解总结。",
            "parameters": {
                "type": "object",
                "properties": {
                    "material_id": {"type": "integer", "description": "素材 ID"},
                    "max_chars": {"type": "integer", "description": "最多返回字数，默认 2600"},
                },
                "required": ["material_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_material_comments",
            "description": "获取指定素材已收录的热门评论（按点赞数倒序）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "material_id": {"type": "integer", "description": "素材 ID"},
                    "limit": {"type": "integer", "description": "最多返回条数，默认 20"},
                },
                "required": ["material_id"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_trends",
            "description": "查询已抓取的行业热点新闻（优先返回中文译文）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "可选关键词"},
                    "industry": {"type": "string", "description": "可选赛道，如 'AI 与大模型' 或 '全网热榜'"},
                    "limit": {"type": "integer", "description": "最多返回条数，默认 10"},
                },
                "required": [],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "write_topic_draft",
            "description": "把生成的稿件直接写回指定选题的二创编辑台（自动快照旧稿并升版本号 v+1，保留所有关联素材）。",
            "parameters": {
                "type": "object",
                "properties": {
                    "topic_id": {"type": "integer", "description": "目标选题 ID"},
                    "text": {"type": "string", "description": "要写入的纯文本或分段稿件正文"},
                    "mode": {"type": "string", "enum": ["replace", "append"], "description": "replace 覆盖写入（默认）或 append 追加到末尾"},
                    "note": {"type": "string", "description": "版本备注"},
                },
                "required": ["topic_id", "text"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "lint_koubo_script",
            "description": "调用本机 koubo-lint --strict 自动硬质检工具检查口播稿是否去 AI 味、合规、结构达标。",
            "parameters": {
                "type": "object",
                "properties": {
                    "text": {"type": "string", "description": "待质检的口播正文"},
                },
                "required": ["text"],
            },
        },
    },
]


def _execute_agent_tool(name: str, args: Dict[str, Any], side_effects: Dict[str, Any]) -> Tuple[Dict[str, Any], str]:
    try:
        if name == "search_materials":
            q = str(args.get("query") or "").strip()
            lim = max(1, min(15, int(args.get("limit") or 8)))
            conn = db.get_conn()
            if q:
                pat = f"%{q}%"
                rows = conn.execute(
                    "SELECT id, title, platform, creator_name, likes, status, CASE WHEN transcript_corrected_json!='' AND transcript_corrected_json!='[]' THEN 1 ELSE 0 END AS has_corrected FROM materials WHERE is_deleted=0 AND (title LIKE ? OR creator_name LIKE ? OR transcript_text LIKE ? OR transcript_corrected_text LIKE ? OR tags LIKE ?) ORDER BY COALESCE(likes,0) DESC, id DESC LIMIT ?",
                    (pat, pat, pat, pat, pat, lim),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, title, platform, creator_name, likes, status, CASE WHEN transcript_corrected_json!='' AND transcript_corrected_json!='[]' THEN 1 ELSE 0 END AS has_corrected FROM materials WHERE is_deleted=0 ORDER BY COALESCE(likes,0) DESC, id DESC LIMIT ?",
                    (lim,),
                ).fetchall()
            conn.close()
            items = [{**dict(r), "ref": f"material:{r['id']}"} for r in rows]
            return {"ok": True, "count": len(items), "items": items}, f"检索素材「{q or '全部'}」命中 {len(items)} 条"

        if name == "read_material_transcript":
            mid = int(args["material_id"])
            max_c = max(400, min(6000, int(args.get("max_chars") or 2600)))
            conn = db.get_conn()
            r = conn.execute("SELECT id, title, creator_name, platform, likes, transcript_text, transcript_corrected_text, breakdown_json FROM materials WHERE id=?", (mid,)).fetchone()
            conn.close()
            if not r:
                return {"ok": False, "error": f"素材 {mid} 不存在"}, f"未找到素材 {mid}"
            used_corr = bool((r["transcript_corrected_text"] or "").strip())
            body = (r["transcript_corrected_text"] if used_corr else r["transcript_text"]) or ""
            bd = {}
            try:
                bd = json.loads(r["breakdown_json"] or "{}")
            except Exception:
                pass
            return {
                "ok": True,
                "ref": f"material:{mid}",
                "title": r["title"],
                "creator_name": r["creator_name"],
                "platform": r["platform"],
                "likes": r["likes"],
                "used_corrected": used_corr,
                "transcript": body[:max_c],
                "breakdown_summary": bd.get("summary", ""),
            }, f"读取 [material:{mid}] 逐字稿（{min(len(body), max_c)} 字）"

        if name == "get_material_comments":
            mid = int(args["material_id"])
            lim = max(1, min(50, int(args.get("limit") or 20)))
            conn = db.get_conn()
            rows = conn.execute("SELECT author, content, likes, replies FROM comments WHERE material_id=? ORDER BY likes DESC LIMIT ?", (mid, lim)).fetchall()
            conn.close()
            items = [dict(x) for x in rows]
            return {"ok": True, "count": len(items), "comments": items}, f"读取 [material:{mid}] 评论 {len(items)} 条"

        if name == "search_trends":
            q = str(args.get("query") or "").strip()
            ind = str(args.get("industry") or "").strip()
            lim = max(1, min(20, int(args.get("limit") or 10)))
            sql = "SELECT id, industry, source_name, title, title_zh, summary, summary_zh, heat_score, url, published_at FROM trend_items WHERE 1=1"
            params: List[Any] = []
            if ind:
                sql += " AND industry=?"
                params.append(ind)
            if q:
                pat = f"%{q}%"
                sql += " AND (title LIKE ? OR title_zh LIKE ? OR summary LIKE ? OR summary_zh LIKE ?)"
                params.extend([pat, pat, pat, pat])
            sql += " ORDER BY heat_score DESC, published_at DESC LIMIT ?"
            params.append(lim)
            conn = db.get_conn()
            rows = conn.execute(sql, params).fetchall()
            conn.close()
            items = [{
                "ref": f"trend:{r['id']}",
                "industry": r["industry"],
                "source": r["source_name"],
                "title": r["title_zh"] or r["title"],
                "summary": (r["summary_zh"] or r["summary"] or "")[:160],
                "heat": r["heat_score"],
                "url": r["url"],
            } for r in rows]
            return {"ok": True, "count": len(items), "items": items}, f"查询热点命中 {len(items)} 条"

        if name == "write_topic_draft":
            tid = int(args["topic_id"])
            text = str(args.get("text") or "").strip()
            mode = str(args.get("mode") or "replace")
            note = str(args.get("note") or "AI Agent 自动写回")
            if not text:
                return {"ok": False, "error": "正文不能为空"}, "写回失败：正文为空"
            conn = db.get_conn()
            cur_row = conn.execute("SELECT version, content_html, content_text FROM topics WHERE id=?", (tid,)).fetchone()
            if not cur_row:
                conn.close()
                return {"ok": False, "error": f"选题 {tid} 不存在"}, f"未找到选题 {tid}"
            old_ver = int(cur_row["version"] or 1)
            old_html = cur_row["content_html"] or ""
            old_text = cur_row["content_text"] or ""
            ts = db.now_iso()
            if old_text.strip() or old_html.strip():
                conn.execute(
                    "INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                    (tid, old_ver, old_html, old_text, len(re.sub(r"\s+", "", old_text)), "Agent 写回前自动快照", ts),
                )
            ai_html = "".join(
                f"<p>{db._esc_html(ln)}</p>" if ln.strip() else "<p><br></p>"
                for ln in text.splitlines()
            )
            if mode == "append":
                new_html = (old_html + "<hr/>" + ai_html) if old_html.strip() else ai_html
                new_text = (old_text + "\n\n" + text) if old_text.strip() else text
            else:
                new_html = ai_html
                new_text = text
            new_ver = old_ver + 1
            wc = len(re.sub(r"\s+", "", new_text))
            summary = re.sub(r"\s+", " ", new_text)[:100]
            conn.execute(
                "UPDATE topics SET content_html=?, content_text=?, summary=?, word_count=?, version=?, updated_at=? WHERE id=?",
                (new_html, new_text, summary, wc, new_ver, ts, tid),
            )
            conn.execute(
                "INSERT INTO topic_versions(topic_id, version, content_html, content_text, word_count, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (tid, new_ver, new_html, new_text, wc, note, ts),
            )
            conn.commit()
            conn.close()
            side_effects["updated_topic_id"] = tid
            side_effects["updated_version"] = new_ver
            return {"ok": True, "topic_id": tid, "version": new_ver, "word_count": wc}, f"已写回选题 #{tid}（升级至 v{new_ver}，{wc} 字）"

        if name == "lint_koubo_script":
            res = run_koubo_lint(str(args.get("text") or ""), strict=True)
            return res, f"koubo-lint 质检：{'通过' if res.get('ok') else '发现问题'}"

        return {"ok": False, "error": f"未知工具：{name}"}, f"未知工具 {name}"
    except Exception as e:
        return {"ok": False, "error": str(e)}, f"工具异常：{e}"


def search_chat_refs(query: str = "", limit: int = 12) -> List[Dict[str, Any]]:
    """Search materials, creators, and topics for @ inline mentions."""
    q = (query or "").strip()
    pat = f"%{q}%"
    out: List[Dict[str, Any]] = []
    conn = db.get_conn()
    if q:
        mats = conn.execute("SELECT id, title, platform, creator_name FROM materials WHERE is_deleted=0 AND (title LIKE ? OR creator_name LIKE ?) ORDER BY COALESCE(likes,0) DESC LIMIT 6", (pat, pat)).fetchall()
        crs = conn.execute("SELECT id, name, platform FROM creators WHERE is_system_bucket=0 AND name LIKE ? LIMIT 4", (pat,)).fetchall()
        tps = conn.execute("SELECT id, title, version FROM topics WHERE title LIKE ? ORDER BY updated_at DESC LIMIT 4", (pat,)).fetchall()
    else:
        mats = conn.execute("SELECT id, title, platform, creator_name FROM materials WHERE is_deleted=0 ORDER BY updated_at DESC LIMIT 5").fetchall()
        crs = conn.execute("SELECT id, name, platform FROM creators WHERE is_system_bucket=0 ORDER BY id ASC LIMIT 4").fetchall()
        tps = conn.execute("SELECT id, title, version FROM topics ORDER BY updated_at DESC LIMIT 3").fetchall()
    conn.close()
    for m in mats:
        out.append({"type": "material", "id": m["id"], "ref": f"material:{m['id']}", "label": f"素材 · {m['title'][:26]}", "sub": f"{m['platform']} · {m['creator_name'] or ''}"})
    for c in crs:
        out.append({"type": "creator", "id": c["id"], "ref": f"creator:{c['id']}", "label": f"博主 · {c['name']}", "sub": c["platform"]})
    for t in tps:
        out.append({"type": "topic", "id": t["id"], "ref": f"topic:{t['id']}", "label": f"选题 · {t['title'][:24]}", "sub": f"v{t['version'] or 1}"})
    return out[:limit]


def _call_llm_messages(messages: List[Dict[str, Any]], tools_def: Optional[List[Dict[str, Any]]] = None, timeout_sec: int = 60) -> Tuple[Optional[Dict[str, Any]], str]:
    s = db.get_settings()
    if s.get("ai_provider", "none") == "none":
        return None, ""
    base_url = s.get("ai_base_url", "").strip().rstrip("/")
    api_key = s.get("ai_api_key", "").strip()
    model = s.get("ai_model", "").strip()
    if not base_url or not model:
        return None, "接口地址或模型名称为空，请在「设置」里补全。"
    if not base_url.endswith("/chat/completions"):
        base_url = base_url + "/chat/completions"

    body: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": 0.5,
    }
    if tools_def:
        body["tools"] = tools_def
        body["tool_choice"] = "auto"

    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    payload = json.dumps(body).encode("utf-8")
    last_err = ""
    for attempt in range(3):
        req = urllib.request.Request(base_url, data=payload, headers=headers, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=timeout_sec) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))
            return data["choices"][0]["message"], ""
        except urllib.error.HTTPError as e:
            err_body = ""
            try:
                err_body = e.read().decode("utf-8", errors="replace")[:260]
            except Exception:
                pass
            last_err = f"HTTP {e.code}：{err_body}"
        except Exception as e:
            last_err = f"连接失败：{e}"
        if attempt < 2 and _is_transient_llm_err(last_err):
            time.sleep(0.8 * (attempt + 1))
            continue
        break
    return None, _friendly_llm_err(last_err)


def _build_ref_context(bind_type: str, bind_id: Optional[int], refs: List[Dict[str, Any]]) -> Tuple[str, str]:
    all_refs: List[Tuple[str, int]] = []
    if bind_type and bind_id:
        all_refs.append((str(bind_type), int(bind_id)))
    for rf in (refs or []):
        rt, rid = str(rf.get("type") or ""), rf.get("id")
        if rt in ("material", "creator", "topic") and str(rid).isdigit():
            pair = (rt, int(rid))
            if pair not in all_refs:
                all_refs.append(pair)

    if not all_refs:
        return "", ""
    conn = db.get_conn()
    blocks: List[str] = []
    labels: List[str] = []
    for rt, rid in all_refs[:6]:
        if rt == "material":
            m = conn.execute("SELECT id, title, creator_name, platform, transcript_text, transcript_corrected_text FROM materials WHERE id=?", (rid,)).fetchone()
            if m:
                txt = (m["transcript_corrected_text"] or m["transcript_text"] or "")[:2400]
                labels.append(f"material:{rid}")
                blocks.append(f"[material:{rid}] 《{m['title']}》（{m['platform']} · {m['creator_name']}）\n逐字稿：{txt}")
        elif rt == "creator":
            cr = conn.execute("SELECT id, name, platform FROM creators WHERE id=?", (rid,)).fetchone()
            if cr:
                ms = conn.execute(
                    "SELECT id, title, likes, transcript_text, transcript_corrected_text FROM materials WHERE creator_id=? AND status='ready' ORDER BY COALESCE(likes,0) DESC LIMIT 4",
                    (rid,),
                ).fetchall()
                labels.append(f"creator:{rid} {cr['name']}")
                parts = [f"  - [material:{x['id']}] 《{x['title']}》（{x['likes'] or 0}赞）：{((x['transcript_corrected_text'] or x['transcript_text'] or '')[:750])}" for x in ms]
                blocks.append(f"[creator:{rid}] 对标博主：{cr['name']}（{cr['platform']}，收录 {len(ms)} 篇高赞逐字稿）：\n" + "\n".join(parts))
        elif rt == "topic":
            tp = conn.execute("SELECT id, title, version, idea, outline, content_text FROM topics WHERE id=?", (rid,)).fetchone()
            if tp:
                labels.append(f"topic:{rid} v{tp['version'] or 1}")
                blocks.append(f"[topic:{rid}] 选题：《{tp['title']}》（当前 v{tp['version'] or 1}）\n想法：{tp['idea'] or '无'}\n大纲：{tp['outline'] or '无'}\n正文：{(tp['content_text'] or '')[:2000]}")
    conn.close()
    return "\n\n".join(blocks), " · ".join(labels)


def _persist_chat_message(session_id: str, role: str, meta: str, text: str, steps: Optional[List[Dict[str, Any]]] = None, refs: Optional[List[Dict[str, Any]]] = None, model: str = "", elapsed_ms: int = 0) -> int:
    conn = db.get_conn()
    cur = conn.execute(
        "INSERT INTO chat_messages(session_id, role, meta, text, steps_json, refs_json, model, elapsed_ms, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (
            session_id or "default",
            role,
            meta,
            text,
            json.dumps(steps or [], ensure_ascii=False),
            json.dumps(refs or [], ensure_ascii=False),
            model,
            int(elapsed_ms or 0),
            db.now_iso(),
        ),
    )
    mid = int(cur.lastrowid)
    conn.commit()
    conn.close()
    return mid


def chat_with_assistant(
    prompt: str,
    bind_type: str = "",
    bind_id: Optional[int] = None,
    skill_name: str = "",
    refs: Optional[List[Dict[str, Any]]] = None,
    session_id: str = "default",
) -> Dict[str, Any]:
    """Multi-step tool-calling Agent with SQLite persistence, @ citations, / skills, and write-back."""
    t0 = time.time()
    safe_refs = refs or []
    context_text, context_label = _build_ref_context(bind_type, bind_id, safe_refs)

    active_skill_label = ""
    system_prompt = (
        "你是用户的个人自媒体创作 Agent。全程用简体中文大白话短句回复，严禁编造不存在的数据。\n"
        "你拥有 6 个真实本地工具：search_materials、read_material_transcript、get_material_comments、search_trends、write_topic_draft、lint_koubo_script。\n"
        "工作准则：\n"
        "1. 需要参考素材、爆款口吻、热评或今日热点时，主动先调用工具查真实证据，不要凭空猜。\n"
        "2. 当引用了某篇素材/热点时，文末或句中注明真实编号（如 `[material:72]`、`[trend:15]`）。\n"
        "3. 如果绑定或引用了对标博主，先提炼 4 条口吻底稿（开场节奏、口癖连接词、反差视角、收尾习惯），再给成稿或建议。\n"
        "4. 用户明确要求“写入/放到编辑台/改好存进去”且上下文中有选题 ID 时，直接调用 `write_topic_draft` 工具写入（会自动快照旧版并升版本 v+1）。\n"
        "5. 写完口播稿可顺手调用 `lint_koubo_script` 检查去 AI 味问题。"
    )
    if skill_name:
        sk = get_skill_by_name(skill_name)
        if sk and sk.get("content"):
            active_skill_label = f"技能 · {sk['name']}"
            system_prompt = (
                f"你现在必须严格启用并执行以下 Skill 说明书：\n\n===== SKILL: {sk['name']} =====\n{sk['content'][:7000]}\n===== END SKILL =====\n\n"
                + system_prompt
            )

    # Save user message right away
    _persist_chat_message(session_id, "user", "", prompt, refs=safe_refs)

    s = db.get_settings()
    model_name = s.get("ai_model", "custom-llm") if s.get("ai_provider", "none") != "none" else "本地规则引擎 (0 元)"
    combined_label = " · ".join([x for x in (active_skill_label, context_label) if x])

    # Load last 6 persisted messages for real multi-turn memory (excluding the just-inserted user message)
    conn = db.get_conn()
    hist_rows = conn.execute(
        "SELECT role, text FROM chat_messages WHERE session_id=? ORDER BY id DESC LIMIT 7",
        (session_id or "default",),
    ).fetchall()
    conn.close()
    history_msgs = [{"role": r["role"], "content": r["text"][:1800]} for r in reversed(hist_rows[1:]) if r["role"] in ("user", "assistant")]

    user_msg = f"【已附带上下文】\n{context_text}\n\n【用户指令】\n{prompt}" if context_text else prompt
    messages: List[Dict[str, Any]] = [{"role": "system", "content": system_prompt}] + history_msgs + [{"role": "user", "content": user_msg}]

    steps: List[Dict[str, Any]] = []
    side_effects: Dict[str, Any] = {}
    final_reply: Optional[str] = None
    last_err = ""

    if s.get("ai_provider", "none") != "none":
        for _step_round in range(6):
            msg, err = _call_llm_messages(messages, tools_def=AGENT_TOOLS, timeout_sec=70)
            if err:
                last_err = err
                # Graceful fallback to single-shot if provider doesn't support tool_calls
                if _step_round == 0 and ("400" in err or "tool" in err.lower()):
                    fallback_reply, fb_err = _call_llm_with_error(system_prompt, user_msg, timeout_sec=60)
                    if fallback_reply:
                        final_reply = fallback_reply
                        last_err = ""
                        steps.append({"tool": "single_shot_fallback", "summary": "当前模型不支持工具调用，已降级单轮回复"})
                    else:
                        last_err = fb_err or err
                break
            if not msg:
                break
            tool_calls = msg.get("tool_calls") or []
            if not tool_calls:
                final_reply = (msg.get("content") or "").strip()
                break
            # Record assistant tool call turn and execute each tool safely
            messages.append({
                "role": "assistant",
                "content": msg.get("content") or "",
                "tool_calls": tool_calls,
            })
            for tc in tool_calls[:6]:
                fn = tc.get("function") or {}
                fname = fn.get("name") or ""
                try:
                    fargs = json.loads(fn.get("arguments") or "{}") if isinstance(fn.get("arguments"), str) else (fn.get("arguments") or {})
                except Exception:
                    fargs = {}
                t_res, t_sum = _execute_agent_tool(fname, fargs, side_effects)
                steps.append({"tool": fname, "summary": t_sum})
                messages.append({
                    "role": "tool",
                    "tool_call_id": tc.get("id") or f"call_{len(steps)}",
                    "name": fname,
                    "content": json.dumps(t_res, ensure_ascii=False)[:9000],
                })

        if final_reply is None and not last_err and steps:
            # Hit round cap; ask for concise final wrap-up without tools
            msg, err = _call_llm_messages(messages + [{"role": "user", "content": "请基于以上已调用工具拿到的真实结果，直接给出最终回答。"}], tools_def=None, timeout_sec=45)
            if msg and msg.get("content"):
                final_reply = msg["content"].strip()
            elif err:
                last_err = err

    elapsed_ms = int((time.time() - t0) * 1000)

    if final_reply:
        meta = f"{model_name}{(' · ' + combined_label) if combined_label else ''}"
        _persist_chat_message(session_id, "assistant", meta, final_reply, steps=steps, refs=safe_refs, model=model_name, elapsed_ms=elapsed_ms)
        return {
            "mode": "llm",
            "bind_label": combined_label,
            "reply": final_reply,
            "model": model_name,
            "steps": steps,
            "elapsed_ms": elapsed_ms,
            "updated_topic_id": side_effects.get("updated_topic_id"),
            "updated_version": side_effects.get("updated_version"),
        }

    if last_err:
        if "location is not supported" in last_err.lower() or "FAILED_PRECONDITION" in last_err:
            hint = (
                "这是接口方的地区限制，不是 Key 填错：当前地址直连 Google Gemini 被拒。\n"
                "· 若用的是国内中转 Key（如 AQ. 开头），请把「接口地址」改成发 Key 给你的中转站 OpenAI 兼容地址；\n"
                "· 或改用国内可直连的兼容接口（DeepSeek：https://api.deepseek.com/v1 + deepseek-chat；"
                "通义：https://dashscope.aliyuncs.com/compatible-mode/v1 + qwen-plus）；\n"
                "· 也可把「模式」切到「关闭」使用 0 元本地规则引擎。"
            )
        else:
            hint = "请点左下角「设置」检查接口地址、模型名和 API Key，并点「测试连接」验证。"
        err_reply = f"【大模型调用失败】\n{last_err}\n\n{hint}"
        meta = f"{model_name} · 出错"
        _persist_chat_message(session_id, "assistant", meta, err_reply, steps=steps, refs=safe_refs, model=model_name, elapsed_ms=elapsed_ms)
        return {"mode": "error", "bind_label": combined_label, "reply": err_reply, "model": model_name, "steps": steps, "elapsed_ms": elapsed_ms}

    # Transparent local fallback when provider == 'none'
    style_hints = []
    if context_text:
        for kw in ("说白了", "其实", "你想想", "为什么", "千万", "直接", "兄弟", "本质", "对吧", "问题在于", "第一步"):
            if kw in context_text:
                style_hints.append(kw)
    hint_line = "、".join(style_hints[:8]) if style_hints else "暂未在已绑定文本中检测到高频连接词"

    reply_text = "\n".join([
        "【当前为本地 0 元规则引擎 · 未启用在线 Agent 工具调用】",
        "",
        f"• 已绑定上下文：{combined_label or '无'}（读取到 {len(context_text)} 字）",
        f"• 检测到高频口语词：{hint_line}",
        "",
        "• 给你 4 个开拍前直接能用的切入动作：",
        "  1. 开头第 1 句：直接反问或丢出跟大众认知相反的结论。",
        "  2. 中间带数字：放 1 个你自己的真实数字/经历（时间、钱数、实战次数）。",
        "  3. 拆 1 个误区：把同行都在吹但没用的一句废话拎出来怼掉。",
        "  4. 结尾留口子：抛一个二选一问题让评论区吵起来。",
        "",
        "提示：在右上角模型下拉切换为你已配置的模型，即可自动开启 6 工具多步 Agent、风格蒸馏与直接写回编辑台。",
    ])
    meta = f"本地规则引擎 (0 元){(' · ' + combined_label) if combined_label else ''}"
    _persist_chat_message(session_id, "assistant", meta, reply_text, steps=[], refs=safe_refs, model="本地规则引擎 (0 元)", elapsed_ms=elapsed_ms)
    return {"mode": "local_rule", "bind_label": combined_label, "reply": reply_text, "model": "本地规则引擎 (0 元)", "steps": [], "elapsed_ms": elapsed_ms}


USER_SKILLS_DIR = db.DATA_DIR / "skills"
LOCAL_SKILLS_DIRS = [
    ("本地技能", pathlib.Path.home() / ".gemini" / "config" / "skills"),
    ("插件技能", pathlib.Path.home() / ".gemini" / "config" / "plugins"),
]


def _parse_skill_file(p: pathlib.Path, source: str, removable: bool) -> Optional[Dict[str, Any]]:
    try:
        raw = p.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return None
    name = p.parent.name
    desc = ""
    body = raw
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n?(.*)$", raw, re.DOTALL)
    if m:
        fm, body = m.group(1), m.group(2)
        nm = re.search(r"^name:\s*(.+)$", fm, re.MULTILINE)
        dm = re.search(r"^description:\s*(.+)$", fm, re.MULTILINE)
        if nm:
            name = nm.group(1).strip().strip('"\'')
        if dm:
            desc = dm.group(1).strip().strip('"\'')
    if not desc:
        for ln in body.splitlines():
            tr = ln.strip().lstrip("#").strip()
            if tr:
                desc = tr[:100]
                break
    return {
        "id": f"{source}:{p.parent.name}",
        "slug": p.parent.name,
        "name": name,
        "description": desc,
        "source": source,
        "removable": removable,
        "path": str(p),
        "size": len(raw),
        "content": raw,
    }


WORKBENCH_SKILL_ALLOWLIST = [
    "huashu-douyin-kit",        # 抖音百宝箱：拆爆款、看热评、对标账号、找热点
    "mp4-transcribe",           # 本机 0 元离线视频转逐字稿
    "maitian-publish",          # 多平台分发与发布素材整理
    "research-social-insights", # 中文社媒风向扫描与评论痛点深挖
    "douyin-account-data",      # 拉自己抖音后台数据用于复盘
    "agent-reach",              # 跨平台只读检索
    "last30days",               # 近 30 天热点调研
    "huashu-nuwa",              # 蒸馏对标博主思维框架
]


def list_skills() -> List[Dict[str, Any]]:
    """只同步并展示「谋世工作台」真正用得上的技能 + 用户在工作台导入的技能。"""
    USER_SKILLS_DIR.mkdir(parents=True, exist_ok=True)
    items: List[Dict[str, Any]] = []
    seen = set()

    # 1. 用户在工作台导入的技能（随工作台保存，可直接删除）
    for sk_md in sorted(USER_SKILLS_DIR.glob("*/SKILL.md")):
        parsed = _parse_skill_file(sk_md, "用户导入", True)
        if parsed and parsed["name"] not in seen:
            seen.add(parsed["name"])
            items.append(parsed)

    # 2. 按工作台白名单同步本机全局技能（只展示工作台用得上的，不混无关工具）
    cfg_dir = pathlib.Path.home() / ".gemini" / "config" / "skills"
    if cfg_dir.exists():
        for slug in WORKBENCH_SKILL_ALLOWLIST:
            sk_md = cfg_dir / slug / "SKILL.md"
            if not sk_md.exists():
                continue
            parsed = _parse_skill_file(sk_md, "工作台同步", False)
            if parsed and parsed["name"] not in seen:
                seen.add(parsed["name"])
                items.append(parsed)

    return items


def get_skill_by_name(name: str) -> Optional[Dict[str, Any]]:
    target = (name or "").strip().lower()
    if not target:
        return None
    for sk in list_skills():
        if sk["name"].lower() == target or sk["slug"].lower() == target:
            return sk
    return None


def import_skill(name: str, description: str, content: str) -> Dict[str, Any]:
    raw_content = (content or "").strip()
    if not raw_content:
        raise ValueError("技能内容（SKILL.md）不能为空")
    nm = (name or "").strip()
    desc = (description or "").strip()
    if not nm:
        m = re.search(r"^name:\s*(.+)$", raw_content, re.MULTILINE)
        nm = m.group(1).strip().strip('"\'') if m else "custom-skill"
    slug = re.sub(r"[^a-zA-Z0-9\u4e00-\u9fff_-]+", "-", nm).strip("-").lower()[:48] or f"skill-{int(time.time())}"
    if not raw_content.startswith("---"):
        header = f"---\nname: {nm}\ndescription: {desc or nm}\n---\n\n"
        raw_content = header + raw_content
    USER_SKILLS_DIR.mkdir(parents=True, exist_ok=True)
    target_dir = USER_SKILLS_DIR / slug
    target_dir.mkdir(parents=True, exist_ok=True)
    sk_path = target_dir / "SKILL.md"
    sk_path.write_text(raw_content, encoding="utf-8")
    parsed = _parse_skill_file(sk_path, "用户导入", True)
    assert parsed is not None
    return parsed


def delete_user_skill(slug: str) -> bool:
    safe_slug = (slug or "").strip()
    if not safe_slug or "/" in safe_slug or "\\" in safe_slug or ".." in safe_slug:
        raise ValueError("非法技能标识")
    target = (USER_SKILLS_DIR / safe_slug).resolve()
    base = USER_SKILLS_DIR.resolve()
    if not str(target).startswith(str(base) + os.sep) or not target.exists():
        raise ValueError("只能删除你在工作台导入的技能")
    import shutil
    shutil.rmtree(target)
    return True


_VAULT_SKIP_DIRS = {".obsidian", ".git", ".trash", "node_modules", "__pycache__", ".venv", ".next", "dist"}
_VAULT_EXTS = {".md", ".markdown", ".txt"}
_VAULT_MAX_PER_SOURCE = 500


def _get_vault_sources() -> List[Dict[str, Any]]:
    raw = db.get_settings().get("vault_sources", "[]")
    try:
        arr = json.loads(raw) if raw else []
        if isinstance(arr, list):
            return [x for x in arr if isinstance(x, dict) and x.get("path")]
    except Exception:
        pass
    return []


def _save_vault_sources(sources: List[Dict[str, Any]]) -> None:
    db.update_settings({"vault_sources": json.dumps(sources, ensure_ascii=False)})


def _scan_vault_dir(root: pathlib.Path, max_files: int = _VAULT_MAX_PER_SOURCE) -> List[pathlib.Path]:
    found: List[pathlib.Path] = []
    if not root.exists() or not root.is_dir():
        return found
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in _VAULT_SKIP_DIRS and not d.startswith("."))
        dp = pathlib.Path(dirpath)
        for fn in sorted(filenames):
            if fn.startswith("."):
                continue
            p = dp / fn
            if p.suffix.lower() in _VAULT_EXTS:
                found.append(p)
    found.sort(key=lambda x: x.stat().st_mtime, reverse=True)
    return found[:max_files]


def list_vault_sources() -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for s in _get_vault_sources():
        p = pathlib.Path(s["path"]).expanduser()
        exists = p.exists() and p.is_dir()
        is_obs = (p / ".obsidian").is_dir() if exists else False
        count = len(_scan_vault_dir(p)) if exists else 0
        out.append({
            "id": str(s.get("id") or s["path"]),
            "name": str(s.get("name") or p.name),
            "path": str(p),
            "exists": exists,
            "is_obsidian": is_obs,
            "doc_count": count,
            "added_at": str(s.get("added_at") or ""),
        })
    return out


def add_vault_source(raw_path: str, name: str = "") -> Dict[str, Any]:
    txt = (raw_path or "").strip()
    if not txt:
        raise ValueError("请填写要挂载的本地目录或 Obsidian 库路径")
    p = pathlib.Path(txt).expanduser().resolve()
    if not p.exists() or not p.is_dir():
        raise ValueError(f"目录不存在：{p}")
    if str(p) in {"/", "/System", "/Library", "/bin", "/usr", "/sbin"}:
        raise ValueError("出于安全考虑，不允许直接挂载系统根目录")
    sources = _get_vault_sources()
    if any(str(pathlib.Path(s["path"]).expanduser().resolve()) == str(p) for s in sources):
        raise ValueError("这个目录已经挂载过了")
    is_obs = (p / ".obsidian").is_dir()
    src_id = f"src_{int(time.time() * 1000)}"
    label = (name or "").strip() or (f"{p.name} (Obsidian)" if is_obs else p.name)
    entry = {
        "id": src_id,
        "name": label,
        "path": str(p),
        "added_at": dt.datetime.now().strftime("%Y-%m-%d %H:%M"),
    }
    sources.append(entry)
    _save_vault_sources(sources)
    doc_count = len(_scan_vault_dir(p))
    return {**entry, "exists": True, "is_obsidian": is_obs, "doc_count": doc_count}


def remove_vault_source(target: str) -> Dict[str, Any]:
    key = (target or "").strip()
    if not key:
        raise ValueError("缺少要移除的知识库标识")
    sources = _get_vault_sources()
    kept = [s for s in sources if str(s.get("id")) != key and str(s.get("path")) != key]
    if len(kept) == len(sources):
        raise ValueError("未找到该已挂载的知识库")
    _save_vault_sources(kept)
    return {"removed": key, "remaining": len(kept)}


def upload_vault_files(files: List[Dict[str, Any]]) -> Dict[str, Any]:
    if not files:
        raise ValueError("没有收到要导入的文件")
    cal_dir = pathlib.Path(db.get_settings().get("calibration_dir", str(db.DEFAULT_CAL_DIR))).resolve()
    imp_dir = cal_dir / "imported-docs"
    imp_dir.mkdir(parents=True, exist_ok=True)
    saved: List[Dict[str, Any]] = []
    for item in files:
        if not isinstance(item, dict):
            continue
        raw_name = str(item.get("name") or "").strip()
        content = str(item.get("content") or "")
        if not raw_name:
            continue
        src_p = pathlib.Path(raw_name)
        ext = src_p.suffix.lower()
        if ext not in _VAULT_EXTS:
            ext = ".md"
        safe_stem = re.sub(r'[\\/:*?"<>|\r\n]+', "_", src_p.stem).strip(" ._")[:80] or f"doc_{int(time.time())}"
        out = imp_dir / f"{safe_stem}{ext}"
        out.write_text(content, encoding="utf-8")
        saved.append({"name": out.name, "path": str(out), "size": out.stat().st_size})
    if not saved:
        raise ValueError("没有成功导入任何有效文档")
    return {"saved": saved, "count": len(saved)}


def list_vault_docs() -> List[Dict[str, Any]]:
    cal_dir = pathlib.Path(db.get_settings().get("calibration_dir", str(db.DEFAULT_CAL_DIR)))
    docs = []
    for p in [cal_dir / "notes.md", cal_dir / "candidates.md"]:
        if p.exists():
            docs.append({
                "name": p.name,
                "path": str(p),
                "group": "核心思想与校准底座",
                "source_type": "core",
                "rel_path": p.name,
                "size": p.stat().st_size,
                "updated_at": dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M"),
            })
    saved_dir = cal_dir / "saved-reports"
    if saved_dir.exists():
        for p in sorted(saved_dir.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True)[:100]:
            docs.append({
                "name": p.stem,
                "path": str(p),
                "group": "已存拆解报告",
                "source_type": "saved",
                "rel_path": f"saved-reports/{p.name}",
                "size": p.stat().st_size,
                "updated_at": dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M"),
            })
    imp_dir = cal_dir / "imported-docs"
    if imp_dir.exists():
        for p in sorted(_scan_vault_dir(imp_dir, 200), key=lambda x: x.stat().st_mtime, reverse=True):
            docs.append({
                "name": p.stem,
                "path": str(p),
                "group": "我导入的文件",
                "source_type": "imported",
                "rel_path": f"imported-docs/{p.name}",
                "size": p.stat().st_size,
                "updated_at": dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M"),
            })
    notes_dir = cal_dir / "notes-export"
    if notes_dir.exists():
        for p in sorted(notes_dir.glob("*.md"))[:120]:
            docs.append({
                "name": p.stem,
                "path": str(p),
                "group": "已导入笔记",
                "source_type": "notes",
                "rel_path": f"notes-export/{p.name}",
                "size": p.stat().st_size,
                "updated_at": dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d"),
            })
    for s in _get_vault_sources():
        root = pathlib.Path(s["path"]).expanduser().resolve()
        if not root.exists() or not root.is_dir():
            continue
        is_obs = (root / ".obsidian").is_dir()
        sid = str(s.get("id") or s["path"])
        label = str(s.get("name") or root.name)
        for p in _scan_vault_dir(root, _VAULT_MAX_PER_SOURCE):
            try:
                rel = str(p.relative_to(root))
            except Exception:
                rel = p.name
            docs.append({
                "name": p.stem,
                "path": str(p),
                "group": label,
                "source_id": sid,
                "source_type": "obsidian" if is_obs else "mounted",
                "rel_path": rel,
                "size": p.stat().st_size,
                "updated_at": dt.datetime.fromtimestamp(p.stat().st_mtime).strftime("%Y-%m-%d %H:%M"),
            })
    return docs


def read_vault_doc(raw_path: str) -> Dict[str, Any]:
    cal_dir = pathlib.Path(db.get_settings().get("calibration_dir", str(db.DEFAULT_CAL_DIR))).resolve()
    allowed_roots = [cal_dir]
    for s in _get_vault_sources():
        try:
            sr = pathlib.Path(s["path"]).expanduser().resolve()
            if sr.exists() and sr.is_dir():
                allowed_roots.append(sr)
        except Exception:
            pass
    p = pathlib.Path(raw_path).resolve()
    allowed = False
    for root in allowed_roots:
        try:
            p.relative_to(root)
            allowed = True
            break
        except ValueError:
            continue
    if not allowed:
        raise ValueError("无权读取未挂载目录中的文档")
    if not p.is_file():
        raise ValueError("文档不存在")
    return {"name": p.name, "path": str(p), "content": p.read_text(encoding="utf-8", errors="replace")}


def save_vault_report(title: str, content: str) -> Dict[str, Any]:
    txt = (content or "").strip()
    if not txt:
        raise ValueError("报告内容为空，无法存入知识库")
    cal_dir = pathlib.Path(db.get_settings().get("calibration_dir", str(db.DEFAULT_CAL_DIR))).resolve()
    saved_dir = cal_dir / "saved-reports"
    saved_dir.mkdir(parents=True, exist_ok=True)
    safe = re.sub(r'[\\/:*?"<>|\r\n#]+', "_", (title or "拆解报告").strip()).strip(" ._")[:40] or "拆解报告"
    stamp = dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    out = saved_dir / f"{safe}_{stamp}.md"
    out.write_text(txt, encoding="utf-8")
    return {"name": out.name, "path": str(out), "size": out.stat().st_size}


def read_maitian_status() -> Dict[str, Any]:
    m_dir = pathlib.Path(db.get_settings().get("maitian_dir", str(db.DEFAULT_MAITIAN_DIR)))
    exists = m_dir.exists()
    cfg = m_dir / "config.json"
    info = {"exists": exists, "path": str(m_dir), "has_config": cfg.exists(), "url": ""}
    if cfg.exists():
        try:
            j = json.loads(cfg.read_text(encoding="utf-8"))
            info["site_url"] = j.get("siteUrl") or j.get("site", {}).get("url", "")
            info["port"] = j.get("port", "")
        except Exception:
            pass
    return info


def refresh_material_metrics_via_ego(material_id: int) -> Dict[str, Any]:
    """Re-fetch latest public engagement metrics for a material using its source_url.
    For Douyin videos, queries the logged-in ego-browser same-origin detail endpoint
    and falls back to the local favorites cache if the live request is unavailable."""
    import sqlite3
    conn = db.get_conn()
    conn.row_factory = sqlite3.Row
    row = conn.execute(
        "SELECT id, title, platform, source_url, video_path, cover_path, likes, comments_count, collects, shares, views FROM materials WHERE id=?",
        (int(material_id),),
    ).fetchone()
    conn.close()
    if not row:
        return {"ok": False, "error": "未找到该素材"}
    url = str(row["source_url"] or "").strip()
    if not url:
        return {"ok": False, "error": "这条素材还没有原文链接，请先在右侧「作品详情」补填链接后再更新数据"}

    vid_m = re.search(r"/video/(\d{15,22})", url) or re.search(r"modal_id=(\d{15,22})", url)
    vid = vid_m.group(1) if vid_m else ""
    if not vid:
        return {"ok": False, "error": "目前仅支持从抖音视频链接自动更新数据（未识别到抖音视频 ID）"}

    live_stats: Optional[Dict[str, Any]] = None
    live_err = ""
    if BIN_EGO_BROWSER.exists():
        js = f"""
const vid = "{vid}";
const _space = "wb mat metrics " + Date.now().toString(36) + "-" + Math.floor(Math.random() * 46656).toString(36);
const task = await createTaskSpace(_space);
try {{
  const page = task.page("p1");
  await page.goto("https://www.douyin.com/video/" + vid, {{ waitUntil: "domcontentloaded" }});
  await new Promise((r) => setTimeout(r, 2200));
  const out = await page.evaluate(async ({{ vid }}) => {{
    try {{
      const r = await fetch(`/aweme/v1/web/aweme/detail/?aweme_id=${{vid}}&device_platform=webapp&aid=6383&channel=channel_pc_web`, {{
        method: "GET",
        credentials: "include",
      }});
      const d = await r.json();
      const aw = d && d.aweme_detail;
      const st = aw && aw.statistics;
      const covList = (aw && aw.video && aw.video.cover && aw.video.cover.url_list) || [];
      if (!st) return {{ ok: false, error: "未拿到视频统计数据（可能未登录或遇到验证）" }};
      return {{
        ok: true,
        likes: st.digg_count ?? null,
        comments_count: st.comment_count ?? null,
        collects: st.collect_count ?? null,
        shares: st.share_count ?? null,
        views: st.play_count ?? null,
        cover: covList[0] || "",
      }};
    }} catch (e) {{
      return {{ ok: false, error: "请求视频详情失败：" + String(e && e.message || e).slice(0, 120) }};
    }}
  }}, {{ vid }});
  console.log("__WB_JSON__" + JSON.stringify(out));
}} catch (e) {{
  console.log("__WB_JSON__" + JSON.stringify({{ ok: false, error: "页面打开失败：" + String(e && e.message || e).slice(0, 120) }}));
}} finally {{
  await task.finish({{ keep: [] }});
}}
"""
        res, err = _run_ego_js(js, timeout_sec=45, task_type="creator", task_title="更新素材数据")
        if not err and res and res.get("ok"):
            live_stats = res
        else:
            live_err = err or (res or {}).get("error") or "实时读取未返回数据"

    source = "live"
    stats = live_stats
    if not stats:
        fav_items = read_douyin_favorites_cache().get("items") or []
        hit = next((it for it in fav_items if str(it.get("video_id") or "") == vid or url in str(it.get("url") or "")), None)
        if hit:
            source = "cache"
            stats = {
                "likes": hit.get("likes"),
                "comments_count": hit.get("comments_count"),
                "collects": hit.get("collects"),
                "shares": hit.get("shares"),
                "views": hit.get("views"),
                "cover": hit.get("cover") or "",
            }
        else:
            return {"ok": False, "error": f"更新数据失败：{live_err or '未找到可用数据源'}"}

    new_likes = int(stats["likes"]) if stats.get("likes") is not None else row["likes"]
    new_comments = int(stats["comments_count"]) if stats.get("comments_count") is not None else row["comments_count"]
    new_collects = int(stats["collects"]) if stats.get("collects") is not None else row["collects"]
    new_shares = int(stats["shares"]) if stats.get("shares") is not None else row["shares"]
    new_views = int(stats["views"]) if stats.get("views") is not None else row["views"]
    cur_cover = str(row["cover_path"] or "").strip()
    new_cover = cur_cover
    cover_filled = False
    if not new_cover:
        fetched_cover = str(stats.get("cover") or "").strip()
        if fetched_cover:
            new_cover = fetched_cover
            cover_filled = True
        elif row["video_path"]:
            try:
                from urllib.parse import quote
                tp = get_or_create_thumb(str(row["video_path"]))
                if tp:
                    new_cover = f"/api/thumb?path={quote(str(row['video_path']), safe='')}"
                    cover_filled = True
            except Exception:
                pass

    conn = db.get_conn()
    conn.execute(
        "UPDATE materials SET likes=?, comments_count=?, collects=?, shares=?, views=?, cover_path=?, updated_at=? WHERE id=?",
        (new_likes, new_comments, new_collects, new_shares, new_views, new_cover, db.now_iso(), int(material_id)),
    )
    conn.commit()
    conn.close()
    return {
        "ok": True,
        "id": int(material_id),
        "source": source,
        "likes": new_likes,
        "comments_count": new_comments,
        "collects": new_collects,
        "shares": new_shares,
        "views": new_views,
        "cover_path": new_cover,
        "cover_filled": cover_filled,
    }


def get_or_create_thumb(raw_path: str) -> Optional[pathlib.Path]:
    """Generate a lightweight 360px JPEG thumbnail cached under data/thumbs for local MP4 previews."""
    src = db.safe_media_path(raw_path)
    if not src:
        return None
    thumb_dir = db.DATA_DIR / "thumbs"
    thumb_dir.mkdir(parents=True, exist_ok=True)
    import hashlib
    key = hashlib.sha1(f"{src}:{src.stat().st_size}:{int(src.stat().st_mtime)}".encode()).hexdigest()[:16]
    out = thumb_dir / f"{key}.jpg"
    if out.exists() and out.stat().st_size > 500:
        return out
    fail = thumb_dir / f"{key}.fail"
    if fail.exists():
        return None
    ffmpeg = HOME / ".local/bin/ffmpeg"
    if not ffmpeg.exists():
        return None
    try:
        subprocess.run(
            [str(ffmpeg), "-hide_banner", "-loglevel", "error", "-y", "-ss", "1.0", "-i", str(src), "-frames:v", "1", "-vf", "scale=360:-1", "-q:v", "5", str(out)],
            timeout=10,
            check=False,
        )
        if out.exists() and out.stat().st_size > 500:
            return out
    except Exception as e:
        try:
            fail.write_text(str(e)[:200], encoding="utf-8")
        except Exception:
            pass
        return None
    try:
        fail.write_text("ffmpeg produced no valid thumbnail", encoding="utf-8")
    except Exception:
        pass
    return None
