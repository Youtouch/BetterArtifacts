"""The connection between two editors (engines/window/review_kit_core/live.py), and what a review from another computer may hold."""
import base64
import os
import socket
import sys
import tempfile
import time

sys.path.insert(0, sys.argv[1])
from review_kit_core import live, setup as S  # noqa: E402

host = live.Host("Alex", page=b"<html>the door</html>")
places, port, key = live.read_code(host.code)


def run(turns, *guests):
    out = []
    for _ in range(turns):
        out += [("host",) + e for e in host.poll()]
        for g in guests:
            out += [(g.name,) + e for e in g.poll()]
        time.sleep(0.002)
    return out


kim, twin = live.Guest(" Kim\n", host.code), live.Guest("alex", host.code)
seen = run(150, kim, twin)
assert ("host", "in", 1, "Kim") in seen or ("host", "in", 2, "Kim") in seen, seen
assert ("Kim", "in", "Alex") in seen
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
eve = live.Guest("Eve", live.write_code(places, port, b"x" * 16), wait=1)
odd = socket.create_connection(("127.0.0.1", port))
odd.sendall(b"\x16\x03\x01 hello")
web = socket.create_connection(("127.0.0.1", port))
web.sendall(b"GET / HTTP/1.1\r\nHost: x\r\n\r\n")
other = socket.create_connection(("127.0.0.1", port))
other.sendall(b"GET /../../setup.json HTTP/1.1\r\nHost: x\r\n\r\n")
seen = run(100, kim, eve)
assert eve.over and not [e for e in seen if e[0] == "host"], seen
assert odd.recv(100) == b"", "a stranger hears nothing"
got = b"".join(iter(lambda: web.recv(4096), b""))
assert got.startswith(b"HTTP/1.1 200 OK") and got.endswith(b"\r\n\r\n<html>the door</html>") and host.code.encode() not in got, got
assert other.recv(4096).startswith(b"HTTP/1.1 404")
kim.line.fill()
kim.send({"k": "page", "s": "mine"})
kim.line.fill()
kim.line.out[-1] ^= 1
seen = run(50, kim)
assert not [e for e in seen if e[1] == "got"] and ("host", "out", id_, "Kim") in seen, seen

for text, why in (("hello", "starts with RKU-"), (host.code[:-3], "not complete"), ("BALIVE1zabc", "web browser")):
    try:
        live.Guest("Kim", text)
        raise AssertionError(text)
    except live.Refused as error:
        assert why in str(error), error

assert live.read_code(live.web_links(host.code)[0]) == live.read_code(host.code), "a browser's link works where a code does"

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
