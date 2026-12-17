#!/usr/bin/env python3
"""Captura las diapositivas reales de la landing con Chrome DevTools Protocol.

Requiere la app en `http://127.0.0.1:5173` y Chrome con
`--remote-debugging-port=9225`.

Uso:
    python3 scripts/capture-landing.py
    python3 scripts/capture-landing.py food-senegal faces-cusco
"""
from __future__ import annotations

import base64
import json
import os
import sys
import time
from pathlib import Path
from urllib.parse import urlparse

import requests
import websocket

CDP = "http://127.0.0.1:9225/json/list"
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public/landing/img"
APP = os.environ.get("APP_URL", "http://127.0.0.1:5173")
APP_PORT = str(urlparse(APP).port or 80)

BASE = {
    "granularity": "city",
    "contentTypes": ["food"],
    "faceOnly": True,
    "deepScan": True,
    "capitalOnly": False,
    "showBorders": True,
    "mapMode": "dark",
    "sources": {
        "wikidata": True,
        "commons-category": True,
        "wikipedia": True,
        "commons-search": True,
        "commons-geo": True,
        "openverse": True,
        "inaturalist": True,
        "gbif": True,
    },
    "maxResults": 30,
    "sort": "variety",
}

SCENARIOS = {
    "food-senegal": dict(content=["food"], gran="country", query="Senegal", name="Senegal"),
    "faces-cusco": dict(content=["faces"], gran="region", query="Cusco Peru", name="Department of Cusco"),
    "monuments-santorini": dict(content=["places"], gran="city", query="Santorini", name="Santorini"),
    "landscapes-cape-town": dict(content=["nature"], gran="city", query="Cape Town", name="Cape Town"),
    "food-bangkok": dict(content=["food"], gran="city", query="Bangkok", name="Bangkok"),
}


def connect():
    pages = requests.get(CDP).json()
    page = next(
        item
        for item in pages
        if item.get("type") == "page"
        and APP_PORT in item.get("url", "")
        and "/landing/" not in item.get("url", "")
    )
    ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=120)
    counter = 0

    def send(method, params=None):
        nonlocal counter
        counter += 1
        ws.send(json.dumps({"id": counter, "method": method, "params": params or {}}))
        while True:
            message = json.loads(ws.recv())
            if message.get("id") == counter:
                return message.get("result", {})

    def evaluate(expression):
        result = send(
            "Runtime.evaluate",
            {"expression": expression, "returnByValue": True},
        )
        return result.get("result", {}).get("value")

    send("Runtime.enable")
    send("Page.enable")
    return ws, send, evaluate


def capture(key: str, cfg: dict):
    ws, send, evaluate = connect()
    send(
        "Emulation.setDeviceMetricsOverride",
        {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False},
    )
    settings = dict(BASE)
    settings["granularity"] = cfg["gran"]
    settings["contentTypes"] = cfg["content"]
    evaluate(
        "localStorage.setItem('world-faces:settings:v4',"
        + json.dumps(json.dumps(settings))
        + "); localStorage.setItem('world-faces:panel-open','1');"
        + " localStorage.setItem('world-faces:theme','dark');"
    )
    send("Page.reload", {"ignoreCache": True})
    time.sleep(4)

    for _ in range(20):
        evaluate(
            "[...document.querySelectorAll('button')]"
            ".find(b=>b.textContent.includes('Buscar lugar'))?.click()"
        )
        time.sleep(0.4)
        if evaluate("!!document.querySelector('.place-search__field input')"):
            break
    evaluate(
        "(()=>{const i=document.querySelector('.place-search__field input');"
        " if(!i)return;"
        " const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;"
        f" s.call(i,{json.dumps(cfg['query'])});"
        " i.dispatchEvent(new Event('input',{bubbles:true}));})()"
    )

    deadline = time.time() + 20
    while time.time() < deadline:
        time.sleep(0.5)
        clicked = evaluate(
            "(()=>{const bs=[...document.querySelectorAll('.place-search__result')];"
            f" const b=bs.find(b=>b.querySelector('.place-search__result-name')"
            f"?.textContent?.trim()==={json.dumps(cfg['name'])});"
            " if(!b)return false; b.click(); return true;})()"
        )
        if clicked:
            break

    deadline = time.time() + 180
    while time.time() < deadline:
        time.sleep(1)
        count = evaluate("document.querySelectorAll('.photo-card').length") or 0
        busy = evaluate(
            "!!document.querySelector('.photo-card.is-pending')"
            " || document.body.innerText.includes('Cargando mapa')"
        )
        if count >= 12 and not busy:
            loaded = evaluate(
                "Array.from(document.querySelectorAll('.photo-card img'))"
                ".every(i=>i.complete && i.naturalWidth>0)"
            )
            if loaded:
                time.sleep(2.5)
                break

    evaluate("document.querySelectorAll('.toast').forEach(e=>e.remove())")
    time.sleep(0.4)
    data = send(
        "Page.captureScreenshot",
        {"format": "png", "fromSurface": True, "captureBeyondViewport": False},
    )["data"]
    path = OUT / f"{key}.png"
    path.write_bytes(base64.b64decode(data))
    print(f"{path} ({path.stat().st_size // 1024} KB)")
    ws.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    keys = sys.argv[1:] or list(SCENARIOS)
    for key in keys:
        print(f"== {key}")
        capture(key, SCENARIOS[key])


if __name__ == "__main__":
    main()
