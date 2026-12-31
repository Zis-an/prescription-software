"""Copies the command list into the API after commands.json changes: python sync_commands.py"""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "api" / "src" / "voice" / "commands.generated.ts"


def render():
    cat = json.loads((HERE / "commands.json").read_text(encoding="utf-8"))
    rows = [{k: c[k] for k in ("code", "title", "roles", "slots", "confirm", "examples")} for c in cat["commands"]]
    body = ",\n".join("  " + json.dumps(r, ensure_ascii=False) for r in rows)
    return ("// Made by apps/voice-service/sync_commands.py from commands.json. Edit that file.\n"
            'import type { VoiceCommand } from "./commands";\n\n'
            f"export const COMMANDS: VoiceCommand[] = [\n{body},\n];\n")


if __name__ == "__main__":
    OUT.write_text(render(), encoding="utf-8", newline="\n")
