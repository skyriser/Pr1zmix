#!/usr/bin/env python3
"""Local dev server with COOP/COEP headers required for SharedArrayBuffer (ffmpeg.wasm)."""
import http.server, sys, os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 7823

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        super().end_headers()

    def log_message(self, fmt, *args):
        print(f'{args[0]} {args[1]}')

print(f'Serving on http://localhost:{PORT}')
print(f'Working directory: {os.getcwd()}')
http.server.HTTPServer(('', PORT), Handler).serve_forever()
