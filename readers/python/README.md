# Review Format reader for Python

One file, standard library only, Python 3.8 or newer: [`betterartifacts_format.py`](betterartifacts_format.py).
It is a second, independent reader of [Review Format 1.1](../../spec/README.md): its own JSON Schema validator
over the same [schemas](../../schemas), and it passes the [conformance suite](../../conformance/README.md).

```
python3 readers/python/betterartifacts_format.py validate examples/boss-bar-rounds/feedback.r1.json
node conformance/run.mjs -- python3 readers/python/betterartifacts_format.py summary
```

Copy the file into a Python tool (an Unreal or Blender script, a build step, a tracker bot) to read feedback:

```python
import betterartifacts_format as ba
doc = ba.load("boss-bar-r1.feedback.json")
if not ba.check(doc)["errors"]:
    s = ba.summary(doc)
    print(s["pick"], s["refs"], s["apply"])
```

Outside this repository, point it at the schemas with `BETTERARTIFACTS_SCHEMAS=/path/to/schemas`.
