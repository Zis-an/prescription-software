#!/usr/bin/env python3
"""Official Phase 1 PDF entrypoint — delegates to ReportLab builder."""

from __future__ import annotations

import runpy
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILDER = ROOT / "scripts" / "build_phase1_official_pdf.py"


def main() -> None:
    if not BUILDER.is_file():
        raise SystemExit(f"Missing builder: {BUILDER}")
    runpy.run_path(str(BUILDER), run_name="__main__")


if __name__ == "__main__":
    main()
