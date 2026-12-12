"""Inject demo Ayesha Rahman signature into the live doctor page via CDP."""
import asyncio
import json
import urllib.request

import websockets

SVG = """<svg xmlns="http://www.w3.org/2000/svg" width="520" height="160" viewBox="0 0 520 160">
  <rect width="520" height="160" fill="#ffffff"/>
  <path fill="none" stroke="#1b2430" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M36 98 C48 42 78 38 96 78 C108 104 92 118 78 108 C102 88 128 54 152 70 C176 86 168 118 194 104 C220 88 236 56 262 74 C286 90 278 122 308 108 C340 90 356 48 392 66 C420 80 428 108 456 96 C472 88 480 78 492 72"/>
  <path fill="none" stroke="#1b2430" stroke-width="2.4" stroke-linecap="round" d="M58 118 C140 128 280 132 430 112"/>
  <text x="36" y="148" font-family="Segoe Script, Brush Script MT, Lucida Handwriting, cursive" font-size="22" fill="#2a3d36">Ayesha Rahman</text>
</svg>"""


async def main() -> None:
    tabs = json.load(urllib.request.urlopen("http://127.0.0.1:9229/json/list"))
    page = next((t for t in tabs if t.get("url") and "5177" in t["url"]), None)
    if not page:
        raise SystemExit("no doctor page on :9229 — open Clinical OS doctor first")
    expr = f"""(() => {{
      const KEY = 'cos.doctor.signature.v1';
      const dataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent({json.dumps(SVG)});
      localStorage.setItem(KEY, JSON.stringify({{
        dataUrl,
        updatedAt: new Date().toISOString(),
        name: 'Dr. Ayesha Rahman'
      }}));
      return {{ ok: true, len: dataUrl.length }};
    }})()"""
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
                await ws.send(
                    json.dumps({"id": 2, "method": "Page.reload", "params": {"ignoreCache": True}})
                )
                print("OK sample signature installed + page reloaded")
                return


if __name__ == "__main__":
    asyncio.run(main())
