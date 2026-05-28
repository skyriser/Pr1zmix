#!/usr/bin/env python3
"""Local dev server for Pr1zmix. Serves static files with ES module support."""
import http.server, sys, os

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 7823

class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        print(f'{args[0]} {args[1]}')

print(f'Serving on http://localhost:{PORT}')
http.server.HTTPServer(('', PORT), Handler).serve_forever()
