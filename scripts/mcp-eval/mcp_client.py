"""Minimal streamable-HTTP MCP client for direct (model-free) tool calls against the Koval server."""
import json
import requests


class Mcp:
    def __init__(self, url, token):
        self.url, self.sid, self.n = url, None, 0
        self.h = {"Authorization": f"Bearer {token}", "Content-Type": "application/json",
                  "Accept": "application/json, text/event-stream"}
        r = self._rpc("initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                                     "clientInfo": {"name": "koval-eval", "version": "1"}})
        self.server = r
        self._post({"jsonrpc": "2.0", "method": "notifications/initialized"})

    def _post(self, body):
        h = dict(self.h)
        if self.sid:
            h["Mcp-Session-Id"] = self.sid
        r = requests.post(self.url, json=body, headers=h, timeout=120)
        self.sid = r.headers.get("Mcp-Session-Id", self.sid)
        r.raise_for_status()
        return r

    def _rpc(self, method, params):
        self.n += 1
        r = self._post({"jsonrpc": "2.0", "id": self.n, "method": method, "params": params})
        txt = r.content.decode("utf-8")
        if "text/event-stream" in r.headers.get("Content-Type", ""):
            data = [l[5:].strip() for l in txt.splitlines() if l.startswith("data:")]
            txt = data[-1]
        msg = json.loads(txt)
        if "error" in msg:
            raise RuntimeError(msg["error"])
        return msg["result"]

    def tools(self):
        return self._rpc("tools/list", {})["tools"]

    def call(self, name, arguments):
        return self._rpc("tools/call", {"name": name, "arguments": arguments})
