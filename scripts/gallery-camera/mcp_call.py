"""Tiny client for the Blender Lab MCP add-on socket (the same bridge the
registered `blender` MCP server talks to).

Usage:
    python mcp_call.py <code-file.py | -c "python code"> [--port 9877]

The code runs inside the live Blender process; whatever it stores in the
`result` dict is printed back as JSON.
"""
import argparse
import json
import socket
import sys


def call(code: str, port: int = 9877, host: str = "localhost", timeout: float = 600.0) -> dict:
    payload = (json.dumps({"type": "execute", "code": code, "strict_json": False}) + "\0").encode("utf-8")
    with socket.create_connection((host, port), timeout=timeout) as sock:
        sock.sendall(payload)
        buf = bytearray()
        while b"\0" not in buf:
            chunk = sock.recv(65536)
            if not chunk:
                break
            buf.extend(chunk)
    return json.loads(bytes(buf).split(b"\0", 1)[0])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("file", nargs="?")
    ap.add_argument("-c", dest="code")
    ap.add_argument("--port", type=int, default=9877)
    args = ap.parse_args()
    code = args.code if args.code is not None else open(args.file, encoding="utf-8-sig").read()
    resp = call(code, args.port)
    print(json.dumps(resp, indent=2))
    return 0 if resp.get("status") == "ok" else 1


if __name__ == "__main__":
    sys.exit(main())
