"""Downloads the three models into VOICE_MODELS_DIR (default ./models).

  python setup_models.py [--from DIR] [--skip-llm]

--from DIR reuses models already on this disk (DIR/zipformer, DIR/tiny, DIR/ollama).
Revisions are pinned because the voice model's Python code runs inside this service.
"""
import argparse
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODELS = Path(os.environ.get("VOICE_MODELS_DIR") or HERE / "models")

ASR = ("SayedShaun/bangla-zipformer-onnx", "d3698b7410692c27d99592235fca2bfa824d0940",
       ["int8/*", "tokens.txt", "config.json", "LICENSE", "README.md"])
TTS = ("sulabhkatiyar/indic-tiny-tts-bengali", "7e1ca2947179f676e964de3dc9ff484c6948f71a",
       ["onnx/*", "config.json", "indic_tiny_tts/*", "LICENSE.md", "README.md", "MANIFEST.json"])


def link_or_copy(src, dst):
    dst = Path(dst)
    if dst.exists():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.link(src, dst)
    except OSError:
        shutil.copy2(src, dst)


def reuse(src, dst, only=None):
    for f in src.rglob("*"):
        rel = f.relative_to(src)
        if f.is_file() and "__pycache__" not in rel.parts and ".cache" not in rel.parts and (only is None or rel.as_posix() in only):
            link_or_copy(f, dst / rel)


def fetch(spec, dst, ready):
    if (dst / ready).is_file():
        return
    from huggingface_hub import snapshot_download
    repo, rev, patterns = spec
    print(f"Downloading {repo} ...", flush=True)
    snapshot_download(repo, revision=rev, allow_patterns=patterns, local_dir=str(dst))


def reuse_ollama(src, dst, model):
    import json
    name, tag = model.split(":")
    keep = set()
    for sub in ("manifests/registry.ollama.ai", "manifests-v2/ollama.com"):
        rel = f"{sub}/library/{name}/{tag}"
        if (src / rel).is_file():
            keep.add(rel)
            m = json.loads((src / rel).read_text(encoding="utf-8"))
            for layer in [m.get("config", {})] + m.get("layers", []):
                d = layer.get("digest", "").replace(":", "-")
                keep |= {f"blobs/{d}", f"metadata/{d}.json"}
    if keep:
        reuse(src, dst, keep)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="src")
    ap.add_argument("--skip-llm", action="store_true")
    args = ap.parse_args()
    sys.path.insert(0, str(HERE))
    import understand as U

    MODELS.mkdir(parents=True, exist_ok=True)
    if args.src:
        src = Path(args.src)
        for d in ("zipformer", "tiny"):
            if (src / d).is_dir():
                reuse(src / d, MODELS / d)
        if (src / "ollama").is_dir():
            reuse_ollama(src / "ollama", MODELS / "ollama", U.MODEL)
    fetch(ASR, MODELS / "zipformer", "int8/encoder.onnx")
    fetch(TTS, MODELS / "tiny", "onnx/vocoder.onnx")
    if args.skip_llm:
        return
    name, tag = U.MODEL.split(":")
    desktop_store = Path(os.environ.get("OLLAMA_MODELS") or (Path.home() / ".ollama" / "models"))
    if (desktop_store / "manifests" / "registry.ollama.ai" / "library" / name / tag).is_file():
        reuse_ollama(desktop_store, MODELS / "ollama", U.MODEL)
    llm = U.Ollama(MODELS)
    if llm.ensure():
        print(f"{U.MODEL} is ready")
        llm.stop()
        return
    exe = os.environ.get("VOICE_OLLAMA_EXE") or shutil.which("ollama")
    guess = Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Ollama" / "ollama.exe"
    if not exe and guess.is_file():
        exe = str(guess)
    if not exe:
        sys.exit("Install Ollama from https://ollama.com and run this again.")
    print(f"Downloading {U.MODEL} (about 6.5 GB) ...", flush=True)
    env = dict(os.environ)
    proc = None
    if not llm.fixed:
        (MODELS / "ollama").mkdir(exist_ok=True)
        env.update(OLLAMA_HOST="127.0.0.1:" + os.environ.get("VOICE_OLLAMA_PORT", "11500"), OLLAMA_MODELS=str(MODELS / "ollama"))
        proc = subprocess.Popen([exe, "serve"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        llm.proc = proc
        time.sleep(4)
    else:
        env["OLLAMA_HOST"] = llm.fixed
    try:
        subprocess.run([exe, "pull", U.MODEL], env=env, check=True)
    finally:
        llm.stop()


if __name__ == "__main__":
    main()
