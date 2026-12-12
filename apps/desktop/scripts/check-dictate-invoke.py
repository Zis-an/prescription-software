"""CDP: invoke window.clinicalOSDesktop.dictateOnce and print result (no ENOENT)."""
import asyncio
import json
import sys
import urllib.request

import websockets

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 9229


async def main() -> None:
    tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list"))
    page = next((t for t in tabs if t.get("url") and "5177" in t["url"]), None)
    if not page:
        raise SystemExit("no doctor page")
    expr = (
        "window.clinicalOSDesktop.dictateOnce({ lang: 'en-US', seconds: 4 })"
        ".then(r => JSON.stringify(r))"
        ".catch(e => JSON.stringify({ ok:false, error: String(e && e.message || e) }))"
    )
    async with websockets.connect(page["webSocketDebuggerUrl"], max_size=8_000_000) as ws:
        await ws.send(
            json.dumps(
                {
                    "id": 1,
                    "method": "Runtime.evaluate",
                    "params": {
                        "expression": expr,
                        "awaitPromise": True,
                        "returnByValue": True,
                    },
                }
            )
        )
        while True:
            msg = json.loads(await ws.recv())
            if msg.get("id") == 1:
                print(json.dumps(msg.get("result"), indent=2))
                raw = ((msg.get("result") or {}).get("result") or {}).get("value") or ""
                data = json.loads(raw) if isinstance(raw, str) else raw
                err = str((data or {}).get("error") or "")
                if "ENOENT" in err or "powershell.exe" in err.lower() and "not found" in err.lower():
                    raise SystemExit(f"FAIL still ENOENT: {data}")
                print("OK no ENOENT —", data)
                return


if __name__ == "__main__":
    asyncio.run(main())
