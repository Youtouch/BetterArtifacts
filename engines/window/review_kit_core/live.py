# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Two or more editors talking to each other on the studio's own network. Plain Python, nothing of an engine in it.

One editor listens, the others connect to it with a code. The code holds the addresses of the first computer, a port and a
key made for this one time. There is no server in between and nothing to install or sign in to. Nothing listens before
someone asks for a code, and it stops when they leave.

Two editors talk over TLS (tls.py). The code holds the fingerprint of the first computer's certificate, and the key that says who
was invited.

Someone without the engine opens the first computer's address in a web browser. The same door then hands out join.html, which
knows nothing of any review, and talks to it over a WebSocket (web/join.js is the other end). A browser takes no certificate
that it doesn't know, so that is https only where the studio has given one. For the others every message is also scrambled and
signed here, with SHAKE-256 from Python's own library and keys that both ends make from the code's key and two fresh random
numbers. Editors do the same inside TLS: there it only shows that the other one has the key.

Everything here is asked, never waited for: poll() is called once every turn of the editor and returns at once.
"""
import base64
import collections
import hashlib
import hmac
import io
import json
import os
import socket
import struct
import time

from . import tls

PORTS = range(41780, 41800)  # the first one that is free: a firewall can be told
HELLO = b"RKLIVE2\n"
MOST_GUESTS = 8
FRAME = 4 * 1024 * 1024
PIECE = 256 * 1024
SILENT = 300.0  # seconds without a word: an editor says nothing while a game starts or a question is on screen
EVERY = 5.0


class Refused(Exception):
    """A sentence for the person who tries to connect."""


# ---------- the code ----------

def addresses():
    """This computer's own addresses on its networks, the VPN's too. Asks the routing table only: nothing is sent."""
    out = []
    for far in ("10.255.255.255", "172.31.255.255", "192.168.255.255", "100.127.255.255", "203.0.113.1"):
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect((far, 9))
            here = s.getsockname()[0]
            if here not in out and not here.startswith(("0.", "127.")):
                out.append(here)
        except OSError:
            pass
        finally:
            s.close()
    return out[:6] or ["127.0.0.1"]


def write_code(hosts, port, key, seal):
    """seal: the fingerprint of the certificate."""
    raw = struct.pack(">BH", 2, port) + key + seal + b"".join(socket.inet_aton(h) for h in hosts)
    return "RKU-" + base64.urlsafe_b64encode(raw + hashlib.blake2b(raw, digest_size=2).digest()).decode("ascii").rstrip("=")


def read_code(text):
    """(addresses, port, key, fingerprint). Raises Refused with what is wrong."""
    text = "".join(str(text or "").split()).rpartition("#")[2]  # a browser's link has the code in it
    if text.startswith("BALIVE1"):
        raise Refused("That code is from a review in a web browser. Here you need the code from a colleague's editor, which starts with RKU-.")
    if not text.startswith("RKU-"):
        raise Refused("That isn't a live review code. It starts with RKU-.")
    body = text[4:]
    try:
        raw = base64.b64decode(body + "=" * (-len(body) % 4), altchars=b"-_", validate=True)
    except ValueError:
        raw = b""
    raw, check = raw[:-2], raw[-2:]
    if len(raw) < 23 or (len(raw) - 19) % 4 or hashlib.blake2b(raw, digest_size=2).digest() != check:
        raise Refused("That code is not complete. Copy it again, from the first letter to the last.")
    version, port = struct.unpack(">BH", raw[:3])
    if version != 2:
        raise Refused("That code is from %s version of BetterArtifacts. Get the same version as your colleague." % ("a newer" if version > 2 else "an older"))
    if len(raw) < 39:
        raise Refused("That code is not complete. Copy it again, from the first letter to the last.")
    return [socket.inet_ntoa(raw[i:i + 4]) for i in range(35, len(raw), 4)], port, raw[3:19], raw[19:35]


# ---------- one connection ----------

class Line:
    """One end of a connection. send() and send_file() queue, poll() moves what can be moved and gives what came."""

    def __init__(self, sock, key, hosting, early=b""):
        """early: what was read already, to find out who is there."""
        self.sock, self.key, self.hosting = sock, key, hosting
        self.mine, self.theirs = os.urandom(16), None
        self.got, self.out, self.queue = bytearray(early), bytearray(HELLO + self.mine), collections.deque()
        self.sent, self.taken, self.heard, self.spoke, self.open, self.why = 0, 0, time.monotonic(), time.monotonic(), True, ""
        sock.setblocking(False)
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass

    @property
    def ready(self):
        return self.theirs is not None

    def close(self, why=""):
        if self.open:
            self.open, self.why = False, why
            try:
                self.sock.close()
            except OSError:
                pass
        self.queue.clear()

    # what goes out
    def send(self, message):
        text = b"\0" + json.dumps(message).encode("ascii")
        if len(text) <= FRAME:  # the other end takes a longer one for a stranger's
            self.queue.append(text)

    def send_file(self, name, path):
        """path: a file, or the bytes themselves"""
        self.queue.append((name, path, 0))

    def drop_files(self, like):
        """Takes back files that were not begun yet: like(name)."""
        self.queue = collections.deque(x for x in self.queue if isinstance(x, bytes) or x[2] or not like(x[0]))

    def keys(self):
        first, second = (self.theirs, self.mine) if self.hosting else (self.mine, self.theirs)  # the guest's number first, on both ends
        make = lambda what: hashlib.shake_256(b"BetterArtifacts live 2" + self.key + first + second + what).digest(64)
        out, into = (b"host", b"guest") if self.hosting else (b"guest", b"host")
        self.lock, self.unlock = make(out), make(into)

    @staticmethod
    def scramble(key, number, data):
        stream = hashlib.shake_256(key[:32] + struct.pack(">Q", number)).digest(len(data))
        return (int.from_bytes(data, "big") ^ int.from_bytes(stream, "big")).to_bytes(len(data), "big")

    @staticmethod
    def sign(key, number, data):
        return hashlib.shake_256(key[32:] + struct.pack(">Q", number) + data).digest(16)  # the key first is safe with this one: it can't be continued from outside

    def pack(self, plain):
        body = self.scramble(self.lock, self.sent, plain)
        self.out += struct.pack(">I", len(body)) + self.sign(self.lock, self.sent, body) + body
        self.sent += 1

    def fill(self):
        """Packs what waits, a little at a time, so that a big file never stands in memory."""
        while self.queue and len(self.out) < 2 * PIECE:
            x = self.queue[0]
            if isinstance(x, bytes):
                self.queue.popleft()
                self.pack(x)
                continue
            name, path, at = x
            try:
                with (io.BytesIO(path) if isinstance(path, bytes) else open(path, "rb")) as f:
                    f.seek(at)
                    part = f.read(PIECE)
                    last = f.tell() >= f.seek(0, 2)
            except OSError:
                part, last = b"", True  # gone since: the other end sees that a picture is missing
            label = json.dumps([name, last]).encode("ascii")
            self.pack(b"\1" + struct.pack(">H", len(label)) + label + part)
            if last:
                self.queue.popleft()
            else:
                self.queue[0] = (name, path, at + len(part))

    # both ways, once a turn
    def poll(self):
        """[message, or (name, bytes, last) of a file]. A broken connection closes itself."""
        if not self.open:
            return []
        try:
            for _ in range(16):
                part = self.sock.recv(262144)
                if not part:
                    self.close("gone")
                    break
                self.took(part)
                self.heard = time.monotonic()
                if len(self.got) > 2 * FRAME:
                    break
        except (BlockingIOError, InterruptedError):
            pass
        except OSError as error:
            self.close("lost: %s" % error)
        out = self.read()
        if not self.open:
            return out
        now = time.monotonic()
        if self.ready:
            if now - self.spoke > EVERY and not self.queue:
                self.send({"k": "here"})
            self.fill()
        if now - self.heard > SILENT:
            self.close("silent")
            return out
        try:
            for _ in range(16):
                if not self.waits():
                    break
                self.give()
                self.spoke = now
                if self.ready:
                    self.fill()
        except (BlockingIOError, InterruptedError):
            pass
        except OSError as error:
            self.close("lost: %s" % error)
        return out

    def waits(self):
        return bool(self.out)

    def took(self, part):
        self.got += part

    def give(self):
        del self.out[:self.sock.send(self.out[:262144])]

    def read(self):
        if not self.ready:
            if not HELLO.startswith(bytes(self.got[:len(HELLO)])):
                self.close("stranger")
                return []
            if len(self.got) < len(HELLO) + 16:
                return []
            self.theirs = bytes(self.got[len(HELLO):len(HELLO) + 16])
            del self.got[:len(HELLO) + 16]
            self.keys()
        out = []
        while len(self.got) >= 20:
            size = struct.unpack(">I", self.got[:4])[0]
            if size > FRAME or size < 1:
                self.close("stranger")
                break
            if len(self.got) < 20 + size:
                break
            sign, body = bytes(self.got[4:20]), bytes(self.got[20:20 + size])
            del self.got[:20 + size]
            if not hmac.compare_digest(sign, self.sign(self.unlock, self.taken, body)):
                self.close("stranger")  # another key, or changed on the way
                break
            plain = self.scramble(self.unlock, self.taken, body)
            self.taken += 1
            try:
                if plain[:1] == b"\0":
                    m = json.loads(plain[1:].decode("ascii"))
                    if isinstance(m, dict) and isinstance(m.get("k"), str) and m["k"] != "here":
                        out.append(m)
                else:
                    n = struct.unpack(">H", plain[1:3])[0]
                    name, last = json.loads(plain[3:3 + n].decode("ascii"))
                    out.append((str(name), plain[3 + n:], bool(last)))
            except (ValueError, TypeError, struct.error):
                self.close("stranger")
                break
        return out


class WebLine(Line):
    """The same, to a web browser: the bytes travel in a WebSocket's frames (RFC 6455)."""

    def __init__(self, sock, key, hosting, early=b""):
        super().__init__(sock, key, hosting)
        self.raw, self.wrapped = bytearray(), bytearray()
        self.took(early)

    def took(self, part):
        self.raw += part
        while len(self.raw) >= 6:
            kind, size, at = self.raw[0] & 15, self.raw[1] & 127, 2
            if not self.raw[1] & 128:
                return self.close("stranger")  # a browser always masks
            if size >= 126:
                at = 4 if size == 126 else 10
                if len(self.raw) < at + 4:
                    return
                size = int.from_bytes(self.raw[2:at], "big")
            if size > FRAME + 64:
                return self.close("stranger")
            if len(self.raw) < at + 4 + size:
                return
            mask, body = bytes(self.raw[at:at + 4]), bytes(self.raw[at + 4:at + 4 + size])
            del self.raw[:at + 4 + size]
            if kind == 8:
                return self.close("gone")
            if kind in (0, 2) and size:
                self.got += (int.from_bytes(body, "big") ^ int.from_bytes((mask * (size // 4 + 1))[:size], "big")).to_bytes(size, "big")

    def waits(self):
        return bool(self.out or self.wrapped)

    def give(self):
        if not self.wrapped:
            part = bytes(self.out[:65000])
            del self.out[:len(part)]
            self.wrapped += (struct.pack(">BB", 130, len(part)) if len(part) < 126 else struct.pack(">BBH", 130, 126, len(part))) + part
        del self.wrapped[:self.sock.send(self.wrapped)]


class Caller:
    """Someone at the door who hasn't said yet what they are: an editor, a browser that wants the page, or a stranger."""

    def __init__(self, sock, page, context, https):
        """context: for TLS. https: the certificate is one that browsers know, so nothing is said without it."""
        self.context, self.https, self.sealed = context, https, False
        self.sock, self.page, self.got, self.out, self.since, self.open, self.last = sock, page, bytearray(), bytearray(), time.monotonic(), True, False
        sock.setblocking(False)

    def close(self):
        self.open = False
        try:
            self.sock.close()
        except OSError:
            pass

    def poll(self):
        """None while it isn't clear, or (Line or WebLine, what was read too much of) for one who may stay."""
        if time.monotonic() - self.since > (30 if self.last else 10):
            return self.close()
        try:
            if self.out:
                del self.out[:self.sock.send(self.out[:262144])]
                if self.last and not self.out:
                    self.sock.shutdown(socket.SHUT_WR)
                return None
            if self.context:  # the first byte says whether it is TLS
                first = self.sock.recv(1, socket.MSG_PEEK)
                if first == b"\x16":
                    self.sock, self.sealed = tls.Secure(self.sock, self.context, True), True
                self.context = None
            part = self.sock.recv(65536)
            if not part:
                return self.close()
            if self.last:
                return None
            self.got += part
        except (BlockingIOError, InterruptedError):
            return None
        except OSError:
            return self.close()
        if not self.sealed and (self.https or not b"GET ".startswith(bytes(self.got[:4]))):
            return self.close()  # an editor comes over TLS, or not at all
        if HELLO.startswith(bytes(self.got[:len(HELLO)])):
            return (Line, bytes(self.got)) if len(self.got) >= len(HELLO) else None
        if not b"GET ".startswith(bytes(self.got[:4])) or len(self.got) > 16384:
            return self.close()
        head, end, rest = bytes(self.got).partition(b"\r\n\r\n")
        return self.web(head, rest) if end else None

    def web(self, head, rest):
        lines = head.decode("latin-1").split("\r\n")
        path = lines[0].split(" ")[1:2] if self.page else []
        said = {k.strip().lower(): v.strip() for k, _, v in (x.partition(":") for x in lines[1:])}
        if path == ["/live"] and said.get("upgrade", "").lower() == "websocket" and said.get("sec-websocket-key"):
            sign = base64.b64encode(hashlib.sha1((said["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode("latin-1")).digest()).decode("ascii")
            try:  # so short that it always fits
                self.sock.send(("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: %s\r\n\r\n" % sign).encode("ascii"))
            except OSError:
                return self.close()
            return WebLine, rest
        body = self.page if path == ["/"] else b""
        self.out += ("HTTP/1.1 %s\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: %d\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n"
                     "X-Content-Type-Options: nosniff\r\nX-Frame-Options: DENY\r\nConnection: close\r\n\r\n" % ("200 OK" if body else "404 Not Found", len(body))).encode("ascii") + body
        self.last = True
        return None


def web_links(code, name=""):
    """The addresses a browser can open, the likeliest first. What stands after # never leaves the browser. name: what the studio's certificate is for."""
    places, port = read_code(code)[:2]
    return ["https://%s:%d/#%s" % (name, port, code)] if name else ["http://%s:%d/#%s" % (place, port, code) for place in places]


# ---------- the two ends ----------

class Host:
    """The editor that invites. poll() gives [("in", guest, name) | ("got", guest, message) | ("file", guest, name, bytes, last) | ("out", guest, name)]."""

    def __init__(self, name, ports=PORTS, reach="0.0.0.0", page=b"", own=None):
        """reach: 127.0.0.1 lets only this computer in, for a check. page: what a browser gets that opens the address. own: tls.named()'s
        answer, where the studio has a certificate for this computer."""
        if not tls.ssl:
            raise Refused("This editor's Python has no TLS, which a live review needs.")
        try:
            self.context, self.seal = tls.serving(own)
        except (OSError, ValueError) as error:
            raise Refused("The certificate that your studio's settings name can't be used: %s" % error)
        self.https = own[2] if own else ""
        self.name, self.key, self.lines, self.names, self.last = name, os.urandom(16), {}, {}, 0
        self.page, self.callers, self.web = page, [], set()  # web: the guests with only a browser
        self.door = None
        for port in ports:
            door = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            if os.name == "nt":  # on Windows two programs could share a port otherwise
                door.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            else:  # Linux and Mac keep a port for a minute after a review ended; this takes it again, and never one in use
                door.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            try:
                door.bind((reach, port))
                door.listen(8)
            except OSError:
                door.close()
                continue
            door.setblocking(False)
            self.door, self.port = door, port
            break
        if not self.door:
            raise Refused("None of the ports %d to %d is free on this computer." % (ports[0], ports[-1]))
        self.code = write_code(addresses(), self.port, self.key, self.seal)

    def poll(self):
        out = []
        try:
            while True:
                sock, _ = self.door.accept()
                if len(self.lines) + len(self.callers) >= MOST_GUESTS * 4:
                    sock.close()
                    continue
                self.callers.append(Caller(sock, self.page, self.context, bool(self.https)))
        except (BlockingIOError, InterruptedError):
            pass
        except OSError:
            pass
        for caller in list(self.callers):
            who = caller.poll()
            if who:
                self.last += 1
                self.lines[self.last] = who[0](caller.sock, self.key, True, who[1])
                self.lines[self.last].since = time.monotonic()
            if who or not caller.open:
                self.callers.remove(caller)
        for id_, line in list(self.lines.items()):
            for m in line.poll():
                if id_ in self.names:
                    out.append(("got", id_, m) if isinstance(m, dict) else ("file", id_) + m)
                elif isinstance(m, dict) and m["k"] == "hi":
                    name = clean_name(m.get("name"))
                    taken = [self.name.lower()] + [n.lower() for n in self.names.values()]
                    if name.lower() in taken:
                        line.send({"k": "no", "why": "%s is already in this review. Join with another name, like %s 2." % (name, name)})
                        line.leaving = time.monotonic()
                    elif len(self.names) >= MOST_GUESTS:
                        line.send({"k": "no", "why": "This review is full: %d people is the most." % (MOST_GUESTS + 1)})
                        line.leaving = time.monotonic()
                    else:
                        self.names[id_] = name
                        if m.get("web"):
                            self.web.add(id_)
                        line.send({"k": "hi", "name": self.name})
                        out.append(("in", id_, name))
            late = id_ not in self.names and time.monotonic() - line.since > 10
            if late or getattr(line, "leaving", 0) and time.monotonic() - line.leaving > 1:
                line.close("late")
            if not line.open:
                del self.lines[id_]
                self.web.discard(id_)
                if id_ in self.names:
                    out.append(("out", id_, self.names.pop(id_)))
        return out

    def send(self, id_, message):
        if id_ in self.names:
            self.lines[id_].send(message)

    def send_file(self, id_, name, path):
        if id_ in self.names:
            self.lines[id_].send_file(name, path)

    def close(self):
        farewell(self.lines.values())
        for caller in self.callers:
            caller.close()
        self.lines, self.names, self.callers = {}, {}, []
        if self.door:
            self.door.close()
            self.door = None


class Guest:
    """The editor that joins. poll() gives [("in", host's name) | ("got", message) | ("file", name, bytes, last) | ("out", why)]."""

    def __init__(self, name, code, wait=10.0):
        self.name, self.host, self.line, self.why, self.over = clean_name(name), "", None, "", False
        self.places, self.port, key, seal = read_code(code)
        if not tls.ssl:
            raise Refused("This editor's Python has no TLS, which a live review needs.")
        context = tls.visiting()
        self.until, self.tries = time.monotonic() + wait, []
        for place in self.places + (["127.0.0.1"] if "127.0.0.1" not in self.places else []):  # the last one: two editors on one computer
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.setblocking(False)
            s.connect_ex((place, self.port))
            self.tries.append(Line(tls.Secure(s, context, False, seal), key, False))

    def poll(self):
        if self.over:
            return []
        if not self.line:
            return self.knock()
        out = []
        for m in self.line.poll():
            if not self.host:
                if isinstance(m, dict) and m["k"] == "hi":
                    self.host = clean_name(m.get("name"))
                    out.append(("in", self.host))
                elif isinstance(m, dict) and m["k"] == "no":
                    return self.end(str(m.get("why"))[:200])
            elif isinstance(m, tuple):
                out.append(("file",) + m)
            elif m["k"] == "bye":
                return out + self.end("%s ended the live review." % self.host)
            else:
                out.append(("got", m))
        if not self.line.open:
            return out + self.end("The connection to %s was lost." % (self.host or "the other computer"))
        return out

    def knock(self):
        """Every address at once: the first that answers with the right key is the one."""
        import select
        alive = [t for t in self.tries if t.open]
        writable, broken = [], []
        if alive:
            try:
                _, writable, broken = select.select([], [t.sock for t in alive], [t.sock for t in alive], 0)
            except (OSError, ValueError):
                pass
        for t in alive:
            if t.sock in broken or t.sock in writable and t.sock.getsockopt(socket.SOL_SOCKET, socket.SO_ERROR):
                t.close("nobody")
            elif t.sock in writable:
                t.poll()
                if t.ready and t.open:
                    self.line = t
                    t.send({"k": "hi", "name": self.name})
                    for other in self.tries:
                        if other is not t:
                            other.close()
                    self.tries = []
                    return []
        if time.monotonic() > self.until or not any(t.open for t in self.tries):
            return self.end("Nobody answered at %s, port %d. Is the review still open there, are you both on the same network or VPN, and does that computer's firewall let the editor be reached?" % (" or ".join(self.places), self.port))
        return []

    def end(self, why):
        for t in self.tries:
            t.close()
        if self.line:
            self.line.close()
        self.over, self.why = True, why
        return [("out", why)]

    def send(self, message):
        if self.line and self.host:
            self.line.send(message)

    def send_file(self, name, path):
        if self.line and self.host:
            self.line.send_file(name, path)

    def close(self):
        if self.line and self.line.open:
            farewell([self.line])
        for t in self.tries:
            t.close()
        self.over = True


def clean_name(name):
    text = " ".join("".join(c for c in str(name or "") if c.isprintable()).split())
    return text[:40] or "Guest"


def farewell(lines):
    for line in lines:
        if line.open and line.ready:
            line.queue.clear()
            line.send({"k": "bye"})
            line.poll()
        line.close()
