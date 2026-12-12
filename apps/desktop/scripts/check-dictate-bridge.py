"""CDP smoke-check: window.clinicalOSDesktop.dictateOnce on the doctor Vite page."""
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
        page = next((t for t in tabs if t.get("type") == "page"), None)
    if not page:
        raise SystemExit("no CDP page target")
    expr = (
        "({hasApi:!!window.clinicalOSDesktop,"
        "hasDictate:typeof window.clinicalOSDesktop?.dictateOnce,"
        "keys:window.clinicalOSDesktop?Object.keys(window.clinicalOSDesktop):[],"
        "ua:/Electron/i.test(navigator.userAgent)})"
    )
    async with websockets.connect(page["webSocketDebuggerUrl"]) as ws:
        await ws.send(
            json.dumps(
                {
                    "id": 1,
                    "method": "Runtime.evaluate",
                    "params": {"expression": expr, "returnByValue": True},
                }
            )
        )
        while True:
            msg = json.loads(await ws.recv())
            if msg.get("id") == 1:
                print(json.dumps(msg.get("result"), indent=2))
                val = (msg.get("result") or {}).get("result", {}).get("value") or {}
                # typeof returns the string "function"
                if val.get("hasDictate") != "function":
                    raise SystemExit(f"dictate bridge missing: {val}")
                print("OK dictate bridge live")
                return


if __name__ == "__main__":
    asyncio.run(main())
