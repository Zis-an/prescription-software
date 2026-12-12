#!/usr/bin/env python3
"""Build the official Phase 1 one-month delivery plan PDF (ReportLab)."""

from __future__ import annotations

from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    ListFlowable,
    ListItem,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
OUT_PDF = ROOT / "docs" / "PHASE1_ONE_MONTH_DELIVERY_PLAN.pdf"

# Official palette — navy / charcoal (not mint)
NAVY = colors.HexColor("#1B2A4A")
NAVY_MID = colors.HexColor("#243656")
STEEL = colors.HexColor("#4A5D73")
RULE = colors.HexColor("#D0D5DD")
ROW = colors.HexColor("#F5F7FA")
INK = colors.HexColor("#1F2937")
MUTED = colors.HexColor("#4B5563")
WHITE = colors.white
ACCENT_LINE = colors.HexColor("#C5A572")  # restrained gold rule


def styles() -> dict[str, ParagraphStyle]:
    base = getSampleStyleSheet()
    s: dict[str, ParagraphStyle] = {}

    s["cover_org"] = ParagraphStyle(
        "cover_org",
        parent=base["Normal"],
        fontName="Helvetica-Bold",
        fontSize=11,
        textColor=NAVY,
        alignment=TA_CENTER,
        spaceAfter=4,
        letterSpacing=1.2,
    )
    s["cover_kicker"] = ParagraphStyle(
        "cover_kicker",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=9,
        textColor=STEEL,
        alignment=TA_CENTER,
        spaceBefore=8,
        spaceAfter=18,
    )
    s["cover_title"] = ParagraphStyle(
        "cover_title",
        parent=base["Normal"],
        fontName="Times-Bold",
        fontSize=26,
        leading=32,
        textColor=NAVY,
        alignment=TA_CENTER,
        spaceAfter=10,
    )
    s["cover_sub"] = ParagraphStyle(
        "cover_sub",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=12,
        leading=16,
        textColor=STEEL,
        alignment=TA_CENTER,
        spaceAfter=6,
    )
    s["cover_meta"] = ParagraphStyle(
        "cover_meta",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=14,
        textColor=INK,
        alignment=TA_LEFT,
    )
    s["h1"] = ParagraphStyle(
        "h1",
        parent=base["Normal"],
        fontName="Times-Bold",
        fontSize=16,
        leading=20,
        textColor=NAVY,
        spaceBefore=4,
        spaceAfter=10,
    )
    s["h2"] = ParagraphStyle(
        "h2",
        parent=base["Normal"],
        fontName="Helvetica-Bold",
        fontSize=11.5,
        leading=15,
        textColor=NAVY_MID,
        spaceBefore=12,
        spaceAfter=6,
    )
    s["body"] = ParagraphStyle(
        "body",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=10,
        leading=14,
        textColor=INK,
        alignment=TA_JUSTIFY,
        spaceAfter=7,
    )
    s["body_left"] = ParagraphStyle(
        "body_left",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=10,
        leading=14,
        textColor=INK,
        alignment=TA_LEFT,
        spaceAfter=6,
    )
    s["bullet"] = ParagraphStyle(
        "bullet",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=10,
        leading=13.5,
        textColor=INK,
        leftIndent=2,
    )
    s["callout"] = ParagraphStyle(
        "callout",
        parent=base["Normal"],
        fontName="Helvetica-Oblique",
        fontSize=10,
        leading=14,
        textColor=NAVY,
        alignment=TA_LEFT,
    )
    s["table_cell"] = ParagraphStyle(
        "table_cell",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=8.8,
        leading=11.5,
        textColor=INK,
    )
    s["table_head"] = ParagraphStyle(
        "table_head",
        parent=base["Normal"],
        fontName="Helvetica-Bold",
        fontSize=8.8,
        leading=11.5,
        textColor=WHITE,
    )
    s["footer"] = ParagraphStyle(
        "footer",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=8,
        textColor=STEEL,
    )
    s["small"] = ParagraphStyle(
        "small",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=8.5,
        leading=11,
        textColor=MUTED,
        alignment=TA_CENTER,
    )
    s["sign"] = ParagraphStyle(
        "sign",
        parent=base["Normal"],
        fontName="Helvetica",
        fontSize=9.5,
        leading=12,
        textColor=INK,
    )
    return s


def p(text: str, style: ParagraphStyle) -> Paragraph:
    return Paragraph(text, style)


def bullets(items: list[str], st: ParagraphStyle) -> ListFlowable:
    return ListFlowable(
        [ListItem(Paragraph(i, st), leftIndent=12, bulletColor=NAVY) for i in items],
        bulletType="bullet",
        start="•",
        leftIndent=14,
        bulletFontName="Helvetica",
        bulletFontSize=9,
        spaceBefore=2,
        spaceAfter=8,
    )


def numbered(items: list[str], st: ParagraphStyle) -> ListFlowable:
    return ListFlowable(
        [ListItem(Paragraph(i, st), leftIndent=14) for i in items],
        bulletType="1",
        leftIndent=18,
        bulletFontName="Helvetica-Bold",
        bulletFontSize=9,
        spaceBefore=2,
        spaceAfter=8,
    )


def make_table(headers: list[str], rows: list[list[str]], col_widths: list[float], st) -> Table:
    head = [p(h, st["table_head"]) for h in headers]
    body = [[p(c, st["table_cell"]) for c in row] for row in rows]
    data = [head] + body
    t = Table(data, colWidths=col_widths, repeatRows=1)
    style_cmds = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), WHITE),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.8),
        ("ALIGN", (0, 0), (-1, 0), "LEFT"),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("GRID", (0, 0), (-1, -1), 0.4, RULE),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
        ("BOX", (0, 0), (-1, -1), 0.8, NAVY),
    ]
    for i in range(1, len(data)):
        if i % 2 == 0:
            style_cmds.append(("BACKGROUND", (0, i), (-1, i), ROW))
    t.setStyle(TableStyle(style_cmds))
    return t


def hr_line(width: float) -> Table:
    t = Table([[""]], colWidths=[width])
    t.setStyle(
        TableStyle(
            [
                ("LINEABOVE", (0, 0), (-1, 0), 1.2, NAVY),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )
    return t


def gold_rule(width: float) -> Table:
    t = Table([[""]], colWidths=[width])
    t.setStyle(
        TableStyle(
            [
                ("LINEABOVE", (0, 0), (-1, 0), 1.5, ACCENT_LINE),
                ("TOPPADDING", (0, 0), (-1, -1), 0),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
            ]
        )
    )
    return t


class OfficialDoc(BaseDocTemplate):
    def __init__(self, path: Path):
        super().__init__(
            str(path),
            pagesize=A4,
            leftMargin=18 * mm,
            rightMargin=18 * mm,
            topMargin=22 * mm,
            bottomMargin=18 * mm,
            title="Clinical OS (BD) — Phase 1 One-Month System Skeleton Delivery Plan",
            author="Clinical OS (BD)",
            subject="Official Delivery Plan · Document ID COS-BD-P1-1M-2026-12",
        )
        page_w, page_h = A4
        content_w = page_w - self.leftMargin - self.rightMargin

        cover_frame = Frame(
            self.leftMargin,
            self.bottomMargin,
            content_w,
            page_h - self.topMargin - self.bottomMargin,
            id="cover",
        )
        body_frame = Frame(
            self.leftMargin,
            self.bottomMargin + 8 * mm,
            content_w,
            page_h - self.topMargin - self.bottomMargin - 10 * mm,
            id="body",
        )
        self.addPageTemplates(
            [
                PageTemplate(id="cover", frames=[cover_frame], onPage=self._draw_cover_chrome),
                PageTemplate(id="body", frames=[body_frame], onPage=self._draw_body_chrome),
            ]
        )

    def _draw_cover_chrome(self, canvas, doc):
        canvas.saveState()
        w, h = A4
        # Top navy band
        canvas.setFillColor(NAVY)
        canvas.rect(0, h - 14 * mm, w, 14 * mm, fill=1, stroke=0)
        canvas.setFillColor(WHITE)
        canvas.setFont("Helvetica", 8)
        canvas.drawString(18 * mm, h - 8.5 * mm, "CLINICAL OS (BD)  ·  OFFICIAL DOCUMENT")
        canvas.drawRightString(w - 18 * mm, h - 8.5 * mm, "INTERNAL USE ONLY")
        # Bottom band
        canvas.setFillColor(NAVY)
        canvas.rect(0, 0, w, 12 * mm, fill=1, stroke=0)
        canvas.setFillColor(WHITE)
        canvas.setFont("Helvetica", 8)
        canvas.drawCentredString(w / 2, 4.5 * mm, "Confidential — for sponsors, founders, and delivery stakeholders")
        # Side accent
        canvas.setFillColor(ACCENT_LINE)
        canvas.rect(0, 12 * mm, 2.2 * mm, h - 26 * mm, fill=1, stroke=0)
        canvas.restoreState()

    def _draw_body_chrome(self, canvas, doc):
        canvas.saveState()
        w, h = A4
        # Header
        canvas.setStrokeColor(NAVY)
        canvas.setLineWidth(1.1)
        canvas.line(18 * mm, h - 14 * mm, w - 18 * mm, h - 14 * mm)
        canvas.setFillColor(NAVY)
        canvas.setFont("Helvetica-Bold", 8)
        canvas.drawString(18 * mm, h - 11 * mm, "CLINICAL OS (BD)")
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(STEEL)
        canvas.drawRightString(
            w - 18 * mm,
            h - 11 * mm,
            "Phase 1 · One-Month Skeleton  ·  COS-BD-P1-1M-2026-12",
        )
        # Footer
        canvas.setStrokeColor(RULE)
        canvas.setLineWidth(0.6)
        canvas.line(18 * mm, 12 * mm, w - 18 * mm, 12 * mm)
        canvas.setFillColor(STEEL)
        canvas.setFont("Helvetica", 8)
        canvas.drawString(18 * mm, 6.5 * mm, "Official Delivery Plan  ·  December 2026")
        canvas.drawRightString(w - 18 * mm, 6.5 * mm, f"Page {doc.page}")
        canvas.restoreState()


def build() -> Path:
    st = styles()
    doc = OfficialDoc(OUT_PDF)
    content_w = A4[0] - doc.leftMargin - doc.rightMargin
    story: list = []

    # ── COVER ──────────────────────────────────────────────
    story.append(Spacer(1, 18 * mm))
    story.append(p("CLINICAL OS (BD)", st["cover_org"]))
    # Centered gold rule under org name
    rule_wrap = Table([[gold_rule(55 * mm)]], colWidths=[content_w])
    rule_wrap.setStyle(TableStyle([("ALIGN", (0, 0), (-1, -1), "CENTER")]))
    story.append(rule_wrap)
    story.append(Spacer(1, 2 * mm))
    story.append(p("Unified Clinical Practice Platform for Bangladesh", st["cover_kicker"]))
    story.append(Spacer(1, 4 * mm))
    story.append(p("Phase 1<br/>One-Month System Skeleton", st["cover_title"]))
    story.append(p("Official Delivery Plan", st["cover_sub"]))
    story.append(p("Doctor Desktop App  ·  Assistant Web Panel  ·  Admin Panel", st["cover_sub"]))
    story.append(Spacer(1, 6 * mm))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 4 * mm))

    meta = [
        ["Document ID", "COS-BD-P1-1M-2026-12"],
        ["Version", "1.0"],
        ["Date", "1 December 2026"],
        ["Planning window", "30 calendar days"],
        ["Classification", "Internal — Official Use"],
        ["Audience", "Founders, sponsors, clinic partners, non-technical decision makers"],
        ["Purpose", "Define what can honestly be delivered as a workable system skeleton in one month"],
    ]
    meta_data = [
        [
            Paragraph(f"<b>{k}</b>", st["cover_meta"]),
            Paragraph(v, st["cover_meta"]),
        ]
        for k, v in meta
    ]
    meta_table = Table(meta_data, colWidths=[42 * mm, content_w - 42 * mm])
    meta_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 0),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
                ("LINEBELOW", (0, 0), (-1, -2), 0.3, RULE),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 12 * mm))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 5 * mm))
    story.append(
        p(
            "Tagline: <b>One Doctor. One Patient Record. Every Chamber.</b><br/>"
            "This document describes a one-month skeleton target — not a full commercial release.",
            st["small"],
        )
    )

    # ── BODY ───────────────────────────────────────────────
    story.append(NextPageTemplate("body"))
    story.append(PageBreak())

    # Executive summary first (non-tech)
    story.append(p("1. Executive Summary (for decision makers)", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 3 * mm))
    story.append(
        p(
            "Within <b>one month</b>, Clinical OS will deliver a <b>workable basic skeleton</b> of the full "
            "system — not a finished commercial product. The skeleton connects three workspaces so a simple "
            "clinic day can be demonstrated end to end.",
            st["body"],
        )
    )

    callout_data = [[
        Paragraph(
            "<b>In plain language:</b> by month-end you should see a connected system where an admin prepares "
            "accounts, an assistant manages the waiting queue on the web, and a doctor writes and prints a "
            "prescription on the desktop — all using the same shared records.",
            st["callout"],
        )
    ]]
    callout = Table(callout_data, colWidths=[content_w])
    callout.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), ROW),
                ("BOX", (0, 0), (-1, -1), 0.8, NAVY),
                ("LEFTPADDING", (0, 0), (-1, -1), 10),
                ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                ("TOPPADDING", (0, 0), (-1, -1), 8),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ("LINEBEFORE", (0, 0), (0, 0), 3, ACCENT_LINE),
            ]
        )
    )
    story.append(callout)
    story.append(Spacer(1, 4 * mm))

    story.append(
        make_table(
            ["Question", "Answer"],
            [
                [
                    "What will you get?",
                    "A working basic skeleton: Doctor Desktop + Assistant Web + Admin Panel on one shared system, able to run a simple digital clinic day.",
                ],
                [
                    "What will you not get?",
                    "A finished market product with advanced clinical alerts, SMS/WhatsApp delivery, pharmacy/lab ecosystem, or polished commercial packaging.",
                ],
                [
                    "Why this target?",
                    "A complete product cannot honestly be finished in 30 days. A connected skeleton can — and every later feature needs that skeleton first.",
                ],
                [
                    "How is success judged?",
                    "A doctor, an assistant, and an admin can each complete their basic job in one live demo — not by counting screens or visual polish.",
                ],
            ],
            [42 * mm, content_w - 42 * mm],
            st,
        )
    )

    story.append(p("2. Purpose of this document", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "This official plan explains, in plain language, what can realistically be built in thirty days. "
            "It freezes Phase 1 scope around three surfaces only:",
            st["body"],
        )
    )
    story.append(
        numbered(
            [
                "<b>Desktop app for doctors</b> — find patient, write prescription, save, print.",
                "<b>Web panel for assistants</b> — register patient, serial, vitals, fees (no full clinical chart).",
                "<b>Admin panel</b> — users, chambers, medicine data control, basic monitoring and operations.",
            ],
            st["bullet"],
        )
    )
    story.append(
        p(
            "Everything else (advanced safety engine, patient consumer apps, hospital integration, national health "
            "interconnection, and similar items) is intentionally deferred.",
            st["body"],
        )
    )

    story.append(p("3. What we are building", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "Think of Clinical OS as a digital clinic operating system with three connected workspaces sitting on "
            "one shared engine (server + database) that stores users, patients, medicines, prescriptions, and queue data.",
            st["body"],
        )
    )
    story.append(
        make_table(
            ["Workspace", "Who uses it", "Everyday purpose"],
            [
                [
                    "Doctor Desktop App",
                    "Doctor",
                    "Find patient, write prescription, print it, keep basic history",
                ],
                [
                    "Assistant Web Panel",
                    "Receptionist / assistant",
                    "Register patient, give serial, record vitals and fees — without seeing private clinical notes",
                ],
                [
                    "Admin Web Panel",
                    "Platform / clinic admin",
                    "Create users, manage chambers, control medicine data, watch system health and basic activity",
                ],
            ],
            [42 * mm, 38 * mm, content_w - 80 * mm],
            st,
        )
    )
    story.append(
        p(
            "<b>The clinic-day loop (the skeleton):</b> Patient arrives → Assistant prepares queue → "
            "Doctor consults and prescribes → Record is saved → Admin can oversee data and users.",
            st["body_left"],
        )
    )

    story.append(PageBreak())
    story.append(p("4. Starting point today", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "Work has already begun. The project is <b>not</b> starting from a blank page. Foundations exist; "
            "this month turns them into a demonstrable, connected skeleton.",
            st["body"],
        )
    )
    story.append(p("Already in place", st["h2"]))
    story.append(
        bullets(
            [
                "Overall product plan and technical structure",
                "Central system for login, roles, patients, medicines, prescriptions, and queue",
                "Shared database design",
                "Doctor desktop shell with a prescription prototype",
                "Assistant and Admin web panel foundations",
                "Large medicine list with search capability",
                "Basic prescription print path",
            ],
            st["bullet"],
        )
    )
    story.append(p("Still incomplete (why this month matters)", st["h2"]))
    story.append(
        bullets(
            [
                "Doctor desktop still partly uses demo storage rather than full shared-data flow",
                "Screens exist, but are not yet a reliable clinic-ready skeleton",
                "Admin monitoring and control are basic, not operationally complete",
                "Assistant and doctor flows are not yet one smooth day-to-day loop",
                "Advanced offline, SMS, and clinical-depth features remain future work",
            ],
            st["bullet"],
        )
    )

    story.append(p("5. Definition of success (end of month)", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "A non-technical reviewer should be able to witness all of the following in one demonstration:",
            st["body"],
        )
    )
    story.append(
        numbered(
            [
                "An <b>admin</b> logs in, manages basic users/chambers, controls medicine search priority, and sees basic system status.",
                "An <b>assistant</b> logs in on the web, registers/finds a patient, and adds them to today’s queue with serial, vitals, and fee.",
                "A <b>doctor</b> opens the desktop app, takes that patient, writes a basic prescription, saves it, and prints it.",
                "All three parts use the <b>same shared system</b>, with role privacy (assistant does not see the full clinical chart).",
                "The system is <b>runnable and demo-ready</b> for internal review — workable, not market-polished.",
            ],
            st["bullet"],
        )
    )

    story.append(p("6. In scope for this month", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))

    story.append(p("A. Doctor Desktop App", st["h2"]))
    story.append(
        bullets(
            [
                "Login; open patient from queue or search; basic patient profile",
                "Single-screen prescription writing with medicine search",
                "Save prescription to patient record; usable chamber print",
                "Simple chamber selection; basic online/offline indicator",
            ],
            st["bullet"],
        )
    )
    story.append(p("B. Assistant Web Panel", st["h2"]))
    story.append(
        bullets(
            [
                "Login; search/create patient (name, phone, basic details)",
                "Today’s queue and serial management; consultation fee; basic vitals",
                "Patient status: Waiting → Current → Done",
                "Strict privacy: no full prescription / clinical chart access",
            ],
            st["bullet"],
        )
    )
    story.append(p("C. Admin Panel", st["h2"]))
    story.append(
        bullets(
            [
                "Login; create/manage users (doctor, assistant, admin) and chambers",
                "Basic staff-to-chamber assignment; medicine search ranking control",
                "Basic monitoring: system health and recent activity",
                "Routine setup support for demo/pilot without developer intervention",
            ],
            st["bullet"],
        )
    )
    story.append(p("D. Shared system (required underneath)", st["h2"]))
    story.append(
        bullets(
            [
                "Stable shared login and role permissions",
                "Shared patient, queue, prescription, and medicine data",
                "One runnable setup path with seeded demo accounts",
            ],
            st["bullet"],
        )
    )

    story.append(PageBreak())
    story.append(p("7. Out of scope (future work)", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "These items remain important but are <b>not promised</b> inside the one-month skeleton. "
            "Leaving them out protects the deadline.",
            st["body"],
        )
    )
    story.append(
        bullets(
            [
                "Advanced clinical decision support (full drug-interaction engine)",
                "SMS / WhatsApp automatic prescription delivery",
                "Pharmacy verification polish; patient consumer mobile app",
                "Hospital / lab full integration; insurance / billing suite",
                "Perfect offline encryption and multi-device conflict handling",
                "National health ID / government interconnection",
                "Marketing website polish and large multi-clinic analytics",
            ],
            st["bullet"],
        )
    )

    story.append(p("8. Demonstration story (what reviewers will see)", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        numbered(
            [
                "<b>Admin</b> prepares the system: creates Doctor A, Assistant B, and Chamber “Green Life.”",
                "<b>Assistant</b> opens the web panel, finds or registers “Karim,” gives serial #12, records BP and fee.",
                "<b>Doctor</b> opens the desktop app, selects Karim, writes a short prescription, saves, and prints.",
                "<b>Admin</b> later confirms users, chamber, medicine control, and activity records in the admin panel.",
            ],
            st["bullet"],
        )
    )
    story.append(
        p(
            "<b>Visual expectation:</b> functional screens with some rough edges; demo data; clear role separation; "
            "a system that can be restarted and demonstrated repeatedly. Beauty is not the acceptance test.",
            st["body"],
        )
    )

    story.append(p("9. Four-week delivery schedule", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        make_table(
            ["Week", "Focus", "Visible outcome"],
            [
                [
                    "Week 1",
                    "Freeze scope; connect three apps to one shared system; stabilize login and roles",
                    "All three apps open with correct role access against one system",
                ],
                [
                    "Week 2",
                    "Assistant queue loop + Admin basic operations",
                    "Arrival → serial → vitals → fee works; Admin manages users/chambers/medicine control",
                ],
                [
                    "Week 3",
                    "Doctor desktop core prescribe path on shared data",
                    "Queue patient → prescribe → save → print from real shared records",
                ],
                [
                    "Week 4",
                    "End-to-end hardening, demo pack, acceptance review",
                    "Full clinic-day demo works; deferred list written; skeleton signed off",
                ],
            ],
            [22 * mm, 75 * mm, content_w - 97 * mm],
            st,
        )
    )

    story.append(p("Weekly detail", st["h2"]))
    week_detail = [
        (
            "Week 1 — Connect and stabilize",
            [
                "Confirm this document as the frozen feature list",
                "Make doctor, assistant, and admin use the same central system consistently",
                "Fix login and permission gaps; prepare demo accounts and a run checklist",
            ],
        ),
        (
            "Week 2 — Assistant + Admin cores",
            [
                "Complete assistant patient create/search and queue operations",
                "Complete admin user/chamber/medicine-control basics and health/activity views",
                "Verify assistant privacy boundary (no clinical chart leak)",
            ],
        ),
        (
            "Week 3 — Doctor desktop core",
            [
                "Replace remaining demo-only gaps on the critical path with shared-system data",
                "Patient open from queue/search; compose, save, and print on the main path",
                "Basic chamber switching; usable medicine search for demo",
            ],
        ),
        (
            "Week 4 — Skeleton completion",
            [
                "Run the full clinic story repeatedly; fix blockers only (no new big features)",
                "Prepare a short demo script for non-technical reviewers",
                "Record done / not done / deferred; freeze skeleton as Phase 1 baseline",
            ],
        ),
    ]
    for title, items in week_detail:
        block = [p(title, st["h2"]), bullets(items, st["bullet"])]
        story.append(KeepTogether(block))

    story.append(PageBreak())
    story.append(p("10. Team for a lean month", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        make_table(
            ["Role", "Responsibility this month"],
            [
                ["Product / founder lead", "Keep scope frozen; approve demo story; weekly go/no-go"],
                ["Full-stack engineer (lead)", "Shared system connections, permissions, data flow"],
                ["Frontend / desktop engineer", "Doctor desktop prescribe path and print"],
                ["Web panel engineer", "Assistant + Admin screens and operations"],
                ["Clinical/data support (part-time)", "Medicine list sanity for demo"],
                ["Reviewer doctor / assistant (part-time)", "Weekly feedback on skeleton usability"],
            ],
            [55 * mm, content_w - 55 * mm],
            st,
        )
    )
    story.append(
        p(
            "If the team is smaller, Weeks 2–3 stay strictly on the critical clinic loop. Extra admin analytics "
            "and visual polish are cut first.",
            st["body"],
        )
    )

    story.append(p("11. Official acceptance checklist", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "The one-month skeleton is accepted when <b>all</b> of the following pass. "
            "If items 1–6 pass, the month is successful even if screens are not beautiful.",
            st["body"],
        )
    )
    story.append(
        make_table(
            ["#", "Acceptance item", "Pass"],
            [
                ["1", "Admin can log in and perform basic user / chamber / medicine-control operations", "☐"],
                ["2", "Assistant can register/find patient and manage today’s queue (serial, vitals, fee, status)", "☐"],
                ["3", "Doctor desktop can open that patient and create + save + print a prescription", "☐"],
                ["4", "Assistant cannot open full clinical prescription content reserved for doctors", "☐"],
                ["5", "The three apps operate against one shared system (not three disconnected demos)", "☐"],
                ["6", "A non-technical person can follow a prepared demo script without developer improvisation", "☐"],
                ["7", "A written list exists for deferred features and known limitations", "☐"],
            ],
            [10 * mm, content_w - 24 * mm, 14 * mm],
            st,
        )
    )

    story.append(p("12. Risks and deadline protection", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        make_table(
            ["Risk", "Impact", "Protection"],
            [
                [
                    "Scope expands (“just one more feature”)",
                    "Deadline slip",
                    "This document is the freeze list; new ideas go to Future Backlog",
                ],
                [
                    "Doctor desktop still mixed with demo storage",
                    "Broken end-to-end story",
                    "Week 3 priority is shared-data prescribe path only",
                ],
                [
                    "Medicine list quality issues",
                    "Demo trust loss",
                    "Use a curated top subset for search quality; full cleanup later",
                ],
                [
                    "Too much polish work",
                    "Lost week",
                    "Accept “workable,” reject “perfect”",
                ],
                [
                    "Environment setup blocks the team",
                    "Late start",
                    "Day 1–2: one official run guide and demo accounts",
                ],
                [
                    "Deep offline/sync complexity",
                    "Overrun",
                    "Keep only a basic status indicator; deep offline polish is future",
                ],
            ],
            [52 * mm, 32 * mm, content_w - 84 * mm],
            st,
        )
    )

    story.append(p("13. Attention budget & communication", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(p("Protected order of attention", st["h2"]))
    story.append(
        numbered(
            [
                "End-to-end clinic loop across the three apps",
                "Role privacy and correct permissions",
                "Stable shared data for patients, queue, medicines, prescriptions",
                "Admin ability to set up and control basic data flow",
                "Demo reliability",
                "Visual polish (only if time remains)",
            ],
            st["bullet"],
        )
    )
    story.append(p("Review checkpoints", st["h2"]))
    story.append(
        make_table(
            ["Checkpoint", "When", "Purpose"],
            [
                ["Kickoff alignment", "Day 1", "Confirm this document as scope freeze"],
                ["Week 1 review", "End of Week 1", "Confirm three apps connected"],
                ["Week 2 review", "End of Week 2", "Confirm queue + admin operations"],
                ["Week 3 review", "End of Week 3", "Confirm prescribe/print path"],
                ["Final acceptance demo", "End of Week 4", "Sign off skeleton baseline"],
            ],
            [45 * mm, 32 * mm, content_w - 77 * mm],
            st,
        )
    )
    story.append(
        p(
            "Each review answers only one question: <b>Are we still on track for the skeleton acceptance checklist?</b>",
            st["body"],
        )
    )

    story.append(PageBreak())
    story.append(p("14. Relationship to the full product plan", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "The full Software Development Plan describes a larger journey. This document is a controlled first slice.",
            st["body"],
        )
    )
    story.append(
        make_table(
            ["Horizon", "Meaning"],
            [
                [
                    "This month",
                    "Skeleton of Doctor Desktop + Assistant Web + Admin Web, with one workable clinic loop",
                ],
                [
                    "Next period",
                    "Reliability, better offline behavior, richer history, stronger admin monitoring",
                ],
                [
                    "Later phases",
                    "Advanced safety alerts, patient digital share polish, pharmacy/lab ecosystem, scale",
                ],
            ],
            [35 * mm, content_w - 35 * mm],
            st,
        )
    )
    story.append(
        p(
            "<b>Principle:</b> first make the skeleton stand; then make it strong; then make it complete.",
            st["body_left"],
        )
    )

    story.append(p("15. Approval", st["h1"]))
    story.append(hr_line(content_w))
    story.append(Spacer(1, 2 * mm))
    story.append(
        p(
            "By approving this document, stakeholders agree that:",
            st["body"],
        )
    )
    story.append(
        numbered(
            [
                "Phase 1 (this month) is limited to the skeleton scope in Sections 6–7.",
                "Weekly reviews will protect the deadline by rejecting scope expansion.",
                "End-of-month acceptance will follow the checklist in Section 11.",
                "Deferred items remain valuable and will be scheduled after skeleton sign-off.",
            ],
            st["bullet"],
        )
    )
    story.append(Spacer(1, 4 * mm))

    sign_rows = []
    for role in [
        "Product / Founder Sponsor",
        "Technical Lead",
        "Clinical Advisor (if appointed)",
    ]:
        sign_rows.append(
            [
                Paragraph(f"<b>{role}</b>", st["sign"]),
                Paragraph("Name: ____________________________", st["sign"]),
                Paragraph("Signature: ______________________", st["sign"]),
                Paragraph("Date: ______________", st["sign"]),
            ]
        )
    sign_table = Table(sign_rows, colWidths=[48 * mm, 48 * mm, 48 * mm, content_w - 144 * mm])
    sign_table.setStyle(
        TableStyle(
            [
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 10),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
                ("BOX", (0, 0), (-1, -1), 0.8, NAVY),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, RULE),
                ("BACKGROUND", (0, 0), (0, -1), ROW),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(sign_table)

    story.append(Spacer(1, 8 * mm))
    story.append(p("Document control", st["h2"]))
    story.append(
        make_table(
            ["Field", "Value"],
            [
                ["Document ID", "COS-BD-P1-1M-2026-12"],
                ["Title", "Phase 1 — One-Month System Skeleton Delivery Plan"],
                ["Status", "Official for internal planning and sponsor alignment"],
                ["Supersedes", "None (first issue)"],
                ["Related documents", "DEVELOPMENT_PLAN.md · docs/DEVELOPER.md · docs/WORKFLOW.md · docs/USAGE_GUIDE.md"],
                ["Next review", "End of Week 1 checkpoint"],
            ],
            [40 * mm, content_w - 40 * mm],
            st,
        )
    )
    story.append(Spacer(1, 6 * mm))
    story.append(
        p(
            "Clinical OS (BD) — Official Phase 1 Delivery Plan · December 2026<br/>"
            "Internal use. This document describes a one-month skeleton target, not a full commercial release commitment.",
            st["small"],
        )
    )

    doc.build(story)
    return OUT_PDF


if __name__ == "__main__":
    path = build()
    print(f"Wrote {path}")
