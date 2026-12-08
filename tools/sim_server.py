#!/usr/bin/env python3
"""Servidor local para el simulador: sirve la carpeta del juego sin cache,
asi cada cambio guardado se ve al instante en los moviles de sim.html.

Uso:  python3 tools/sim_server.py [puerto]   (por defecto 8080)
"""
import functools
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8080


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        super().end_headers()


if __name__ == '__main__':
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with http.server.ThreadingHTTPServer(('', PORT), handler) as httpd:
        print(f'Simulador: http://localhost:{PORT}/sim.html')
        httpd.serve_forever()
