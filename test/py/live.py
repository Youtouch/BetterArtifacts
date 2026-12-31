"""The connection between two editors (engines/window/review_kit_core/live.py), and what a review from another computer may hold."""
import base64
import os
import socket
import ssl
import sys
import tempfile
import time

sys.path.insert(0, sys.argv[1])
from review_kit_core import live, setup as S, studio as rules, tls  # noqa: E402

host = live.Host("Ada", page=b"<html>the door</html>")
places, port, key, seal = live.read_code(host.code)


def run(turns, *guests):
    out = []
    for _ in range(turns):
        out += [("host",) + e for e in host.poll()]
        for g in guests:
            out += [(g.name,) + e for e in g.poll()]
        time.sleep(0.002)
    return out


kim, twin = live.Guest(" Kim\n", host.code), live.Guest("ada", host.code)
seen = run(150, kim, twin)
assert ("host", "in", 1, "Kim") in seen or ("host", "in", 2, "Kim") in seen, seen
assert ("Kim", "in", "Ada") in seen
assert twin.over and "already in this review" in twin.why
id_ = next(iter(host.names))

# a big file and words of any language, whole and in order
big = os.path.join(tempfile.mkdtemp(), "big")
data = os.urandom(3 * 1024 * 1024 + 7)
with open(big, "wb") as f:
    f.write(data)
host.send_file(id_, "game:x", big)
host.send(id_, {"k": "page", "s": "山田 é"})
seen = run(200, kim)
assert b"".join(e[3] for e in seen if e[1] == "file") == data
assert [e[2]["s"] for e in seen if e[1] == "got"] == ["山田 é"]

# someone without the key, someone who isn't one of us, and a message that was changed on the way
eve = live.Guest("Eve", live.write_code(places, port, b"x" * 16, seal), wait=1)
middle = live.Guest("Mallory", live.write_code(places, port, key, b"y" * 16), wait=1)  # as if somebody answered in Ada's place
plain = socket.create_connection(("127.0.0.1", port))
plain.sendall(live.HELLO + b"r" * 16)  # an editor without TLS
odd = socket.create_connection(("127.0.0.1", port))
odd.sendall(b"\x16\x03\x01\x00\x05hello")
web = socket.create_connection(("127.0.0.1", port))
web.sendall(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
other = socket.create_connection(("127.0.0.1", port))
other.sendall(b"GET /../../setup.json HTTP/1.1\r\nHost: x\r\n\r\n")
seen = run(100, kim, eve, middle)
assert plain.recv(100) == b""
assert middle.over and "Nobody answered" in middle.why and kim.line.open, (middle.why, kim.line.why, [getattr(c, "why", "") for c in vars(host).get("calls", [])])
assert eve.over and not [e for e in seen if e[0] == "host"], seen
assert len(odd.recv(100)) < 20, "a stranger hears nothing, or that this is no TLS"
got = b"".join(iter(lambda: web.recv(4096), b""))
assert got.startswith(b"HTTP/1.1 200 OK") and got.endswith(b"\r\n\r\n<html>the door</html>") and host.code.encode() not in got, got
assert other.recv(4096).startswith(b"HTTP/1.1 404")
kim.line.fill()
kim.send({"k": "page", "s": "mine"})
kim.line.fill()
kim.line.out[-1] ^= 1
seen = run(50, kim)
assert not [e for e in seen if e[1] == "got"] and ("host", "out", id_, "Kim") in seen, seen

for text, why in (("hello", "starts with RKU-"), (host.code[:-3], "not complete"), ("RKU-" + __import__("base64").urlsafe_b64encode((lambda r: r + __import__("hashlib").blake2b(r, digest_size=2).digest())(b"\x01\xa3\x40" + b"k" * 16 + b"\x7f\0\0\1")).decode().rstrip("="), "an older version"), ("BALIVE1zabc", "web browser")):
    try:
        live.Guest("Kim", text)
        raise AssertionError(text)
    except live.Refused as error:
        assert why in str(error), error

assert live.read_code(live.web_links(host.code)[0]) == live.read_code(host.code), "a browser's link works where a code does"

# what goes over the cable between two editors is TLS, from the first byte to the last
seen_on_the_way, tap = bytearray(), socket.create_server(("127.0.0.1", 0))
tap.setblocking(False)
sam, ends = live.Guest("Samantha", live.write_code(["127.0.0.1"], tap.getsockname()[1], key, seal)), []
for _ in range(300):
    try:
        ends += [tap.accept()[0], socket.create_connection(("127.0.0.1", port))]
        [e.setblocking(False) for e in ends]
    except BlockingIOError:
        pass
    for here, there in (ends, ends[::-1]) if ends else ():
        try:
            part = here.recv(65536)
            seen_on_the_way += part
            there.sendall(part)
        except BlockingIOError:
            pass
    run(1, sam)
assert sam.host == "Ada" and seen_on_the_way[:2] == b"\x16\x03" and not any(w in seen_on_the_way for w in (b"RKLIVE", b"Samantha", key)), sam.why
assert sam.line.sock.sock.version() == "TLSv1.3"

# a studio's own certificate: a browser is on https then, and hears nothing without it
folder = tempfile.mkdtemp()
certificate, private = tls.make()
for n, text in (("ada.pem", certificate), ("ada.key", private)):
    with open(os.path.join(folder, n), "w") as f:
        f.write(text)
os.environ["CERTS"] = folder
own = tls.named({"file": "$CERTS/ada.pem", "key": "$CERTS/ada.key", "name": "{computer}.studio.example"})
assert own[2] == socket.gethostname().split(".")[0] + ".studio.example" and tls.named({}) is None
studio = live.Host("Ada", page=b"<html>the door</html>", own=own)
assert live.web_links(studio.code, studio.https) == ["https://%s:%d/#%s" % (own[2], studio.port, studio.code)]
lea, bare = live.Guest("Lea", studio.code), socket.create_connection(("127.0.0.1", studio.port))
bare.sendall(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
context = ssl.create_default_context(cadata=certificate)
context.check_hostname = False
raw = tls.Secure(socket.create_connection(("127.0.0.1", studio.port)), context, False)
asked, page, met = False, b"", []
for _ in range(200):
    met += studio.poll() + lea.poll()
    try:
        asked = asked or raw.send(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
        page += raw.recv(4096)
    except BlockingIOError:
        pass
    except OSError:
        break
    time.sleep(0.002)
assert page.endswith(b"<html>the door</html>") and bare.recv(100) == b"" and ("in", "Ada") in met, (page, met, lea.why)
# and the review itself, over the same https
sock = tls.Secure(socket.create_connection(("127.0.0.1", studio.port)), context, False)
asked, heard = False, b""
for _ in range(200):
    studio.poll()
    try:
        asked = asked or sock.send(b"GET /live HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: eA==\r\n\r\n")
        heard += sock.recv(4096)
    except BlockingIOError:
        pass
    time.sleep(0.002)
assert heard.startswith(b"HTTP/1.1 101") and live.HELLO in heard, heard
ok = {"file": "C:/certs/{computer}.pem", "name": "{computer}.studio.example"}
assert rules.clean({"certificate": ok})[0]["certificate"] == ok
assert all(rules.clean({"certificate": x})[1] for x in ("x", {}, {"file": "a"}, dict(ok, name="a b/#x"), dict(ok, more=1)))
studio.close()
for wrong in ("$CERTS/nobody.pem", "$CERTS/ada.key"):
    try:
        live.Host("Ada", own=tls.named({"file": wrong, "name": "x"}))
        raise AssertionError(wrong)
    except live.Refused as error:
        assert "can't be used" in str(error), error

# nothing listens after the end, and who tries hears why
host.close()
late = live.Guest("Kim", host.code, wait=2)
while not late.over:
    late.poll()
    time.sleep(0.01)
assert "Nobody answered" in late.why

# a review from another computer: names that are no names stay out
good = S.new_setup("game", "/Game/FX/NS_Trail", "NS_Trail")
good.update(at=[0, 0, 0], turn=[0, 0, 0], cameras=[{"id": "left", "name": "Left", "on": True, "view": {"at": [1, 2, 3], "turn": [0, 0, 0], "fov": 90}}],
            shots=[{"id": "shot-1", "label": "Shot 1", "tokens": {"width": 3, "a b": 1}, "files": {"left-000": "left-000.jpg", "left-001": "../../x.jpg"}, "frames": 2}])
sent = S.for_others(good, lambda c: None)
got = S.from_other(sent)
assert got["shots"][0]["files"] == {"left-000": "left-000.jpg"} and got["shots"][0]["tokens"] == {"width": 3}
bad = [dict(sent, asset="/Game/../../x"), dict(sent, review='"><script>'), dict(sent, source="py"), dict(sent, cameras=[{"id": '"><img src=x>'}]), dict(sent, cameras=[]),
       dict(sent, shots=[{"id": "../shot"}]), dict(sent, values=[3]), [], None, dict(sent, path=3, values="x")]
for x in bad:
    try:
        S.from_other(x)
        raise AssertionError(x)
    except S.Problem:
        pass
print("all good")
