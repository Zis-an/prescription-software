"""Checks how well the model routes the test sentences in commands.json. python evaluate.py [role ...]"""
import os
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import understand as U  # noqa: E402

MODELS = Path(os.environ.get("VOICE_MODELS_DIR") or Path(__file__).resolve().parent / "models")


def main():
    roles = sys.argv[1:] or list(U.ROLES)
    llm = U.Ollama(MODELS)
    try:
        for role in roles:
            U.warm(llm, role)
            items = [(t, c) for c in U.codes_for(role) for t in U.COMMANDS[c]["tests"]]
            items += [(t, "other") for t in U.CATALOG["other"]["tests"]]
            good, secs = 0, []
            for text, gold in items:
                s = time.time()
                got = U.route(llm, role, text)
                secs.append(time.time() - s)
                good += got == gold
                if got != gold:
                    print(f"  {gold} -> {got}: {text}", flush=True)
            print(f"{role}: {good}/{len(items)}, median {sorted(secs)[len(secs) // 2]:.2f}s", flush=True)
    finally:
        llm.stop()


if __name__ == "__main__":
    main()
