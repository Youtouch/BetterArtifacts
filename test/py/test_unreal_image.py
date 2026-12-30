"""tools/unreal-real/image.py against a small registry of our own: who gets the token, what is left out, and what goes wrong on the way."""
import gzip, hashlib, http.server, io, json, os, subprocess, sys, tarfile, tempfile, threading

here = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(here, "..", "..", "tools", "unreal-real", "image.py")


def layer(files):
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w") as t:
        for name, text in files.items():
            i = tarfile.TarInfo(name)
            i.size, i.uid, i.gid, i.mode = len(text), os.getuid(), os.getgid(), 0o755
            t.addfile(i, io.BytesIO(text.encode()))
    return gzip.compress(raw.getvalue())


E = "home/ue4/UnrealEngine/Engine/"
LAYERS = [layer({E + "Binaries/Linux/UnrealEditor": "one", E + "Binaries/Linux/UnrealEditor.debug": "big", E + "Source/x.h": "text", E + "Plugins/FX/Niagara/Source/a.h": "text", E + "Plugins/FX/Niagara/Content/a.uasset": "asset", "etc/old": "old"}),
          layer({E + "Binaries/Linux/UnrealEditor": "two", "etc/.wh.old": "", "etc/new": "new"})]
SUMS = ["sha256:" + hashlib.sha256(x).hexdigest() for x in LAYERS]
GOT, SPOIL = [], {"times": 1}


class Server(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def give(self, code, data=b"", **more):
        self.send_response(code)
        for k, v in more.items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        key = self.headers.get("Authorization") or ""
        GOT.append((self.path.split("?")[0], key))
        if self.path.startswith("/token"):
            import base64
            return self.give(200, b'{"token":"pass"}') if base64.b64decode(key[6:]) == b"token:secret-token" else self.give(403)
        if self.path.startswith("/store/"):
            n = int(self.path[7:])
            data = LAYERS[n]
            if n == 0 and SPOIL["times"]:
                SPOIL["times"] -= 1
                data = data[:len(data) // 2]
            return self.give(200, data)
        if key != "Bearer pass":
            return self.give(401)
        if self.path.endswith("/manifests/dev-slim-9.9"):
            return self.give(200, json.dumps({"manifests": [{"digest": "sha256:m", "platform": {"os": "linux", "architecture": "amd64"}}]}).encode())
        if self.path.endswith("/manifests/sha256:m"):
            return self.give(200, json.dumps({"layers": [{"digest": s, "size": len(x), "mediaType": "application/vnd.oci.image.layer.v1.tar+gzip"} for s, x in zip(SUMS, LAYERS)]}).encode())
        if "/blobs/" in self.path:
            return self.give(307, Location="/store/%d" % SUMS.index(self.path.split("/blobs/")[1]))
        self.give(404)


server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Server)
threading.Thread(target=server.serve_forever, daemon=True).start()


def run(token, *tags):
    to = tempfile.mkdtemp()
    env = dict(os.environ, RK_REGISTRY="http://127.0.0.1:%d" % server.server_port, EPIC_PACKAGES_TOKEN=token, no_proxy="127.0.0.1")
    r = subprocess.run([sys.executable, SCRIPT, to] + list(tags), env=env, capture_output=True, text=True)
    return to, r


to, r = run("secret-token", "dev-slim-9.9.1", "dev-slim-9.9")
assert r.returncode == 0, r.stdout + r.stderr
assert "The image is dev-slim-9.9" in r.stdout and "Layer 1, again" in r.stdout, r.stdout
there = sorted(os.path.relpath(os.path.join(at, f), to) for at, _, fs in os.walk(to) for f in fs)
assert there == ["etc/new", E + "Binaries/Linux/UnrealEditor", E + "Plugins/FX/Niagara/Content/a.uasset"], there
with open(os.path.join(to, E, "Binaries/Linux/UnrealEditor")) as f:
    assert f.read() == "two"
assert "secret-token" not in r.stdout + r.stderr
assert all(not key for path, key in GOT if path.startswith("/store/")), "the server that has the layers gets no key"
assert all(key == "Bearer pass" for path, key in GOT if path.startswith("/v2/")), GOT

to, r = run("another", "dev-slim-9.9")
assert r.returncode and "The registry said no (403)" in r.stderr and "another" not in r.stdout + r.stderr, r.stderr
to, r = run("secret-token", "nothing")
assert r.returncode and "None of these tags is there: nothing" in r.stderr, r.stderr
to, r = run("", "dev-slim-9.9")
assert r.returncode and "There is no token" in r.stderr
print("unreal image ok")
