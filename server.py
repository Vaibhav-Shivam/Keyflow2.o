#!/usr/bin/env python3
"""KEYFLOW — Typing Coach with Error Analytics
Zero-dependency Python HTTP + SSE + SQLite backend serving the pure HTML/CSS/JS app.
"""

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import queue
import random
import re
import secrets
import sqlite3
import sys
import threading
import time
import urllib.parse
import uuid
from datetime import datetime, timedelta, timezone
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
IS_VERCEL = bool(os.environ.get("VERCEL") or os.environ.get("VERCEL_ENV") or not os.access(BASE_DIR, os.W_OK))
DB_PATH = Path("/tmp/keyflow.db") if IS_VERCEL else (BASE_DIR / "keyflow.db")
SESSION_SECRET = os.environ.get("KEYFLOW_SECRET", "keyflow-hmac-secret-2026-prod")
PORT = int(os.environ.get("PORT", "8080"))
_DB_INIT_LOCK = threading.Lock()
_DB_INITIALIZED = False

# Realtime SSE subscribers: user_id -> set[queue.Queue]
SSE_LOCK = threading.Lock()
USER_STREAMS: dict[str, set[queue.Queue]] = {}

# Live multiplayer race rooms kept in memory for sub-second updates
RACE_LOCK = threading.Lock()
LIVE_ROOMS: dict[str, dict] = {}

RACE_PASSAGES = [
    "precision beats raw speed when every finger returns smoothly to the home row and builds effortless rhythm across each sentence",
    "typing mastery grows through deliberate practice where weak keys are isolated and retrained until muscle memory takes over completely",
    "modern engineers communicate clearly in code and prose alike balancing rapid execution with calm focus and zero wasted keystrokes",
    "electric cyan light traces every clean strike on the mechanical board turning small daily drills into lasting fluency and confidence",
    "consistency matters more than frantic bursts because steady cadence keeps accuracy high and prevents cascading errors under pressure"
]

BADGE_DEFINITIONS = [
    {"key": "first_flight", "name": "First Flight", "desc": "Complete your first typing session", "xp": 50},
    {"key": "speed_60", "name": "Velocity 60", "desc": "Reach 60+ Net WPM in a session", "xp": 100},
    {"key": "speed_90", "name": "Cyan Surge 90", "desc": "Reach 90+ Net WPM in a session", "xp": 200},
    {"key": "speed_120", "name": "Apex 120", "desc": "Reach 120+ Net WPM in a session", "xp": 400},
    {"key": "eagle_eye", "name": "Eagle Eye", "desc": "Finish with 98%+ accuracy (min 50 chars)", "xp": 120},
    {"key": "streak_75", "name": "Unbroken Flow", "desc": "Achieve a 75+ mistake-free character streak", "xp": 110},
    {"key": "weak_key_slayer", "name": "Weak-Key Slayer", "desc": "Complete a Weak-Key targeted drill", "xp": 90},
    {"key": "arcade_hero", "name": "Arcade Hero", "desc": "Play and complete a typing game", "xp": 80},
    {"key": "race_champion", "name": "Track Champion", "desc": "Win 1st place in a typing race", "xp": 150},
    {"key": "social_spark", "name": "Team Rhythm", "desc": "Connect with your first friend", "xp": 75},
]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _open_raw_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def ensure_db_initialized() -> None:
    global _DB_INITIALIZED
    if _DB_INITIALIZED and DB_PATH.exists():
        return
    with _DB_INIT_LOCK:
        if not _DB_INITIALIZED or not DB_PATH.exists():
            init_db()
            _DB_INITIALIZED = True


def get_db() -> sqlite3.Connection:
    ensure_db_initialized()
    return _open_raw_db()


def sign_session_token(user_row: sqlite3.Row | dict, expires_iso: str) -> str:
    payload = {
        "uid": user_row["id"],
        "uname": user_row["username"],
        "fname": user_row["full_name"],
        "email": user_row["email"],
        "av": user_row["avatar_id"],
        "exp": expires_iso,
        "jti": secrets.token_hex(8),
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_signed_session_token(token: str) -> dict | None:
    if "." not in token:
        return None
    try:
        b64, sig = token.rsplit(".", 1)
        expected = hmac.new(SESSION_SECRET.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return None
        pad = "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(b64 + pad).decode("utf-8"))
        if payload.get("exp", "") < utc_now_iso():
            return None
        return payload
    except Exception:
        return None


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return dk.hex(), salt


def verify_password(password: str, expected_hex: str, salt: str) -> bool:
    dk_hex, _ = hash_password(password, salt)
    return hmac.compare_digest(dk_hex, expected_hex)


def compute_level(xp: int) -> int:
    return max(1, int((xp / 180) ** 0.5) + 1)


def push_sse(user_id: str, event_type: str, data: dict) -> None:
    payload = f"event: {event_type}\ndata: {json.dumps(data)}\n\n"
    with SSE_LOCK:
        queues = list(USER_STREAMS.get(user_id, set()))
    for q in queues:
        try:
            q.put_nowait(payload)
        except queue.Full:
            pass


def create_notification(conn: sqlite3.Connection, user_id: str, ntype: str, payload: dict) -> None:
    nid = str(uuid.uuid4())
    now = utc_now_iso()
    conn.execute(
        "INSERT INTO notifications (id, user_id, type, payload, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)",
        (nid, user_id, ntype, json.dumps(payload), now),
    )
    push_sse(user_id, "notification", {"id": nid, "type": ntype, "payload": payload, "is_read": False, "created_at": now})


def award_badge(conn: sqlite3.Connection, user_id: str, badge_key: str, newly_awarded: list) -> None:
    existing = conn.execute(
        "SELECT 1 FROM user_achievements WHERE user_id = ? AND badge_key = ?", (user_id, badge_key)
    ).fetchone()
    if existing:
        return
    badge_meta = next((b for b in BADGE_DEFINITIONS if b["key"] == badge_key), None)
    if not badge_meta:
        return
    conn.execute(
        "INSERT INTO user_achievements (id, user_id, badge_key, unlocked_at) VALUES (?, ?, ?, ?)",
        (str(uuid.uuid4()), user_id, badge_key, utc_now_iso()),
    )
    conn.execute("UPDATE users SET xp = xp + ? WHERE id = ?", (badge_meta["xp"], user_id))
    newly_awarded.append(badge_meta)
    create_notification(conn, user_id, "badge_unlocked", {"badge": badge_meta})


def init_db() -> None:
    conn = _open_raw_db()
    with conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                username TEXT UNIQUE NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                salt TEXT NOT NULL,
                email_verified INTEGER NOT NULL DEFAULT 1,
                verify_token TEXT,
                reset_token TEXT,
                reset_expires TEXT,
                avatar_id TEXT NOT NULL DEFAULT 'cyan-diamond',
                xp INTEGER NOT NULL DEFAULT 0,
                level INTEGER NOT NULL DEFAULT 1,
                best_wpm REAL NOT NULL DEFAULT 0,
                best_accuracy REAL NOT NULL DEFAULT 0,
                privacy_settings TEXT NOT NULL DEFAULT '{"public_profile":true,"allow_friend_requests":true,"show_on_leaderboard":true}',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                remember_me INTEGER NOT NULL DEFAULT 1,
                expires_at TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS typing_attempts (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                mode TEXT NOT NULL,
                difficulty TEXT NOT NULL DEFAULT 'intermediate',
                duration_sec INTEGER NOT NULL DEFAULT 30,
                gross_wpm REAL NOT NULL DEFAULT 0,
                net_wpm REAL NOT NULL DEFAULT 0,
                accuracy REAL NOT NULL DEFAULT 0,
                consistency REAL NOT NULL DEFAULT 0,
                longest_streak INTEGER NOT NULL DEFAULT 0,
                correct_chars INTEGER NOT NULL DEFAULT 0,
                incorrect_chars INTEGER NOT NULL DEFAULT 0,
                total_errors INTEGER NOT NULL DEFAULT 0,
                key_errors TEXT NOT NULL DEFAULT '{}',
                confused_pairs TEXT NOT NULL DEFAULT '{}',
                weak_bigrams TEXT NOT NULL DEFAULT '{}',
                passage_title TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_key_stats (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                key_char TEXT NOT NULL,
                total_hits INTEGER NOT NULL DEFAULT 0,
                total_misses INTEGER NOT NULL DEFAULT 0,
                error_rate REAL NOT NULL DEFAULT 0,
                confused_with TEXT NOT NULL DEFAULT '{}',
                updated_at TEXT NOT NULL,
                UNIQUE(user_id, key_char)
            );

            CREATE TABLE IF NOT EXISTS user_achievements (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                badge_key TEXT NOT NULL,
                unlocked_at TEXT NOT NULL,
                UNIQUE(user_id, badge_key)
            );

            CREATE TABLE IF NOT EXISTS race_history (
                id TEXT PRIMARY KEY,
                room_id TEXT NOT NULL,
                race_type TEXT NOT NULL,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                placement INTEGER NOT NULL,
                wpm REAL NOT NULL,
                accuracy REAL NOT NULL,
                opponents TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS friendships (
                id TEXT PRIMARY KEY,
                requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                status TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(requester_id, addressee_id)
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                content TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS notifications (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                type TEXT NOT NULL,
                payload TEXT NOT NULL DEFAULT '{}',
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_reports (
                id TEXT PRIMARY KEY,
                reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                reported_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                reason TEXT NOT NULL,
                details TEXT DEFAULT '',
                created_at TEXT NOT NULL
            );
            """
        )

        # Seed realistic community players if users table is empty
        count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        if count == 0:
            seed_players = [
                ("Nova Vance", "nova_keys", "nova@keyflow.dev", "cyan-diamond", 2450, 114.6, 98.4),
                ("Kiran Rao", "swift_kiran", "kiran@keyflow.dev", "pulse-bolt", 1980, 102.3, 97.2),
                ("Aria Lin", "pixel_aria", "aria@keyflow.dev", "neon-wave", 1620, 94.8, 98.9),
                ("Leo Mercer", "apex_leo", "leo@keyflow.dev", "cyber-shield", 1310, 86.2, 95.8),
                ("Demo Typist", "keymaster", "demo@keyflow.com", "cyan-diamond", 840, 78.5, 96.4),
            ]
            now = datetime.now(timezone.utc)
            for idx, (fname, uname, email, avatar, xp, bwpm, bacc) in enumerate(seed_players):
                uid = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"keyflow.seed:{uname}"))
                pw = "DemoPass123!" if uname == "keymaster" else secrets.token_hex(12)
                phash, salt = hash_password(pw)
                lvl = compute_level(xp)
                conn.execute(
                    """INSERT INTO users (id, full_name, username, email, password_hash, salt, email_verified,
                       avatar_id, xp, level, best_wpm, best_accuracy, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)""",
                    (uid, fname, uname, email, phash, salt, avatar, xp, lvl, bwpm, bacc, (now - timedelta(days=20 - idx * 2)).isoformat()),
                )
                # Seed 3 attempts per community player across recent days
                for j in range(3):
                    att_wpm = round(bwpm - j * 5.2, 1)
                    att_acc = round(min(99.7, bacc - j * 0.6), 1)
                    att_time = (now - timedelta(days=j * 5 + 1, hours=idx)).isoformat()
                    conn.execute(
                        """INSERT INTO typing_attempts (id, user_id, mode, difficulty, duration_sec, gross_wpm, net_wpm,
                           accuracy, consistency, longest_streak, correct_chars, incorrect_chars, total_errors,
                           key_errors, confused_pairs, weak_bigrams, passage_title, created_at)
                           VALUES (?, ?, 'timed', 'intermediate', 30, ?, ?, ?, 91.5, 64, 210, 4, 4, ?, ?, ?, 'Precision Rhythm', ?)""",
                        (
                            str(uuid.uuid4()),
                            uid,
                            round(att_wpm + 2.1, 1),
                            att_wpm,
                            att_acc,
                            json.dumps({"e": {"hits": 24, "misses": 1}, "r": {"hits": 18, "misses": 2}, "t": {"hits": 22, "misses": 1}}),
                            json.dumps({"r->e": 2, "t->y": 1, "e->w": 1}),
                            json.dumps({"th": 1, "er": 2}),
                            att_time,
                        ),
                    )
                if uname == "keymaster":
                    for kchar, hits, misses, conf in [
                        ("e", 140, 7, {"w": 4, "r": 3}),
                        ("r", 95, 9, {"e": 6, "t": 3}),
                        ("t", 120, 5, {"y": 3, "r": 2}),
                        ("s", 110, 4, {"a": 2, "d": 2}),
                        ("p", 55, 6, {"o": 5, ";": 1}),
                        ("b", 48, 5, {"v": 3, "n": 2}),
                    ]:
                        conn.execute(
                            """INSERT INTO user_key_stats (id, user_id, key_char, total_hits, total_misses, error_rate, confused_with, updated_at)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                            (str(uuid.uuid4()), uid, kchar, hits, misses, round(misses / (hits + misses), 4), json.dumps(conf), now.isoformat()),
                        )
                    conn.execute(
                        "INSERT INTO user_achievements (id, user_id, badge_key, unlocked_at) VALUES (?, ?, 'first_flight', ?)",
                        (str(uuid.uuid4()), uid, now.isoformat()),
                    )
                    conn.execute(
                        "INSERT INTO user_achievements (id, user_id, badge_key, unlocked_at) VALUES (?, ?, 'speed_60', ?)",
                        (str(uuid.uuid4()), uid, now.isoformat()),
                    )
    conn.close()


def serialize_user(row: sqlite3.Row, include_private: bool = False) -> dict:
    privacy = json.loads(row["privacy_settings"] or "{}")
    data = {
        "id": row["id"],
        "full_name": row["full_name"],
        "username": row["username"],
        "avatar_id": row["avatar_id"],
        "xp": row["xp"],
        "level": row["level"],
        "best_wpm": round(float(row["best_wpm"]), 1),
        "best_accuracy": round(float(row["best_accuracy"]), 1),
        "privacy_settings": privacy,
        "created_at": row["created_at"],
    }
    if include_private:
        data["email"] = row["email"]
        data["email_verified"] = bool(row["email_verified"])
    return data


def record_attempt(conn: sqlite3.Connection, user_id: str, body: dict) -> dict:
    mode = str(body.get("mode", "timed"))[:32]
    difficulty = str(body.get("difficulty", "intermediate"))[:32]
    duration_sec = max(1, int(body.get("duration_sec", 30)))
    gross_wpm = float(body.get("gross_wpm", 0))
    net_wpm = float(body.get("net_wpm", 0))
    accuracy = float(body.get("accuracy", 0))
    consistency = float(body.get("consistency", 0))
    longest_streak = int(body.get("longest_streak", 0))
    correct_chars = int(body.get("correct_chars", 0))
    incorrect_chars = int(body.get("incorrect_chars", 0))
    total_errors = int(body.get("total_errors", incorrect_chars))
    key_errors = body.get("key_errors") or {}
    confused_pairs = body.get("confused_pairs") or {}
    weak_bigrams = body.get("weak_bigrams") or {}
    passage_title = str(body.get("passage_title", ""))[:120]
    created_at = str(body.get("created_at") or utc_now_iso())

    attempt_id = str(uuid.uuid4())
    conn.execute(
        """INSERT INTO typing_attempts (
            id, user_id, mode, difficulty, duration_sec, gross_wpm, net_wpm, accuracy,
            consistency, longest_streak, correct_chars, incorrect_chars, total_errors,
            key_errors, confused_pairs, weak_bigrams, passage_title, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (
            attempt_id, user_id, mode, difficulty, duration_sec,
            round(gross_wpm, 2), round(net_wpm, 2), round(accuracy, 2), round(consistency, 2),
            longest_streak, correct_chars, incorrect_chars, total_errors,
            json.dumps(key_errors), json.dumps(confused_pairs), json.dumps(weak_bigrams),
            passage_title, created_at,
        ),
    )

    # Aggregate into user_key_stats
    # Build per-key confusion map from confused_pairs like "r->e": 2
    conf_by_expected: dict[str, dict[str, int]] = {}
    for pair_key, cnt in confused_pairs.items():
        if "->" in pair_key:
            exp_ch, got_ch = pair_key.split("->", 1)
            conf_by_expected.setdefault(exp_ch, {})
            conf_by_expected[exp_ch][got_ch] = conf_by_expected[exp_ch].get(got_ch, 0) + int(cnt)

    for kchar, stats in key_errors.items():
        if not isinstance(stats, dict):
            continue
        hits = int(stats.get("hits", 0))
        misses = int(stats.get("misses", 0))
        if hits == 0 and misses == 0:
            continue
        row = conn.execute(
            "SELECT * FROM user_key_stats WHERE user_id = ? AND key_char = ?", (user_id, kchar)
        ).fetchone()
        if row:
            new_hits = row["total_hits"] + hits
            new_misses = row["total_misses"] + misses
            existing_conf = json.loads(row["confused_with"] or "{}")
            for got_ch, c in conf_by_expected.get(kchar, {}).items():
                existing_conf[got_ch] = existing_conf.get(got_ch, 0) + c
            err_rate = round(new_misses / max(1, new_hits + new_misses), 4)
            conn.execute(
                "UPDATE user_key_stats SET total_hits=?, total_misses=?, error_rate=?, confused_with=?, updated_at=? WHERE id=?",
                (new_hits, new_misses, err_rate, json.dumps(existing_conf), utc_now_iso(), row["id"]),
            )
        else:
            err_rate = round(misses / max(1, hits + misses), 4)
            conn.execute(
                """INSERT INTO user_key_stats (id, user_id, key_char, total_hits, total_misses, error_rate, confused_with, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (str(uuid.uuid4()), user_id, kchar, hits, misses, err_rate, json.dumps(conf_by_expected.get(kchar, {})), utc_now_iso()),
            )

    # XP & Personal Bests
    xp_gain = max(15, int(round(net_wpm * 0.6 + accuracy * 0.25 + correct_chars * 0.08)))
    u = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    new_xp = int(u["xp"]) + xp_gain
    new_level = compute_level(new_xp)
    new_best_wpm = max(float(u["best_wpm"]), net_wpm if correct_chars >= 20 else 0)
    new_best_acc = max(float(u["best_accuracy"]), accuracy if correct_chars >= 20 else 0)
    conn.execute(
        "UPDATE users SET xp=?, level=?, best_wpm=?, best_accuracy=? WHERE id=?",
        (new_xp, new_level, round(new_best_wpm, 2), round(new_best_acc, 2), user_id),
    )

    newly_awarded: list[dict] = []
    award_badge(conn, user_id, "first_flight", newly_awarded)
    if net_wpm >= 60 and correct_chars >= 30:
        award_badge(conn, user_id, "speed_60", newly_awarded)
    if net_wpm >= 90 and correct_chars >= 30:
        award_badge(conn, user_id, "speed_90", newly_awarded)
    if net_wpm >= 120 and correct_chars >= 30:
        award_badge(conn, user_id, "speed_120", newly_awarded)
    if accuracy >= 98 and correct_chars >= 50:
        award_badge(conn, user_id, "eagle_eye", newly_awarded)
    if longest_streak >= 75:
        award_badge(conn, user_id, "streak_75", newly_awarded)
    if mode == "weak_key":
        award_badge(conn, user_id, "weak_key_slayer", newly_awarded)
    if mode in ("word_rain", "space_typist", "word_puzzle", "zen"):
        award_badge(conn, user_id, "arcade_hero", newly_awarded)

    # Re-read user after badge bonus XP
    u2 = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    final_lvl = compute_level(int(u2["xp"]))
    if final_lvl != int(u2["level"]):
        conn.execute("UPDATE users SET level=? WHERE id=?", (final_lvl, user_id))
        u2 = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()

    return {
        "attempt_id": attempt_id,
        "xp_gained": xp_gain,
        "newly_awarded": newly_awarded,
        "user": serialize_user(u2, include_private=True),
    }


def build_analytics_payload(conn: sqlite3.Connection, user_id: str) -> dict:
    key_rows = conn.execute(
        "SELECT * FROM user_key_stats WHERE user_id = ? ORDER BY error_rate DESC, total_misses DESC",
        (user_id,),
    ).fetchall()

    heatmap = {}
    top_weak_keys = []
    for r in key_rows:
        total = r["total_hits"] + r["total_misses"]
        conf = json.loads(r["confused_with"] or "{}")
        top_conf = sorted(conf.items(), key=lambda x: x[1], reverse=True)[:3]
        item = {
            "key": r["key_char"],
            "hits": r["total_hits"],
            "misses": r["total_misses"],
            "total": total,
            "error_rate": round(float(r["error_rate"]) * 100, 1),
            "top_confused": [{"typed": k, "count": v} for k, v in top_conf],
        }
        heatmap[r["key_char"]] = item
        if r["total_misses"] > 0:
            top_weak_keys.append(item)

    top_weak_keys.sort(key=lambda x: (x["misses"], x["error_rate"]), reverse=True)
    top_10 = top_weak_keys[:10]

    attempts = conn.execute(
        "SELECT * FROM typing_attempts WHERE user_id = ? ORDER BY created_at ASC LIMIT 120",
        (user_id,),
    ).fetchall()

    confused_totals: dict[str, int] = {}
    bigram_totals: dict[str, int] = {}
    trend = []
    weak_key_trend = []
    top_3_chars = {k["key"] for k in top_10[:3]}

    for a in attempts:
        cp = json.loads(a["confused_pairs"] or "{}")
        for pair, cnt in cp.items():
            confused_totals[pair] = confused_totals.get(pair, 0) + int(cnt)
        bg = json.loads(a["weak_bigrams"] or "{}")
        for b, cnt in bg.items():
            bigram_totals[b] = bigram_totals.get(b, 0) + int(cnt)

        trend.append({
            "id": a["id"],
            "date": a["created_at"],
            "mode": a["mode"],
            "wpm": round(float(a["net_wpm"]), 1),
            "gross_wpm": round(float(a["gross_wpm"]), 1),
            "accuracy": round(float(a["accuracy"]), 1),
            "consistency": round(float(a["consistency"]), 1),
        })

        ke = json.loads(a["key_errors"] or "{}")
        if top_3_chars:
            wk_hits = 0
            wk_misses = 0
            for ch in top_3_chars:
                if ch in ke:
                    wk_hits += int(ke[ch].get("hits", 0))
                    wk_misses += int(ke[ch].get("misses", 0))
            if wk_hits + wk_misses > 0:
                weak_key_trend.append({
                    "date": a["created_at"],
                    "error_rate": round(wk_misses / (wk_hits + wk_misses) * 100, 1),
                })

    top_confused = [
        {"pair": p, "expected": p.split("->")[0], "typed": p.split("->")[1], "count": c}
        for p, c in sorted(confused_totals.items(), key=lambda x: x[1], reverse=True)[:10]
        if "->" in p
    ]
    top_bigrams = [
        {"bigram": b, "errors": c}
        for b, c in sorted(bigram_totals.items(), key=lambda x: x[1], reverse=True)[:8]
    ]

    # Personalized coaching recommendations
    tips = []
    if top_10:
        w0 = top_10[0]
        tips.append(
            f"Your highest-friction key is '{w0['key'].upper()}' ({w0['error_rate']}% error rate across {w0['total']} strikes). Run a 30s Weak-Key Drill targeting '{w0['key']}'."
        )
    if top_confused:
        c0 = top_confused[0]
        tips.append(
            f"Frequent substitution detected: pressing '{c0['typed'].upper()}' instead of '{c0['expected'].upper()}' ({c0['count']} times). Slow down slightly on reach transitions around '{c0['expected'].upper()}'."
        )
    if top_bigrams:
        b0 = top_bigrams[0]
        tips.append(
            f"Bigram stumbling block: '{b0['bigram']}' caused {b0['errors']} misses. Practice rhythmic two-key rollovers for '{b0['bigram']}'."
        )
    if not tips:
        tips.append("Complete a few typing tests to unlock personalized finger-level diagnostics and weak-key drills.")

    return {
        "heatmap": heatmap,
        "top_weak_keys": top_10,
        "confused_pairs": top_confused,
        "weak_bigrams": top_bigrams,
        "trend": trend,
        "weak_key_trend": weak_key_trend,
        "coaching_tips": tips,
        "total_attempts": len(attempts),
    }


def make_room_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(6))


def simulate_bots_tick(room: dict) -> None:
    """Update simulated AI bot progress inside a race room based on elapsed time."""
    if room["status"] != "racing" or not room.get("start_ts"):
        return
    elapsed = max(0.0, time.time() - room["start_ts"])
    passage_len = max(1, len(room["passage"]))
    for p in room["participants"].values():
        if not p.get("is_bot") or p.get("finished"):
            continue
        target_wpm = float(p["bot_wpm"])
        chars_per_sec = (target_wpm * 5.0) / 60.0
        # Slight sinusoidal rhythm variation per bot
        wobble = 1.0 + 0.08 * ((hash(p["id"]) % 5) - 2) * 0.15
        typed_chars = min(passage_len, elapsed * chars_per_sec * wobble)
        pct = round((typed_chars / passage_len) * 100.0, 1)
        p["progress"] = pct
        p["wpm"] = round(target_wpm * (0.94 + 0.06 * ((int(elapsed * 2) + len(p["name"])) % 3) / 2), 1)
        p["accuracy"] = p.get("bot_acc", 96.5)
        if pct >= 100.0:
            p["progress"] = 100.0
            p["finished"] = True
            p["finished_at"] = time.time()
            done_count = sum(1 for x in room["participants"].values() if x.get("finished"))
            p["placement"] = done_count


class KeyflowHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args) -> None:
        # Clean concise server log
        sys.stdout.write(f"[KEYFLOW] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        raw = self.rfile.read(min(length, 2_000_000))
        try:
            return json.loads(raw.decode("utf-8"))
        except Exception:
            return {}

    def _send_json(self, status: int, data: dict, extra_headers: list[tuple[str, str]] | None = None) -> None:
        body = json.dumps(data).encode("utf-8")
        self.close_connection = True
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _get_session_token(self) -> str | None:
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            return auth[7:].strip()
        cookie_hdr = self.headers.get("Cookie", "")
        if cookie_hdr:
            c = cookies.SimpleCookie()
            try:
                c.load(cookie_hdr)
                if "keyflow_session" in c:
                    return c["keyflow_session"].value
            except Exception:
                pass
        return None

    def _current_user(self, conn: sqlite3.Connection) -> sqlite3.Row | None:
        token = self._get_session_token()
        if not token:
            return None
        row = conn.execute(
            """SELECT u.*, s.expires_at FROM sessions s
               JOIN users u ON u.id = s.user_id
               WHERE s.token = ?""",
            (token,),
        ).fetchone()
        if row:
            if row["expires_at"] < utc_now_iso():
                conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                return None
            return row

        # Stateless HMAC fallback (for Vercel multi-container / cold /tmp)
        payload = verify_signed_session_token(token)
        if not payload:
            return None
        uid = payload["uid"]
        uname = payload.get("uname") or f"user_{uid[:6]}"
        email = payload.get("email") or f"{uname}@keyflow.local"
        user = conn.execute(
            "SELECT * FROM users WHERE id = ? OR lower(username) = lower(?) OR lower(email) = lower(?)",
            (uid, uname, email),
        ).fetchone()
        if not user:
            phash, salt = hash_password(secrets.token_hex(16))
            with conn:
                conn.execute(
                    """INSERT OR IGNORE INTO users (id, full_name, username, email, password_hash, salt, email_verified, avatar_id, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)""",
                    (uid, payload.get("fname") or uname, uname, email, phash, salt, payload.get("av") or "cyan-diamond", utc_now_iso()),
                )
            user = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
        if user:
            with conn:
                conn.execute(
                    "INSERT OR IGNORE INTO sessions (token, user_id, remember_me, expires_at, created_at) VALUES (?, ?, 1, ?, ?)",
                    (token, user["id"], payload["exp"], utc_now_iso()),
                )
        return user

    def _parse_request(self) -> tuple[str, dict]:
        parsed = urllib.parse.urlparse(self.path)
        query = urllib.parse.parse_qs(parsed.query)
        path = parsed.path
        if "__path" in query and query["__path"]:
            path = query.pop("__path")[0]
            if not path.startswith("/"):
                path = "/" + path
        return path, query

    def do_OPTIONS(self) -> None:
        self.close_connection = True
        self.send_response(204)
        self.send_header("Connection", "close")
        self.end_headers()

    def do_GET(self) -> None:
        path, query = self._parse_request()

        if path == "/api/events":
            self._handle_sse()
            return
        if path.startswith("/api/"):
            self._handle_api_get(path, query)
            return
        self._serve_static(path)

    def do_POST(self) -> None:
        path, _ = self._parse_request()
        self._handle_api_post(path)

    def do_PUT(self) -> None:
        path, _ = self._parse_request()
        self._handle_api_put(path)

    def _serve_static(self, path: str) -> None:
        route_map = {
            "/": "index.html",
            "/login": "login.html",
            "/signup": "login.html",
            "/reset-password": "reset-password.html",
            "/dashboard": "dashboard.html",
            "/practice": "practice.html",
            "/games": "games.html",
            "/race": "race.html",
            "/analytics": "analytics.html",
            "/leaderboard": "leaderboard.html",
            "/social": "social.html",
            "/profile": "profile.html",
        }
        rel = route_map.get(path, path.lstrip("/"))
        target = (PUBLIC_DIR / rel).resolve()
        if not str(target).startswith(str(PUBLIC_DIR.resolve())) or not target.is_file():
            # Try adding .html
            alt = (PUBLIC_DIR / (rel + ".html")).resolve()
            if str(alt).startswith(str(PUBLIC_DIR.resolve())) and alt.is_file():
                target = alt
            else:
                self.send_response(404)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"404 Not Found")
                return

        ctype, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            ctype = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            ctype = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            ctype = "text/html; charset=utf-8"
        elif target.suffix == ".svg":
            ctype = "image/svg+xml"
        elif not ctype:
            ctype = "application/octet-stream"

        data = target.read_bytes()
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def _handle_sse(self) -> None:
        conn = get_db()
        user = self._current_user(conn)
        conn.close()
        if not user:
            self._send_json(401, {"error": "Unauthorized"})
            return

        if IS_VERCEL:
            self.close_connection = True
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(b"event: connected\ndata: {\"ok\":true}\n\nretry: 6000\n\n")
            self.wfile.flush()
            return

        uid = user["id"]
        q: queue.Queue = queue.Queue(maxsize=64)
        with SSE_LOCK:
            # Close older SSE streams for the same user so browser connections never exhaust
            old_streams = list(USER_STREAMS.get(uid, set()))
            for old_q in old_streams:
                try:
                    old_q.put_nowait(None)
                except queue.Full:
                    pass
            USER_STREAMS[uid] = {q}

        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.end_headers()
        try:
            self.wfile.write(b"event: connected\ndata: {\"ok\":true}\n\n")
            self.wfile.flush()
            while True:
                try:
                    msg = q.get(timeout=2)
                    if msg is None:
                        break
                    self.wfile.write(msg.encode("utf-8"))
                    self.wfile.flush()
                except queue.Empty:
                    self.wfile.write(b": hb\n\n")
                    self.wfile.flush()
        except Exception:
            pass
        finally:
            with SSE_LOCK:
                if uid in USER_STREAMS:
                    USER_STREAMS[uid].discard(q)

    def _handle_api_get(self, path: str, query: dict) -> None:
        conn = get_db()
        try:
            if path == "/api/auth/me":
                user = self._current_user(conn)
                if not user:
                    self._send_json(200, {"authenticated": False, "user": None})
                    return
                unread = conn.execute(
                    "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0", (user["id"],)
                ).fetchone()[0]
                self._send_json(200, {"authenticated": True, "user": serialize_user(user, include_private=True), "unread_notifications": unread})
                return

            if path == "/api/leaderboard":
                rng = (query.get("range") or ["global"])[0]
                where = "WHERE json_extract(u.privacy_settings, '$.show_on_leaderboard') IS NOT 0"
                if rng == "weekly":
                    cutoff = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
                    rows = conn.execute(
                        f"""SELECT u.id, u.full_name, u.username, u.avatar_id, u.level, u.xp,
                                   MAX(a.net_wpm) AS top_wpm, AVG(a.accuracy) AS avg_acc, COUNT(a.id) AS runs
                            FROM users u JOIN typing_attempts a ON a.user_id = u.id
                            {where} AND a.created_at >= ?
                            GROUP BY u.id ORDER BY top_wpm DESC LIMIT 30""",
                        (cutoff,),
                    ).fetchall()
                elif rng == "monthly":
                    cutoff = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
                    rows = conn.execute(
                        f"""SELECT u.id, u.full_name, u.username, u.avatar_id, u.level, u.xp,
                                   MAX(a.net_wpm) AS top_wpm, AVG(a.accuracy) AS avg_acc, COUNT(a.id) AS runs
                            FROM users u JOIN typing_attempts a ON a.user_id = u.id
                            {where} AND a.created_at >= ?
                            GROUP BY u.id ORDER BY top_wpm DESC LIMIT 30""",
                        (cutoff,),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        f"""SELECT u.id, u.full_name, u.username, u.avatar_id, u.level, u.xp,
                                   u.best_wpm AS top_wpm, u.best_accuracy AS avg_acc,
                                   (SELECT COUNT(*) FROM typing_attempts t WHERE t.user_id = u.id) AS runs
                            FROM users u {where}
                            ORDER BY u.best_wpm DESC, u.xp DESC LIMIT 30"""
                    ).fetchall()
                entries = [
                    {
                        "rank": i + 1,
                        "user_id": r["id"],
                        "full_name": r["full_name"],
                        "username": r["username"],
                        "avatar_id": r["avatar_id"],
                        "level": r["level"],
                        "xp": r["xp"],
                        "wpm": round(float(r["top_wpm"] or 0), 1),
                        "accuracy": round(float(r["avg_acc"] or 0), 1),
                        "runs": int(r["runs"] or 0),
                    }
                    for i, r in enumerate(rows)
                ]
                self._send_json(200, {"range": rng, "entries": entries})
                return

            if path.startswith("/api/races/") and path.count("/") == 3 and not path.endswith("/history"):
                room_id = path.split("/")[3]
                with RACE_LOCK:
                    room = LIVE_ROOMS.get(room_id)
                    if not room:
                        self._send_json(404, {"error": "Race room not found"})
                        return
                    if room["status"] == "countdown" and time.time() >= room["start_ts"]:
                        room["status"] = "racing"
                    simulate_bots_tick(room)
                    # Auto finish when all done
                    if room["status"] == "racing" and all(p.get("finished") for p in room["participants"].values()):
                        room["status"] = "finished"
                    snapshot = {
                        "id": room["id"],
                        "code": room["code"],
                        "race_type": room["race_type"],
                        "status": room["status"],
                        "passage": room["passage"],
                        "difficulty": room["difficulty"],
                        "start_ts": room.get("start_ts"),
                        "server_time": time.time(),
                        "participants": sorted(
                            room["participants"].values(),
                            key=lambda p: (p.get("placement") or 999, -p.get("progress", 0), -p.get("wpm", 0)),
                        ),
                    }
                self._send_json(200, snapshot)
                return

            # All routes below require auth
            user = self._current_user(conn)
            if not user:
                self._send_json(401, {"error": "Authentication required"})
                return
            uid = user["id"]

            if path == "/api/attempts":
                mode = (query.get("mode") or [""])[0]
                diff = (query.get("difficulty") or [""])[0]
                search = (query.get("q") or [""])[0].lower()
                limit = min(200, int((query.get("limit") or ["50"])[0]))
                sql = "SELECT * FROM typing_attempts WHERE user_id = ?"
                params: list = [uid]
                if mode:
                    sql += " AND mode = ?"
                    params.append(mode)
                if diff:
                    sql += " AND difficulty = ?"
                    params.append(diff)
                sql += " ORDER BY created_at DESC LIMIT ?"
                params.append(limit)
                rows = conn.execute(sql, params).fetchall()
                items = []
                for r in rows:
                    if search and search not in (r["mode"] + " " + r["difficulty"] + " " + (r["passage_title"] or "")).lower():
                        continue
                    items.append({
                        "id": r["id"],
                        "mode": r["mode"],
                        "difficulty": r["difficulty"],
                        "duration_sec": r["duration_sec"],
                        "gross_wpm": round(float(r["gross_wpm"]), 1),
                        "net_wpm": round(float(r["net_wpm"]), 1),
                        "accuracy": round(float(r["accuracy"]), 1),
                        "consistency": round(float(r["consistency"]), 1),
                        "longest_streak": r["longest_streak"],
                        "correct_chars": r["correct_chars"],
                        "incorrect_chars": r["incorrect_chars"],
                        "total_errors": r["total_errors"],
                        "key_errors": json.loads(r["key_errors"] or "{}"),
                        "confused_pairs": json.loads(r["confused_pairs"] or "{}"),
                        "weak_bigrams": json.loads(r["weak_bigrams"] or "{}"),
                        "passage_title": r["passage_title"],
                        "created_at": r["created_at"],
                    })
                self._send_json(200, {"attempts": items})
                return

            if path.startswith("/api/attempts/"):
                aid = path.split("/")[3]
                r = conn.execute("SELECT * FROM typing_attempts WHERE id = ? AND user_id = ?", (aid, uid)).fetchone()
                if not r:
                    self._send_json(404, {"error": "Attempt not found"})
                    return
                self._send_json(200, {
                    "id": r["id"],
                    "mode": r["mode"],
                    "difficulty": r["difficulty"],
                    "duration_sec": r["duration_sec"],
                    "gross_wpm": round(float(r["gross_wpm"]), 1),
                    "net_wpm": round(float(r["net_wpm"]), 1),
                    "accuracy": round(float(r["accuracy"]), 1),
                    "consistency": round(float(r["consistency"]), 1),
                    "longest_streak": r["longest_streak"],
                    "correct_chars": r["correct_chars"],
                    "incorrect_chars": r["incorrect_chars"],
                    "total_errors": r["total_errors"],
                    "key_errors": json.loads(r["key_errors"] or "{}"),
                    "confused_pairs": json.loads(r["confused_pairs"] or "{}"),
                    "weak_bigrams": json.loads(r["weak_bigrams"] or "{}"),
                    "passage_title": r["passage_title"],
                    "created_at": r["created_at"],
                })
                return

            if path == "/api/analytics":
                self._send_json(200, build_analytics_payload(conn, uid))
                return

            if path == "/api/achievements":
                unlocked = conn.execute(
                    "SELECT badge_key, unlocked_at FROM user_achievements WHERE user_id = ?", (uid,)
                ).fetchall()
                umap = {r["badge_key"]: r["unlocked_at"] for r in unlocked}
                badges = [{**b, "unlocked": b["key"] in umap, "unlocked_at": umap.get(b["key"])} for b in BADGE_DEFINITIONS]
                self._send_json(200, {"badges": badges})
                return

            if path == "/api/races/history":
                rows = conn.execute(
                    "SELECT * FROM race_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30", (uid,)
                ).fetchall()
                self._send_json(200, {
                    "races": [
                        {
                            "id": r["id"],
                            "room_id": r["room_id"],
                            "race_type": r["race_type"],
                            "placement": r["placement"],
                            "wpm": round(float(r["wpm"]), 1),
                            "accuracy": round(float(r["accuracy"]), 1),
                            "opponents": json.loads(r["opponents"] or "[]"),
                            "created_at": r["created_at"],
                        }
                        for r in rows
                    ]
                })
                return

            if path == "/api/users/search":
                qstr = (query.get("q") or [""])[0].strip().lower()
                if not qstr:
                    rows = conn.execute(
                        """SELECT * FROM users WHERE id != ?
                           AND id NOT IN (SELECT addressee_id FROM friendships WHERE requester_id = ? AND status = 'blocked')
                           AND id NOT IN (SELECT requester_id FROM friendships WHERE addressee_id = ? AND status = 'blocked')
                           ORDER BY best_wpm DESC LIMIT 15""",
                        (uid, uid, uid),
                    ).fetchall()
                else:
                    like = f"%{qstr}%"
                    rows = conn.execute(
                        """SELECT * FROM users WHERE id != ? AND (lower(username) LIKE ? OR lower(full_name) LIKE ?)
                           AND id NOT IN (SELECT addressee_id FROM friendships WHERE requester_id = ? AND status = 'blocked')
                           AND id NOT IN (SELECT requester_id FROM friendships WHERE addressee_id = ? AND status = 'blocked')
                           ORDER BY best_wpm DESC LIMIT 20""",
                        (uid, like, like, uid, uid),
                    ).fetchall()
                self._send_json(200, {"users": [serialize_user(r) for r in rows]})
                return

            if path == "/api/friends":
                rows = conn.execute(
                    """SELECT f.id AS fid, f.requester_id, f.addressee_id, f.status, f.created_at,
                              u.id AS uid, u.full_name, u.username, u.avatar_id, u.level, u.xp, u.best_wpm, u.best_accuracy
                       FROM friendships f
                       JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
                       WHERE f.requester_id = ? OR f.addressee_id = ?
                       ORDER BY f.created_at DESC""",
                    (uid, uid, uid),
                ).fetchall()
                friends, incoming, outgoing, blocked = [], [], [], []
                for r in rows:
                    peer = {
                        "friendship_id": r["fid"],
                        "id": r["uid"],
                        "full_name": r["full_name"],
                        "username": r["username"],
                        "avatar_id": r["avatar_id"],
                        "level": r["level"],
                        "best_wpm": round(float(r["best_wpm"]), 1),
                        "best_accuracy": round(float(r["best_accuracy"]), 1),
                    }
                    if r["status"] == "accepted":
                        unread = conn.execute(
                            "SELECT COUNT(*) FROM messages WHERE sender_id = ? AND receiver_id = ? AND is_read = 0",
                            (r["uid"], uid),
                        ).fetchone()[0]
                        peer["unread_messages"] = unread
                        friends.append(peer)
                    elif r["status"] == "pending":
                        if r["addressee_id"] == uid:
                            incoming.append(peer)
                        else:
                            outgoing.append(peer)
                    elif r["status"] == "blocked" and r["requester_id"] == uid:
                        blocked.append(peer)
                self._send_json(200, {"friends": friends, "incoming": incoming, "outgoing": outgoing, "blocked": blocked})
                return

            if path == "/api/messages":
                peer_id = (query.get("peer_id") or [""])[0]
                if not peer_id:
                    self._send_json(400, {"error": "peer_id required"})
                    return
                msgs = conn.execute(
                    """SELECT * FROM messages
                       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
                       ORDER BY created_at ASC LIMIT 120""",
                    (uid, peer_id, peer_id, uid),
                ).fetchall()
                with conn:
                    conn.execute(
                        "UPDATE messages SET is_read = 1 WHERE sender_id = ? AND receiver_id = ? AND is_read = 0",
                        (peer_id, uid),
                    )
                self._send_json(200, {
                    "messages": [
                        {
                            "id": m["id"],
                            "sender_id": m["sender_id"],
                            "receiver_id": m["receiver_id"],
                            "content": m["content"],
                            "created_at": m["created_at"],
                        }
                        for m in msgs
                    ]
                })
                return

            if path == "/api/notifications":
                rows = conn.execute(
                    "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30", (uid,)
                ).fetchall()
                self._send_json(200, {
                    "notifications": [
                        {
                            "id": r["id"],
                            "type": r["type"],
                            "payload": json.loads(r["payload"] or "{}"),
                            "is_read": bool(r["is_read"]),
                            "created_at": r["created_at"],
                        }
                        for r in rows
                    ]
                })
                return

            self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    def _handle_api_post(self, path: str) -> None:
        body = self._read_json()
        conn = get_db()
        try:
            if path == "/api/auth/signup":
                full_name = str(body.get("full_name", "")).strip()
                username = str(body.get("username", "")).strip()
                email = str(body.get("email", "")).strip().lower()
                password = str(body.get("password", ""))

                if len(full_name) < 2:
                    self._send_json(400, {"error": "Full name must be at least 2 characters."})
                    return
                if not re.match(r"^[a-zA-Z0-9_]{3,20}$", username):
                    self._send_json(400, {"error": "Username must be 3-20 characters (letters, numbers, underscores)."})
                    return
                if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
                    self._send_json(400, {"error": "Please enter a valid email address."})
                    return
                if len(password) < 8:
                    self._send_json(400, {"error": "Password must be at least 8 characters."})
                    return

                dup_u = conn.execute("SELECT 1 FROM users WHERE lower(username) = lower(?)", (username,)).fetchone()
                if dup_u:
                    self._send_json(409, {"error": "That username is already taken."})
                    return
                dup_e = conn.execute("SELECT 1 FROM users WHERE lower(email) = lower(?)", (email,)).fetchone()
                if dup_e:
                    self._send_json(409, {"error": "An account with this email already exists."})
                    return

                uid = str(uuid.uuid4())
                phash, salt = hash_password(password)
                verify_token = secrets.token_urlsafe(16)
                expires = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
                token = sign_session_token(
                    {"id": uid, "username": username, "full_name": full_name, "email": email, "avatar_id": "cyan-diamond"},
                    expires,
                )

                with conn:
                    conn.execute(
                        """INSERT INTO users (id, full_name, username, email, password_hash, salt, email_verified, verify_token, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)""",
                        (uid, full_name, username, email, phash, salt, verify_token, utc_now_iso()),
                    )
                    conn.execute(
                        "INSERT INTO sessions (token, user_id, remember_me, expires_at, created_at) VALUES (?, ?, 1, ?, ?)",
                        (token, uid, expires, utc_now_iso()),
                    )
                    create_notification(
                        conn, uid, "welcome",
                        {"message": f"Welcome to KEYFLOW, {full_name}! Complete your first test to map your keyboard heatmap."}
                    )

                user = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                cookie_hdr = f"keyflow_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"
                self._send_json(
                    201,
                    {"user": serialize_user(user, include_private=True), "token": token, "verify_token": verify_token},
                    [("Set-Cookie", cookie_hdr)],
                )
                return

            if path == "/api/auth/login":
                identifier = str(body.get("identifier", "")).strip()
                password = str(body.get("password", ""))
                remember = bool(body.get("remember_me", True))
                if not identifier or not password:
                    self._send_json(400, {"error": "Please enter your email/username and password."})
                    return

                user = conn.execute(
                    "SELECT * FROM users WHERE lower(email) = lower(?) OR lower(username) = lower(?)",
                    (identifier, identifier),
                ).fetchone()
                if not user or not verify_password(password, user["password_hash"], user["salt"]):
                    self._send_json(401, {"error": "Invalid credentials. Check your email/username and password."})
                    return

                days = 30 if remember else 1
                expires = (datetime.now(timezone.utc) + timedelta(days=days)).isoformat()
                token = sign_session_token(user, expires)
                with conn:
                    conn.execute(
                        "INSERT INTO sessions (token, user_id, remember_me, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
                        (token, user["id"], 1 if remember else 0, expires, utc_now_iso()),
                    )
                max_age = f"; Max-Age={days * 86400}" if remember else ""
                cookie_hdr = f"keyflow_session={token}; Path=/; HttpOnly; SameSite=Lax{max_age}"
                self._send_json(
                    200,
                    {"user": serialize_user(user, include_private=True), "token": token},
                    [("Set-Cookie", cookie_hdr)],
                )
                return

            if path == "/api/auth/google":
                # Instant Google OAuth demo / bridge login for local testing
                email = str(body.get("email", "google.typist@keyflow.dev")).strip().lower()
                full_name = str(body.get("full_name", "Google Typist")).strip()
                user = conn.execute("SELECT * FROM users WHERE lower(email) = ?", (email,)).fetchone()
                if not user:
                    uid = str(uuid.uuid4())
                    uname = "g_" + re.sub(r"[^a-zA-Z0-9_]", "", email.split("@")[0])[:12]
                    if conn.execute("SELECT 1 FROM users WHERE lower(username)=lower(?)", (uname,)).fetchone():
                        uname = uname + "_" + secrets.token_hex(2)
                    phash, salt = hash_password(secrets.token_hex(16))
                    with conn:
                        conn.execute(
                            """INSERT INTO users (id, full_name, username, email, password_hash, salt, email_verified, avatar_id, created_at)
                               VALUES (?, ?, ?, ?, ?, ?, 1, 'pulse-bolt', ?)""",
                            (uid, full_name, uname, email, phash, salt, utc_now_iso()),
                        )
                    user = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()

                expires = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
                token = sign_session_token(user, expires)
                with conn:
                    conn.execute(
                        "INSERT INTO sessions (token, user_id, remember_me, expires_at, created_at) VALUES (?, ?, 1, ?, ?)",
                        (token, user["id"], expires, utc_now_iso()),
                    )
                cookie_hdr = f"keyflow_session={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"
                self._send_json(200, {"user": serialize_user(user, include_private=True), "token": token}, [("Set-Cookie", cookie_hdr)])
                return

            if path == "/api/auth/logout":
                token = self._get_session_token()
                if token:
                    with conn:
                        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                self._send_json(200, {"ok": True}, [("Set-Cookie", "keyflow_session=; Path=/; HttpOnly; Max-Age=0")])
                return

            if path == "/api/auth/forgot-password":
                email = str(body.get("email", "")).strip().lower()
                user = conn.execute("SELECT * FROM users WHERE lower(email) = ?", (email,)).fetchone()
                if not user:
                    self._send_json(200, {"ok": True, "message": "If an account exists for that email, a reset token has been generated."})
                    return
                rtoken = secrets.token_urlsafe(12)
                rexpires = (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat()
                with conn:
                    conn.execute("UPDATE users SET reset_token=?, reset_expires=? WHERE id=?", (rtoken, rexpires, user["id"]))
                self._send_json(200, {
                    "ok": True,
                    "message": "Reset token generated! Use it below to set a new password.",
                    "demo_reset_token": rtoken,
                })
                return

            if path == "/api/auth/reset-password":
                rtoken = str(body.get("token", "")).strip()
                new_pw = str(body.get("new_password", ""))
                if len(new_pw) < 8:
                    self._send_json(400, {"error": "Password must be at least 8 characters."})
                    return
                user = conn.execute("SELECT * FROM users WHERE reset_token = ?", (rtoken,)).fetchone()
                if not user or not user["reset_expires"] or user["reset_expires"] < utc_now_iso():
                    self._send_json(400, {"error": "Invalid or expired reset token."})
                    return
                phash, salt = hash_password(new_pw)
                with conn:
                    conn.execute(
                        "UPDATE users SET password_hash=?, salt=?, reset_token=NULL, reset_expires=NULL WHERE id=?",
                        (phash, salt, user["id"]),
                    )
                self._send_json(200, {"ok": True, "message": "Password reset successful. You can now sign in."})
                return

            # Authenticated POST routes
            user = self._current_user(conn)
            if not user:
                self._send_json(401, {"error": "Authentication required"})
                return
            uid = user["id"]

            if path == "/api/auth/change-password":
                curr_pw = str(body.get("current_password", ""))
                new_pw = str(body.get("new_password", ""))
                if not verify_password(curr_pw, user["password_hash"], user["salt"]):
                    self._send_json(400, {"error": "Current password is incorrect."})
                    return
                if len(new_pw) < 8:
                    self._send_json(400, {"error": "New password must be at least 8 characters."})
                    return
                phash, salt = hash_password(new_pw)
                with conn:
                    conn.execute("UPDATE users SET password_hash=?, salt=? WHERE id=?", (phash, salt, uid))
                self._send_json(200, {"ok": True})
                return

            if path == "/api/attempts":
                with conn:
                    res = record_attempt(conn, uid, body)
                self._send_json(201, res)
                return

            if path == "/api/guest/migrate":
                attempts = body.get("attempts") or []
                migrated = 0
                last_res = None
                with conn:
                    for att in attempts[:50]:
                        last_res = record_attempt(conn, uid, att)
                        migrated += 1
                self._send_json(200, {"migrated": migrated, "user": last_res["user"] if last_res else serialize_user(user, True)})
                return

            if path == "/api/races/create":
                race_type = str(body.get("race_type", "private"))
                difficulty = str(body.get("difficulty", "medium"))
                add_bots = bool(body.get("bot_backfill", race_type == "bot"))
                room_id = str(uuid.uuid4())
                code = make_room_code()
                passage = random.choice(RACE_PASSAGES)
                participants = {
                    uid: {
                        "id": uid,
                        "name": user["username"],
                        "avatar_id": user["avatar_id"],
                        "is_bot": False,
                        "progress": 0.0,
                        "wpm": 0.0,
                        "accuracy": 100.0,
                        "finished": False,
                        "placement": None,
                    }
                }
                if add_bots:
                    bot_profiles = {
                        "easy": [("ByteBot", 34), ("EchoBot", 39)],
                        "medium": [("PulseBot", 58), ("VectorBot", 64)],
                        "hard": [("VortexBot", 82), ("NovaBot", 89)],
                        "expert": [("HyperBot", 108), ("ApexBot", 118)],
                    }.get(difficulty, [("PulseBot", 58), ("VectorBot", 64)])
                    for idx, (bname, bwpm) in enumerate(bot_profiles):
                        bid = f"bot_{idx}_{room_id[:6]}"
                        participants[bid] = {
                            "id": bid,
                            "name": bname,
                            "avatar_id": "cyber-shield",
                            "is_bot": True,
                            "bot_wpm": bwpm,
                            "bot_acc": round(94.5 + idx * 1.4, 1),
                            "progress": 0.0,
                            "wpm": 0.0,
                            "accuracy": 100.0,
                            "finished": False,
                            "placement": None,
                        }
                status = "countdown" if (race_type == "bot" or add_bots) else "waiting"
                start_ts = time.time() + 3.0 if status == "countdown" else None
                with RACE_LOCK:
                    LIVE_ROOMS[room_id] = {
                        "id": room_id,
                        "code": code,
                        "race_type": race_type,
                        "difficulty": difficulty,
                        "status": status,
                        "passage": passage,
                        "host_id": uid,
                        "start_ts": start_ts,
                        "participants": participants,
                        "created_at": time.time(),
                    }
                self._send_json(201, {"room_id": room_id, "code": code})
                return

            if path == "/api/races/matchmake":
                difficulty = str(body.get("difficulty", "medium"))
                backfill = bool(body.get("bot_backfill", True))
                found_room = None
                with RACE_LOCK:
                    # Look for waiting global room (skip if blocked by host)
                    for rm in LIVE_ROOMS.values():
                        if rm["race_type"] == "global" and rm["status"] in ("waiting", "countdown") and len(rm["participants"]) < 4:
                            if uid not in rm["participants"]:
                                found_room = rm
                                break
                    if found_room:
                        found_room["participants"][uid] = {
                            "id": uid,
                            "name": user["username"],
                            "avatar_id": user["avatar_id"],
                            "is_bot": False,
                            "progress": 0.0,
                            "wpm": 0.0,
                            "accuracy": 100.0,
                            "finished": False,
                            "placement": None,
                        }
                        if found_room["status"] == "waiting":
                            found_room["status"] = "countdown"
                            found_room["start_ts"] = time.time() + 3.0
                        room_id = found_room["id"]
                        code = found_room["code"]
                if found_room:
                    self._send_json(200, {"room_id": room_id, "code": code, "joined": True})
                    return

                # Create new global room with optional bot backfill
                room_id = str(uuid.uuid4())
                code = make_room_code()
                participants = {
                    uid: {
                        "id": uid,
                        "name": user["username"],
                        "avatar_id": user["avatar_id"],
                        "is_bot": False,
                        "progress": 0.0,
                        "wpm": 0.0,
                        "accuracy": 100.0,
                        "finished": False,
                        "placement": None,
                    }
                }
                if backfill:
                    for idx, (bname, bwpm) in enumerate([("CyanRunner", 62), ("KinetiBot", 76)]):
                        bid = f"bot_{idx}_{room_id[:6]}"
                        participants[bid] = {
                            "id": bid,
                            "name": bname,
                            "avatar_id": "neon-wave",
                            "is_bot": True,
                            "bot_wpm": bwpm,
                            "bot_acc": 96.4,
                            "progress": 0.0,
                            "wpm": 0.0,
                            "accuracy": 100.0,
                            "finished": False,
                            "placement": None,
                        }
                with RACE_LOCK:
                    LIVE_ROOMS[room_id] = {
                        "id": room_id,
                        "code": code,
                        "race_type": "global",
                        "difficulty": difficulty,
                        "status": "countdown" if backfill else "waiting",
                        "passage": random.choice(RACE_PASSAGES),
                        "host_id": uid,
                        "start_ts": time.time() + 3.5 if backfill else None,
                        "participants": participants,
                        "created_at": time.time(),
                    }
                self._send_json(201, {"room_id": room_id, "code": code, "joined": False})
                return

            if path == "/api/races/join":
                code = str(body.get("code", "")).strip().upper()
                with RACE_LOCK:
                    rm = next((r for r in LIVE_ROOMS.values() if r["code"] == code), None)
                    if not rm:
                        self._send_json(404, {"error": "No race room found with that code."})
                        return
                    rm["participants"][uid] = {
                        "id": uid,
                        "name": user["username"],
                        "avatar_id": user["avatar_id"],
                        "is_bot": False,
                        "progress": 0.0,
                        "wpm": 0.0,
                        "accuracy": 100.0,
                        "finished": False,
                        "placement": None,
                    }
                    if rm["status"] == "waiting":
                        rm["status"] = "countdown"
                        rm["start_ts"] = time.time() + 3.0
                self._send_json(200, {"room_id": rm["id"], "code": rm["code"]})
                return

            if path.startswith("/api/races/") and path.endswith("/start"):
                room_id = path.split("/")[3]
                with RACE_LOCK:
                    rm = LIVE_ROOMS.get(room_id)
                    if not rm:
                        self._send_json(404, {"error": "Room not found"})
                        return
                    rm["status"] = "countdown"
                    rm["start_ts"] = time.time() + 3.0
                self._send_json(200, {"ok": True})
                return

            if path.startswith("/api/races/") and path.endswith("/progress"):
                room_id = path.split("/")[3]
                with RACE_LOCK:
                    rm = LIVE_ROOMS.get(room_id)
                    if not rm or uid not in rm["participants"]:
                        self._send_json(404, {"error": "Room participant not found"})
                        return
                    p = rm["participants"][uid]
                    p["progress"] = min(100.0, max(0.0, float(body.get("progress", p["progress"]))))
                    p["wpm"] = round(float(body.get("wpm", p["wpm"])), 1)
                    p["accuracy"] = round(float(body.get("accuracy", p["accuracy"])), 1)
                    if body.get("finished") and not p["finished"]:
                        p["finished"] = True
                        p["progress"] = 100.0
                        done_count = sum(1 for x in rm["participants"].values() if x.get("finished"))
                        p["placement"] = done_count
                self._send_json(200, {"ok": True})
                return

            if path == "/api/races/history":
                room_id = str(body.get("room_id", "solo"))
                race_type = str(body.get("race_type", "bot"))
                placement = int(body.get("placement", 1))
                wpm = float(body.get("wpm", 0))
                accuracy = float(body.get("accuracy", 0))
                opponents = body.get("opponents") or []
                with conn:
                    conn.execute(
                        """INSERT INTO race_history (id, room_id, race_type, user_id, placement, wpm, accuracy, opponents, created_at)
                           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                        (str(uuid.uuid4()), room_id, race_type, uid, placement, round(wpm, 1), round(accuracy, 1), json.dumps(opponents), utc_now_iso()),
                    )
                    newly = []
                    if placement == 1:
                        award_badge(conn, uid, "race_champion", newly)
                self._send_json(201, {"ok": True})
                return

            if path == "/api/friends/request":
                target_id = str(body.get("target_user_id", ""))
                if not target_id or target_id == uid:
                    self._send_json(400, {"error": "Invalid target user."})
                    return
                target = conn.execute("SELECT * FROM users WHERE id = ?", (target_id,)).fetchone()
                if not target:
                    self._send_json(404, {"error": "User not found."})
                    return
                priv = json.loads(target["privacy_settings"] or "{}")
                if not priv.get("allow_friend_requests", True):
                    self._send_json(403, {"error": "This user has disabled incoming friend requests."})
                    return
                existing = conn.execute(
                    """SELECT * FROM friendships
                       WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)""",
                    (uid, target_id, target_id, uid),
                ).fetchone()
                if existing:
                    if existing["status"] == "blocked":
                        self._send_json(403, {"error": "Unable to send friend request."})
                        return
                    self._send_json(409, {"error": f"Friendship already {existing['status']}."})
                    return
                fid = str(uuid.uuid4())
                with conn:
                    conn.execute(
                        "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
                        (fid, uid, target_id, utc_now_iso()),
                    )
                    create_notification(conn, target_id, "friend_request", {
                        "friendship_id": fid,
                        "from_id": uid,
                        "from_username": user["username"],
                    })
                self._send_json(201, {"friendship_id": fid})
                return

            if path == "/api/friends/respond":
                fid = str(body.get("friendship_id", ""))
                action = str(body.get("action", ""))
                row = conn.execute("SELECT * FROM friendships WHERE id = ? AND addressee_id = ?", (fid, uid)).fetchone()
                if not row:
                    self._send_json(404, {"error": "Friend request not found."})
                    return
                with conn:
                    if action == "accept":
                        conn.execute("UPDATE friendships SET status = 'accepted' WHERE id = ?", (fid,))
                        create_notification(conn, row["requester_id"], "friend_accepted", {
                            "by_id": uid, "by_username": user["username"]
                        })
                        newly = []
                        award_badge(conn, uid, "social_spark", newly)
                        award_badge(conn, row["requester_id"], "social_spark", newly)
                    else:
                        conn.execute("DELETE FROM friendships WHERE id = ?", (fid,))
                self._send_json(200, {"ok": True})
                return

            if path == "/api/friends/block":
                target_id = str(body.get("target_user_id", ""))
                if not target_id or target_id == uid:
                    self._send_json(400, {"error": "Invalid user."})
                    return
                with conn:
                    conn.execute(
                        "DELETE FROM friendships WHERE (requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?)",
                        (uid, target_id, target_id, uid),
                    )
                    conn.execute(
                        "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES (?, ?, ?, 'blocked', ?)",
                        (str(uuid.uuid4()), uid, target_id, utc_now_iso()),
                    )
                self._send_json(200, {"ok": True})
                return

            if path == "/api/friends/unblock":
                target_id = str(body.get("target_user_id", ""))
                with conn:
                    conn.execute(
                        "DELETE FROM friendships WHERE requester_id=? AND addressee_id=? AND status='blocked'",
                        (uid, target_id),
                    )
                self._send_json(200, {"ok": True})
                return

            if path == "/api/friends/challenge":
                friend_id = str(body.get("friend_id", ""))
                room_id = str(body.get("room_id", ""))
                code = str(body.get("code", ""))
                with conn:
                    create_notification(conn, friend_id, "race_invite", {
                        "from_id": uid,
                        "from_username": user["username"],
                        "room_id": room_id,
                        "code": code,
                    })
                self._send_json(200, {"ok": True})
                return

            if path == "/api/reports":
                reported_id = str(body.get("reported_id", ""))
                reason = str(body.get("reason", "")).strip()
                details = str(body.get("details", "")).strip()
                if not reported_id or not reason:
                    self._send_json(400, {"error": "Reported user and reason are required."})
                    return
                with conn:
                    conn.execute(
                        "INSERT INTO user_reports (id, reporter_id, reported_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                        (str(uuid.uuid4()), uid, reported_id, reason, details, utc_now_iso()),
                    )
                self._send_json(201, {"ok": True})
                return

            if path == "/api/messages":
                receiver_id = str(body.get("receiver_id", ""))
                content = str(body.get("content", "")).strip()
                if not receiver_id or not content:
                    self._send_json(400, {"error": "Message cannot be empty."})
                    return
                fr = conn.execute(
                    """SELECT status FROM friendships
                       WHERE ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))""",
                    (uid, receiver_id, receiver_id, uid),
                ).fetchone()
                if not fr or fr["status"] != "accepted":
                    self._send_json(403, {"error": "You can only chat with accepted friends."})
                    return
                mid = str(uuid.uuid4())
                now = utc_now_iso()
                with conn:
                    conn.execute(
                        "INSERT INTO messages (id, sender_id, receiver_id, content, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)",
                        (mid, uid, receiver_id, content[:1000], now),
                    )
                    create_notification(conn, receiver_id, "new_message", {
                        "from_id": uid,
                        "from_username": user["username"],
                        "preview": content[:80],
                    })
                msg_obj = {"id": mid, "sender_id": uid, "receiver_id": receiver_id, "content": content[:1000], "created_at": now}
                push_sse(receiver_id, "chat_message", msg_obj)
                self._send_json(201, msg_obj)
                return

            if path == "/api/notifications/read":
                nid = body.get("notification_id")
                with conn:
                    if nid:
                        conn.execute("UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?", (nid, uid))
                    else:
                        conn.execute("UPDATE notifications SET is_read = 1 WHERE user_id = ?", (uid,))
                self._send_json(200, {"ok": True})
                return

            self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()

    def _handle_api_put(self, path: str) -> None:
        body = self._read_json()
        conn = get_db()
        try:
            user = self._current_user(conn)
            if not user:
                self._send_json(401, {"error": "Authentication required"})
                return
            uid = user["id"]

            if path == "/api/profile":
                full_name = str(body.get("full_name", user["full_name"])).strip()
                username = str(body.get("username", user["username"])).strip()
                avatar_id = str(body.get("avatar_id", user["avatar_id"])).strip()
                privacy = body.get("privacy_settings")
                if len(full_name) < 2:
                    self._send_json(400, {"error": "Full name must be at least 2 characters."})
                    return
                if not re.match(r"^[a-zA-Z0-9_]{3,20}$", username):
                    self._send_json(400, {"error": "Username must be 3-20 alphanumeric/underscore characters."})
                    return
                dup = conn.execute("SELECT 1 FROM users WHERE lower(username)=lower(?) AND id != ?", (username, uid)).fetchone()
                if dup:
                    self._send_json(409, {"error": "That username is already taken."})
                    return
                priv_json = json.dumps(privacy) if isinstance(privacy, dict) else user["privacy_settings"]
                with conn:
                    conn.execute(
                        "UPDATE users SET full_name=?, username=?, avatar_id=?, privacy_settings=? WHERE id=?",
                        (full_name, username, avatar_id, priv_json, uid),
                    )
                updated = conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone()
                self._send_json(200, {"user": serialize_user(updated, include_private=True)})
                return

            self._send_json(404, {"error": "Endpoint not found"})
        finally:
            conn.close()


class KeyflowServer(ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True


def main() -> None:
    init_db()
    server = KeyflowServer(("0.0.0.0", PORT), KeyflowHandler)
    print(f"KEYFLOW server running at http://localhost:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down KEYFLOW server.")
        server.shutdown()


if __name__ == "__main__":
    main()
