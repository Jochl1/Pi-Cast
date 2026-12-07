"""A long-running streamlink for Pi-Cast's Twitch streams.

Starting streamlink's command line costs Python's start-up plus importing
streamlink and its Twitch plugin on every stream. This worker pays that once,
then for each stream only asks Twitch for the playlist and serves the stream
(Twitch's ad segments filtered out, as streamlink always does) over local
HTTP for mpv, like `streamlink --player-external-http` did.

One JSON request per line on stdin, one JSON reply per line on stdout:
  {"id", "cmd": "open", "url", "quality", "start"}
      -> {"id", "ok": true, "url": "http://127.0.0.1:<port>/"}
      `quality` is streamlink's list ("720p60,720p,best"): the first one the
      stream has wins. `start` (seconds) starts a VOD there.
  {"id", "cmd": "close"} -> {"id", "ok": true}
  Failures: {"id", "ok": false, "error"}.
Only one stream is served at a time; opening a new one closes the old one.
Prints {"ready": true} once streamlink is loaded.
"""
import http.server
import json
import logging
import re
import sys
import threading

from streamlink import Streamlink
from streamlink.logger import basicConfig as log_config

VOD = re.compile(r'^https?://(?:www\.|m\.)?twitch\.tv/(?:[\w-]+/)?v(?:ideos?)?/\d+', re.I)
CHUNK = 8192

log = logging.getLogger('twitch.py')
out_lock = threading.Lock()


def reply(msg):
    with out_lock:
        sys.stdout.write(json.dumps(msg) + '\n')
        sys.stdout.flush()


class Served:
    """One stream and the local HTTP server mpv reads it from."""

    def __init__(self, stream, name):
        self.stream = stream
        self.name = name
        self.lock = threading.Lock()
        self.closed = False
        # Opened right away, so the first segments download while mpv starts up.
        self.fd = stream.open()
        served = self

        class Handler(http.server.BaseHTTPRequestHandler):
            protocol_version = 'HTTP/1.0'

            def do_GET(self):
                fd = served.take()
                if fd is None:
                    self.send_error(503)
                    return
                self.send_response(200)
                self.send_header('Content-Type', 'video/MP2T')
                self.end_headers()
                try:
                    while True:
                        data = fd.read(CHUNK)
                        if not data:
                            break
                        self.wfile.write(data)
                except OSError as e:  # mpv went away, or the stream ended or was closed
                    log.debug('stream output stopped: %s', e)
                finally:
                    fd.close()

            def log_message(self, fmt, *args):
                log.debug(fmt, *args)

        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.server.daemon_threads = True
        self.url = f'http://127.0.0.1:{self.server.server_address[1]}/'
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def take(self):
        """The stream for a request: the prepared one first, a fresh one if mpv reconnects."""
        with self.lock:
            if self.closed:
                return None
            fd, self.fd = self.fd, None
            if fd is None:
                log.info('mpv reconnected, reopening the stream')
                try:
                    fd = self.stream.open()
                except Exception as e:
                    log.warning('reopening failed: %s', e)
                    return None
            self.current = fd
            return fd

    def close(self):
        with self.lock:
            self.closed = True
            for fd in (self.fd, getattr(self, 'current', None)):
                if fd is not None:
                    try:
                        fd.close()
                    except Exception:
                        pass
        self.server.shutdown()
        self.server.server_close()


class Worker:
    def __init__(self):
        self.session = Streamlink()
        self.session.set_option('stream-segment-threads', 2)
        # Loads the Twitch plugin now instead of on the first stream.
        self.session.resolve_url('https://www.twitch.tv/pi_cast')
        self.served = None
        threading.Thread(target=self.warm_up, daemon=True).start()

    def warm_up(self):
        """Asks for an offline channel once: the first real stream then skips the
        code paths and connections set up on first use (3.6 -> 2.8 s on a PC)."""
        try:
            self.session.streams('https://www.twitch.tv/pi_cast')
        except Exception as e:
            log.debug('warm-up: %s', e)

    def close(self):
        if self.served:
            served, self.served = self.served, None
            served.close()

    def open(self, url, quality, start):
        self.close()
        self.session.set_option('hls-start-offset', float(start) if start and VOD.match(url) else 0.0)
        streams = self.session.streams(url)
        if not streams:
            raise RuntimeError(f'No playable streams found on this URL: {url}')
        name = next((q for q in quality.split(',') if q in streams), None)
        if name is None:
            raise RuntimeError(f'none of {quality} in {", ".join(streams)}')
        log.info('serving %s (%s)', url, name)
        self.served = Served(streams[name], name)
        return self.served.url


def main():
    log_config(stream=sys.stderr, level='info', format='[{name}][{levelname}] {message}', style='{')
    worker = Worker()
    reply({'ready': True})
    for line in sys.stdin:
        try:
            req = json.loads(line)
        except ValueError:
            continue
        rid = req.get('id')
        try:
            if req.get('cmd') == 'open':
                url = worker.open(req['url'], req.get('quality') or 'best', req.get('start') or 0)
                reply({'id': rid, 'ok': True, 'url': url})
            elif req.get('cmd') == 'close':
                worker.close()
                reply({'id': rid, 'ok': True})
            else:
                reply({'id': rid, 'ok': False, 'error': f'unknown command {req.get("cmd")!r}'})
        except Exception as e:
            reply({'id': rid, 'ok': False, 'error': str(e) or type(e).__name__})
    worker.close()


if __name__ == '__main__':
    main()
