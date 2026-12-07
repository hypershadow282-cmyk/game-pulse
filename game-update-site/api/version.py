import json
from http.server import BaseHTTPRequestHandler

BUILD = "2026-12-07-3"

class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = json.dumps({"build": BUILD}).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_HEAD(self):
        self.send_response(405)
        self.end_headers()

    def log_message(self, format, *args):
        pass
