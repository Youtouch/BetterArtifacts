# python3 pack.py <pictures folder> <shots.js>: every picture as text in one script, so the page stays one file
import base64, json, os, sys
d, out = sys.argv[1:3]; url = lambda f: 'data:image/webp;base64,' + base64.b64encode(open(os.path.join(d, f), 'rb').read()).decode()
at = {}
for c in ('shooter', 'side', 'target', 'muzzle'): at.update(json.load(open(os.path.join(d, c + '.json'))))
files = sorted({v[2] for v in at.values()})
data = {'plates': {c: url(c + '.webp') for c in ('shooter', 'side', 'target', 'muzzle')}, 'pictures': [url(f) for f in files], 'frames': {k: [x, y, files.index(f)] for k, (x, y, f) in at.items()}}
open(out, 'w').write('/* Rendered by capture/scene.py: the empty yard from four cameras and, for each version and frame, the part the shot changes. */\nwindow.SHOTS=' + json.dumps(data, separators=(',', ':')) + ';\n')
print(os.path.getsize(out) // 1024, 'KB')
