#!/usr/bin/env python3
"""
Clinical OS wiring poster — A2 landscape @ 300 DPI (7016×4961).

Panels hold SEND/BACK text inside their boxes.
Pipes are clean arrows (no mid-line text fighting for space).
Stores list WRITE/BACK inside their boxes.
Titles use ink-bottom + print gaps; API routes stay a compact column.

python scripts/generate-architecture-poster.py
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "posters" / "clinical-os-data-flow-map.png"

DPI = 300
# A2 landscape @ 300 DPI — larger than A3 so cards keep padding
W, H = 7016, 4961
M = 64

BG = (248, 249, 246)
INK = (22, 28, 24)
MUTED = (90, 100, 94)
RULE = (188, 194, 186)
WHITE = (255, 255, 255)
API = (20, 66, 56)
PG = (10, 80, 105)
LOC = (115, 60, 22)
COLS = {
    "STORE": (8, 90, 66),
    "ASSIST": (24, 72, 124),
    "DOC": (12, 98, 48),
    "PAT": (8, 108, 96),
    "PHA": (145, 52, 16),
    "ADM": (68, 50, 40),
}


def px(pt: float) -> int:
    return max(11, int(round(pt * DPI / 72)))


def F(pt: float, bold: bool = False):
    path = r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf"
    return ImageFont.truetype(path, px(pt))


def Mono(pt: float):
    return ImageFont.truetype(r"C:\Windows\Fonts\consola.ttf", px(pt))


def rr(d, box, fill, outline=None, w=2, r=10):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=w)


def text(d, xy, msg, f, fill=INK, anchor="lt"):
    d.text(xy, msg, font=f, fill=fill, anchor=anchor)


def th(d, msg, f, anchor: str = "lt") -> int:
    b = d.textbbox((0, 0), msg or "Ay", font=f, anchor=anchor)
    return b[3] - b[1]


def ink_bottom(d, xy, msg, f, anchor: str = "lt") -> int:
    """Y of the lowest ink pixel for text drawn at xy (matching anchor)."""
    return d.textbbox(xy, msg or "Ay", font=f, anchor=anchor)[3]


def line_lead(d, f) -> int:
    """Comfortable print leading for body lines (no collisions)."""
    return max(int(f.size * 1.28), th(d, "Ay", f) + 8)


def tw(d, msg, f) -> int:
    return int(d.textlength(msg or "", font=f))


def wrap_lines(d, msg, f, max_w) -> list[str]:
    words = (msg or "").split()
    if not words:
        return [""]
    lines, cur = [], ""
    for w in words:
        trial = (cur + " " + w).strip()
        if d.textlength(trial, font=f) <= max_w:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            while d.textlength(w, font=f) > max_w and len(w) > 4:
                cut = len(w)
                while cut > 4 and d.textlength(w[:cut] + "…", font=f) > max_w:
                    cut -= 1
                lines.append(w[:cut] + "…")
                w = w[cut:]
            cur = w
    if cur:
        lines.append(cur)
    return lines


def draw_wrap(d, x, y, msg, f, fill, max_w, max_h=None) -> int:
    lead = line_lead(d, f)
    used = 0
    for line in wrap_lines(d, msg, f, max_w):
        if max_h is not None and used + lead > max_h:
            break
        text(d, (x, y + used), line, f, fill)
        used += lead
    return used


def measure_wrap(d, msg, f, max_w) -> int:
    lead = line_lead(d, f)
    return max(lead, len(wrap_lines(d, msg, f, max_w)) * lead)


def arrow(d, tip, color, size=16):
    x, y = tip
    d.polygon([(x, y), (x - size, y - 7), (x - size, y + 7)], fill=color)


def clean_pipe(d, x0, y, x1, color, lw=4):
    d.line((x0, y, x1, y), fill=color, width=lw)
    arrow(d, (x1, y), color)


def main():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # ---- Header (title then clear gap, then subtitle) ----
    y = M
    ft_hero = F(24, True)
    ft_sub = F(13)
    hero = "Clinical OS — Wiring & behavior map"
    sub = "A2 landscape · Nest API : 3001 · SEND / BACK / NEED live inside each app card · clean arrows to the hub"
    text(d, (M, y), hero, ft_hero, (14, 84, 70))
    text(d, (W - M, y + 6), "v7 · 2026-12-09", F(12, True), MUTED, "rt")
    y = ink_bottom(d, (M, y), hero, ft_hero) + 36  # descenders clear of subtitle
    text(d, (M, y), sub, ft_sub, MUTED)
    y = ink_bottom(d, (M, y), sub, ft_sub) + 32

    howto = (
        "Left cards = apps. Green hub = Nest API (routes only — not a database). Right = Postgres or local/disk. "
        "Inside each app card: SEND = request, BACK = response, NEED = prerequisite. "
        "Dots ( · ) only separate list items. Trace chips at bottom = debug recipes."
    )
    ft_h = F(14, True)
    ft_hb = F(12)
    howto_title_gap = 16
    howto_pad = 16
    hh = (
        howto_pad
        + th(d, "How to read", ft_h)
        + howto_title_gap
        + measure_wrap(d, howto, ft_hb, W - 2 * M - 36)
        + howto_pad
    )
    rr(d, (M, y, W - M, y + hh), WHITE, RULE, 2, 12)
    text(d, (M + 18, y + howto_pad), "How to read", ft_h)
    draw_wrap(
        d,
        M + 18,
        ink_bottom(d, (M + 18, y + howto_pad), "How to read", ft_h) + howto_title_gap,
        howto,
        ft_hb,
        INK,
        W - 2 * M - 36,
    )
    y += hh + 44  # margin after How to read before the diagram

    # ---- Columns ----
    # Wide panels (text inside) · short pipe · wide API · short pipe · wide stores
    usable = W - 2 * M
    panel_w = int(usable * 0.40)
    api_w = int(usable * 0.18)
    store_w = int(usable * 0.30)
    rest = usable - panel_w - api_w - store_w
    pipe1 = max(70, rest // 2)
    pipe2 = max(70, rest - pipe1)

    L0 = M
    L1 = L0 + panel_w
    A0 = L1 + pipe1
    A1 = A0 + api_w
    S0 = A1 + pipe2
    S1 = W - M

    foot = 620
    wire_top = y
    wire_bot = H - M - foot

    panels = [
        (
            "STORE :5180",
            COLS["STORE"],
            "Public shop — plans, register clinic/staff, download. No medical chart.",
            [
                "register-clinic {clinicName, owner*, planId, password}",
                "register-staff {inviteCode, role, phone, password}",
                "GET /billing/plans · GET /releases/latest",
            ],
            ["clinic + PENDING · staff · plans[] · release URL"],
        ),
        (
            "ASSISTANT :5174",
            COLS["ASSIST"],
            "Front desk. JWT in cos.assistant.token. Writes go straight to Postgres.",
            [
                "login {phone, password|otp}",
                "POST /patients {name, phone?, age, sex?}",
                "POST/PATCH /queue {chamberId, patientId, fee, vitals, status}",
            ],
            ["JWT + user · patient{} · queue row", "NEED chamberId ← GET /chambers"],
        ),
        (
            "DOCTOR + DESKTOP",
            COLS["DOC"],
            "Prescribe. Online → Postgres. Offline → local outbox → POST /sync/push.",
            [
                "POST /prescriptions/sign {patientId, lines[]}",
                "GET /medicines/search · PUT /medicines/prefs",
                "POST /sync/push {ops[{type, payload}]}",
            ],
            ["Rx{shareToken, verifyCode, lines} · medicines[]", "NEED /queue · /patients/:id · /org/public"],
        ),
        (
            "PATIENT :5175",
            COLS["PAT"],
            "No login. Share-link token → signed Rx + PDF. Bad token → not found.",
            ["GET /prescriptions/share/:token"],
            ["signed Rx + lines + doctor + patient + chamber"],
        ),
        (
            "PHARMACY :5176",
            COLS["PHA"],
            "No login. Verify code → authenticity check (read-only).",
            ["GET /prescriptions/verify/:code"],
            ["{valid, status, lines, doctor, patient}"],
        ),
        (
            "ADMIN / SUPER :5173",
            COLS["ADM"],
            "Ops. Super also: plans, activate subs, releases, org / pharma controls.",
            [
                "CRUD users / chambers / library / medicine ranking",
                "PUT /org/controls · activate sub · /releases",
            ],
            [
                "users[] · chambers[] · medicines[] · org.controls · subs · releases · audit",
                "NEED /ops/summary · /auth/otp/logs · /sync/conflicts",
            ],
        ),
    ]

    n = len(panels)
    gap = 16
    ph = (wire_bot - wire_top - gap * (n - 1)) // n

    ft_title = F(13, True)
    ft_purp = F(10.5)
    ft_lab = F(10, True)
    ft_line = Mono(9.5)

    for i, (title, color, purpose, sends, backs) in enumerate(panels):
        y0 = wire_top + i * (ph + gap)
        y1 = y0 + ph
        rr(d, (L0, y0, L1, y1), WHITE, color, 2, 10)
        d.rectangle((L0, y0, L0 + 12, y1), fill=color)

        pad = 18
        inner = L1 - L0 - pad * 2 - 8
        split = L0 + pad + int(inner * 0.55)
        send_w = split - (L0 + pad) - 12
        back_w = L1 - pad - split - 10

        # Top-aligned: title → margin → purpose → margin → SEND/BACK (no stuck lines)
        ty = y0 + 16
        text(d, (L0 + pad, ty), title, ft_title)
        ty = ink_bottom(d, (L0 + pad, ty), title, ft_title) + 26  # e.g. STORE :5180 → purpose
        ty += draw_wrap(d, L0 + pad, ty, purpose, ft_purp, MUTED, inner) + 16

        text(d, (L0 + pad, ty), "SEND", ft_lab, color)
        text(d, (split, ty), "BACK / NEED", ft_lab, MUTED)
        ty = ink_bottom(d, (L0 + pad, ty), "SEND", ft_lab) + 10

        sy, by = ty, ty
        limit = y1 - 14
        for msg in sends:
            if sy >= limit:
                break
            sy += draw_wrap(d, L0 + pad, sy, "• " + msg, ft_line, color, send_w, max_h=limit - sy) + 4
        for msg in backs:
            if by >= limit:
                break
            by += draw_wrap(d, split, by, "• " + msg, ft_line, INK, back_w, max_h=limit - by) + 4

        cy = (y0 + y1) // 2
        clean_pipe(d, L1 + 8, cy, A0 - 8, color, lw=4)

    # ---- API: one-line title, margin, para, then compact route column ----
    rr(d, (A0, wire_top, A1, wire_bot), API, None, 0, 12)
    cx = (A0 + A1) // 2
    api_pad = 18
    api_inner = A1 - A0 - 2 * api_pad
    ay = wire_top + 18
    api_title = "NEST API : 3001"
    ft_api = F(14, True)
    text(d, (cx, ay), api_title, ft_api, WHITE, "mt")
    ay = ink_bottom(d, (cx, ay), api_title, ft_api, "mt") + 26  # margin before paragraph
    ay += draw_wrap(
        d,
        A0 + api_pad,
        ay,
        "Routes only — not a database. Auth + RBAC. Reads or writes Postgres or disk. Returns JSON.",
        F(10),
        (210, 230, 220),
        api_inner,
    ) + 18

    routes = [
        "/auth", "/users", "/chambers", "/patients", "/queue", "/prescriptions",
        "/medicines", "/sync", "/billing", "/releases", "/org", "/library",
        "/helper", "/ops", "/audit",
    ]
    route_pt = 11.0
    rf = Mono(route_pt)
    while any(tw(d, r, rf) > api_inner for r in routes) and route_pt > 9:
        route_pt -= 0.5
        rf = Mono(route_pt)

    # Compact column — readable stack, do not stretch into empty hub height
    route_gap = 6
    for rname in routes:
        text(d, (cx, ay), rname, rf, WHITE, "mt")
        ay = ink_bottom(d, (cx, ay), rname, rf, "mt") + route_gap

    # ---- Stores ----
    mid = (wire_top + wire_bot) // 2
    store_inner = S1 - S0 - 32
    ban_h = th(d, "POSTGRESQL · clinicalos", F(13, True)) + 18

    rr(d, (S0, wire_top, S1, mid - 8), WHITE, PG, 2, 10)
    d.rectangle((S0, wire_top, S1, wire_top + ban_h), fill=PG)
    text(d, (S0 + 16, wire_top + ban_h // 2), "POSTGRESQL · clinicalos", F(13, True), WHITE, "lm")
    ty = wire_top + ban_h + 14
    ty += draw_wrap(d, S0 + 16, ty, "Shared truth. Apps never talk to tables directly.", F(11), MUTED, store_inner) + 14

    pg_sections = [
        ("Identity", "users · clinics · subscriptions · chambers"),
        ("Clinic day", "patients · queue_items · prescriptions · medication_lines"),
        ("Drugs", "medicines · doctor_medicine_prefs"),
        ("Platform", "org_settings · library_items · helper_messages · audit_logs"),
        ("Ops", "sync_conflict_cases · otp_delivery_logs · desktop_releases"),
        ("WRITE → BACK", "patients/queue → ids/serial · Rx+lines+tokens → full Rx{} · Admin CRUD → rows"),
    ]
    for hdg, body in pg_sections:
        if ty >= mid - 24:
            break
        ft_hdg = F(11, True)
        text(d, (S0 + 16, ty), hdg, ft_hdg, PG)
        ty = ink_bottom(d, (S0 + 16, ty), hdg, ft_hdg) + 10  # clear gap after section heading
        ty += draw_wrap(d, S0 + 16, ty, body, Mono(10), INK, store_inner, max_h=mid - 16 - ty) + 14

    # pipes API → stores (short labels only — detail is inside store cards)
    for yy, color in [
        (wire_top + int((mid - wire_top) * 0.25), PG),
        (wire_top + int((mid - wire_top) * 0.55), PG),
        (wire_top + int((mid - wire_top) * 0.80), PG),
    ]:
        clean_pipe(d, A1 + 8, yy, S0 - 8, color, lw=3)

    rr(d, (S0, mid + 8, S1, wire_bot), WHITE, LOC, 2, 10)
    d.rectangle((S0, mid + 8, S1, mid + 8 + ban_h), fill=LOC)
    text(d, (S0 + 16, mid + 8 + ban_h // 2), "LOCAL / DISK", F(13, True), WHITE, "lm")
    ty = mid + 8 + ban_h + 14
    ty += draw_wrap(d, S0 + 16, ty, "Device outbox/cache and API files — not Postgres rows.", F(11), MUTED, store_inner) + 14
    loc_sections = [
        ("Desktop SQLite", "%APPDATA%/…/ehr.sqlite.enc — kv · outbox · meta"),
        ("Browser", "cos.*.token · clinicalos.react.ehr.v1 · sync.outbox"),
        ("API disk", "uploads/sponsor/ · dgda-drugs.js · IndexedDB unused"),
        ("WRITE → BACK", "sponsor → image URL · dgda seed → medicines sync counts"),
    ]
    for hdg, body in loc_sections:
        if ty >= wire_bot - 20:
            break
        ft_hdg = F(11, True)
        text(d, (S0 + 16, ty), hdg, ft_hdg, LOC)
        ty = ink_bottom(d, (S0 + 16, ty), hdg, ft_hdg) + 10
        ty += draw_wrap(d, S0 + 16, ty, body, Mono(10), INK, store_inner, max_h=wire_bot - 12 - ty) + 14

    for yy, color in [
        (mid + 8 + int((wire_bot - mid) * 0.35), LOC),
        (mid + 8 + int((wire_bot - mid) * 0.65), LOC),
    ]:
        clean_pipe(d, A1 + 8, yy, S0 - 8, color, lw=3)

    # ---- Footer: behaviors + traces ----
    y = wire_bot + 18
    left_w = int((W - 2 * M - 20) * 0.48)
    right_x = M + left_w + 20

    # Behaviors
    rr(d, (M, y, M + left_w, H - M), WHITE, RULE, 2, 10)
    ft_sec = F(14, True)
    text(d, (M + 16, y + 14), "Expected behaviors", ft_sec)
    by = ink_bottom(d, (M + 16, y + 14), "Expected behaviors", ft_sec) + 16
    for line in [
        "Share token: Patient GET /prescriptions/share/:token (no login) → Rx+PDF; bad token → not found.",
        "Verify code: Pharmacy GET /prescriptions/verify/:code → valid+lines (read-only).",
        "Offline: Doctor outbox → /sync/push → Postgres ackedIds; conflicts → sync_conflict_cases.",
        "Desktop IPC: Doctor → local SQLite outbox → later /sync/push → Postgres (not HTTP).",
    ]:
        by += draw_wrap(d, M + 16, by, "• " + line, F(11), INK, left_w - 32, max_h=H - M - by - 16) + 10

    # Traces
    rr(d, (right_x, y, W - M, H - M), WHITE, RULE, 2, 10)
    text(d, (right_x + 16, y + 14), "Trace paths", ft_sec)
    ty = ink_bottom(d, (right_x + 16, y + 14), "Trace paths", ft_sec) + 14
    ty += draw_wrap(
        d,
        right_x + 16,
        ty,
        "Debug recipes — follow chips left→right on the diagram above.",
        F(10.5),
        MUTED,
        W - M - right_x - 32,
    ) + 14

    def flow(ty, color, title, steps):
        ft_flow = F(11, True)
        text(d, (right_x + 16, ty), title, ft_flow, color)
        ty = ink_bottom(d, (right_x + 16, ty), title, ft_flow) + 10
        x = right_x + 16
        chip_f = F(10, True)
        ch = th(d, "Ay", chip_f) + 12
        limit = W - M - 20
        for i, name in enumerate(steps):
            cw = max(tw(d, name, chip_f) + 16, 52)
            if x + cw > limit:
                break
            rr(d, (x, ty, x + cw, ty + ch), WHITE, color, 2, 6)
            text(d, (x + 8, ty + 5), name, chip_f)
            if i < len(steps) - 1:
                cy = ty + ch // 2
                d.line((x + cw + 2, cy, x + cw + 20, cy), fill=color, width=2)
                arrow(d, (x + cw + 20, cy), color, 12)
                x += cw + 26
            else:
                x += cw + 8
        return ty + ch + 14

    ty = flow(ty, (180, 90, 20), "A · Onboard", ["STORE", "API", "Postgres", "ADMIN", "ACTIVE"])
    ty = flow(ty, (28, 100, 160), "B · Clinic day", ["ASSIST", "API", "Postgres", "DOCTOR", "PATIENT/PHARM"])
    flow(ty, (120, 50, 140), "C · Offline Rx", ["DOCTOR", "outbox", "/sync/push", "Postgres"])

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.save(OUT, "PNG", optimize=False, compress_level=2)
    print(f"Wrote {OUT.name} A2 landscape {W}x{H} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
