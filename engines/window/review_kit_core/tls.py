# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""TLS for a live review, with the library that comes with Python (OpenSSL). Nothing here encrypts anything itself.

Two editors have no certificate that the other one knows. So the one that invites makes a key and a certificate for this one
review, and the fingerprint of it goes into the code. The other end takes no other certificate. Python can use a certificate but
not make one: that is what the first half is for, a P-256 key and an X.509 certificate signed with it. OpenSSL checks both when
it loads them.

A studio that has certificates for its computers names them in ReviewKit/settings.json, and a colleague with only a browser is
then on https:

  "certificate": { "file": "C:/certs/{computer}.pem", "key": "C:/certs/{computer}.key", "name": "{computer}.studio.example" }
"""
import base64
import hashlib
import os
import secrets
import socket
import tempfile

try:
    import ssl
except ImportError:  # an editor whose Python was built without it: there is no live review then
    ssl = None

PRINT = 16  # bytes of the fingerprint that go into a code


# ---------- a key and a certificate for one review ----------

P = 2 ** 256 - 2 ** 224 + 2 ** 192 + 2 ** 96 - 1  # the curve P-256 (FIPS 186)
N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
G = (0x6B17D1F2E12C4247F8BCE6E563A440F277037D812DEB33A0F4A13945D898C296, 0x4FE342E2FE1A7F9B8EE7EB4A7C0F9E162BCE33576B315ECECBB6406837BF51F5)


def _add(a, b):
    if a is None or b is None:
        return a or b
    if a[0] == b[0] and (a[1] + b[1]) % P == 0:
        return None
    slope = (3 * a[0] * a[0] - 3) * pow(2 * a[1], -1, P) if a == b else (b[1] - a[1]) * pow(b[0] - a[0], -1, P)
    x = (slope * slope - a[0] - b[0]) % P
    return x, (slope * (a[0] - x) - a[1]) % P


def _times(k, point):
    out = None
    while k:
        if k & 1:
            out = _add(out, point)
        point, k = _add(point, point), k >> 1
    return out


def _der(tag, *parts):
    body = b"".join(parts)
    n = len(body)
    size = bytes([n]) if n < 128 else bytes([129, n]) if n < 256 else bytes([130, n >> 8, n & 255])
    return bytes([tag]) + size + body


def _int(n):
    return _der(2, n.to_bytes(n.bit_length() // 8 + 1, "big"))


def make():
    """(certificate, key), both as PEM. Good for this review only: nothing keeps them."""
    key = secrets.randbelow(N - 1) + 1
    x, y = _times(key, G)
    point = b"\x04" + x.to_bytes(32, "big") + y.to_bytes(32, "big")
    curve = _der(0x30, bytes.fromhex("06072a8648ce3d0201"), bytes.fromhex("06082a8648ce3d030107"))  # an EC key, on P-256
    sha = _der(0x30, bytes.fromhex("06082a8648ce3d040302"))  # ECDSA with SHA-256
    name = _der(0x30, _der(0x31, _der(0x30, bytes.fromhex("0603550403"), _der(0x0C, b"BetterArtifacts live review"))))
    # Who takes it goes by the fingerprint and never by the clock: two computers can disagree about the day.
    days = _der(0x30, _der(0x17, b"200101000000Z"), _der(0x18, b"99991231235959Z"))
    body = _der(0x30, _der(0xA0, _int(2)), _int(secrets.randbits(120) + 1), sha, name, days, name, _der(0x30, curve, _der(3, b"\0" + point)))
    r = s = 0
    while not r or not s:
        k = secrets.randbelow(N - 1) + 1
        r = _times(k, G)[0] % N
        s = pow(k, -1, N) * (int.from_bytes(hashlib.sha256(body).digest(), "big") + r * key) % N
    certificate = _der(0x30, body, sha, _der(3, b"\0" + _der(0x30, _int(r), _int(s))))
    private = _der(0x30, _int(0), curve, _der(4, _der(0x30, _int(1), _der(4, key.to_bytes(32, "big")), _der(0xA1, _der(3, b"\0" + point)))))
    pem = lambda what, raw: "-----BEGIN %s-----\n%s-----END %s-----\n" % (what, base64.encodebytes(raw).decode("ascii"), what)
    return pem("CERTIFICATE", certificate), pem("PRIVATE KEY", private)


def fingerprint(certificate):
    """Of a certificate as it goes over the line (DER)."""
    return hashlib.sha256(certificate).digest()[:PRINT]


# ---------- the two ends ----------

def named(setting):
    """The studio's own certificate, as (file, key, name) for this computer, or None."""
    if not isinstance(setting, dict) or not setting.get("file"):
        return None
    fill = lambda t: os.path.expandvars(str(t or "").replace("{computer}", socket.gethostname().split(".")[0]))
    return fill(setting["file"]), fill(setting.get("key")) or None, fill(setting.get("name"))


def serving(own=None):
    """(context, fingerprint) for the end that invites. own: named()'s answer. Raises OSError or ValueError where that can't be read."""
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    if own:
        context.load_cert_chain(own[0], own[1], password=lambda: "")  # one with a password can't be used: nobody is asked for it
        with open(own[0], encoding="ascii", errors="replace") as f:
            text = f.read()
        first = text[text.index("-----BEGIN CERTIFICATE-----"):]
        return context, fingerprint(ssl.PEM_cert_to_DER_cert(first[:first.index("-----END CERTIFICATE-----") + 25]))
    certificate, key = make()
    where, path = tempfile.mkstemp(prefix="review-", suffix=".pem")  # OpenSSL reads it from a file: only this person can open it, for a moment
    try:
        with os.fdopen(where, "w") as f:
            f.write(key + certificate)
        context.load_cert_chain(path)
    finally:
        os.remove(path)
    return context, fingerprint(ssl.PEM_cert_to_DER_cert(certificate))


def visiting():
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.check_hostname, context.verify_mode = False, ssl.CERT_NONE  # the fingerprint in the code says more than any name: Secure checks it before a word is said
    return context


class Secure:
    """A socket with TLS around it, asked and never waited for. expect: the fingerprint that the other end has to have.

    OpenSSL never touches the socket here: it gets the bytes and gives them. When it writes to a socket by itself and the other end is
    gone, it keeps that error for later, and the next connection of the same program, another guest's, is told of it and falls."""

    def __init__(self, sock, context, server, expect=None):
        self.sock, self.expect, self.up, self.out, self.ending = sock, expect, False, bytearray(), None
        self.come, self.go = ssl.MemoryBIO(), ssl.MemoryBIO()
        self.tls = context.wrap_bio(self.come, self.go, server_side=server)
        sock.setblocking(False)

    def flush(self):
        """Sends what waits. BlockingIOError while the network has enough."""
        self.out += self.go.read()
        while self.out:
            del self.out[:self.sock.send(self.out[:262144])]
        if self.ending is not None:
            how, self.ending = self.ending, None
            self.sock.shutdown(how)

    def _do(self, what, *args):
        try:
            if not self.up:
                self.tls.do_handshake()
                if self.expect is not None and fingerprint(self.tls.getpeercert(True) or b"") != self.expect:
                    raise ConnectionError("another certificate")
                self.up = True
            return getattr(self.tls, what)(*args)
        except (ssl.SSLWantReadError, ssl.SSLWantWriteError):
            raise BlockingIOError() from None
        finally:
            try:
                self.flush()  # a word of the handshake, or why it ended
            except BlockingIOError:
                pass

    def _turn(self, what, *args):
        """What came is taken in until there is an answer. b"" when the other end is gone."""
        while True:
            try:
                return self._do(what, *args)
            except BlockingIOError:
                part = self.sock.recv(262144)  # raises the same when there is nothing yet
                if not part:
                    return b""
                self.come.write(part)
            except (ssl.SSLZeroReturnError, ssl.SSLEOFError):
                return b""

    def recv(self, size):
        try:
            self.flush()
        except BlockingIOError:
            pass
        return self._turn("read", size)

    def send(self, data):
        self.flush()
        return self._turn("write", data[:262144]) or 0

    def fileno(self):
        return self.sock.fileno()

    def version(self):
        return self.tls.version()

    def shutdown(self, how):
        """Says that this was all, once it is on its way."""
        self.ending = how
        try:
            self._do("unwrap")
        except BlockingIOError:
            pass

    def setsockopt(self, *a):
        self.sock.setsockopt(*a)

    def getsockopt(self, *a):
        return self.sock.getsockopt(*a)

    def setblocking(self, on):
        pass  # it never waits

    def close(self):
        try:
            self.flush()
        except OSError:
            pass
        self.sock.close()
