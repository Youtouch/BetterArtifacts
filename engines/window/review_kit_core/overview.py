# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""One page about all reviews that were handed over, for a producer or a wall screen: what waits, for whom, since when.

Under each answer stands who submitted it, where source control knows that (proof.py).

The window writes it with "Save an overview". A build machine makes the same page without the editor:

    python Plugins/BetterArtifacts/Content/Python/review_window/overview.py ReviewKit/team reviews.html "https://tracker.example.com/browse/{task}"
"""
import datetime
import html
import os
import sys

try:
    from . import proof, rounds as R
except ImportError:  # run by itself
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import proof
    import rounds as R

ORDER = ("waiting", "changes", "notes", "approved", "closed")
PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reviews</title>
<style>
:root{color-scheme:light dark}
body{margin:0 auto;max-width:1100px;padding:24px 16px;font:15px/1.45 system-ui,sans-serif;background:light-dark(#fff,#16181d);color:light-dark(#1c1e22,#e8eaee)}
h1{margin:0;font-size:22px}p{margin:4px 0 16px;color:light-dark(#5a5f69,#a9b0bc)}
input{width:100%;box-sizing:border-box;min-height:40px;margin:0 0 12px;padding:6px 12px;border:1px solid light-dark(#b9bec8,#444a55);border-radius:8px;background:transparent;color:inherit;font:inherit}
.wide{overflow-x:auto}table{width:100%;border-collapse:collapse}th,td{padding:9px 10px;border-bottom:1px solid light-dark(#e2e5ea,#2b2f37);text-align:left;vertical-align:top}th{font-size:13px;color:light-dark(#5a5f69,#a9b0bc)}
td:first-child b{display:block}small{color:light-dark(#5a5f69,#a9b0bc)}.s{display:inline-block;padding:2px 10px;border-radius:10px;font-weight:600;font-size:13px;color:#fff;background:#5a5f69}
.s.waiting{background:#1b5a96}.s.changes,.s.notes{background:#8a4406}.s.approved{background:#1c6a3b}.late{color:light-dark(#a32217,#ff9d92);font-weight:600}a{color:light-dark(#0a5fb0,#8cc4ff)}
</style>
</head>
<body>
<h1>Reviews</h1>
<p>RK-TOLD</p>
<input id="find" type="search" placeholder="Find a name, an asset or a task" aria-label="Find">
<div class="wide"><table>
<thead><tr><th>What</th><th>Where it stands</th><th>Since</th><th>From</th><th>Task</th></tr></thead>
<tbody>
RK-ROWS
</tbody>
</table></div>
<script>
document.getElementById('find').oninput = function () { var t = this.value.trim().toLowerCase(); Array.prototype.forEach.call(document.querySelectorAll('tbody tr'), function (r) { r.hidden = r.textContent.toLowerCase().indexOf(t) < 0; }); };
</script>
</body>
</html>
"""


def days(item, now):
    return max(0, (now - R.when(item["since"])).days)


def ago(n):
    return "today" if n == 0 else "1 day" if n == 1 else "%d days" % n


def took(item):
    """(days, rounds) from the first hand over to the answer that approved it, or None."""
    return ((R.when(item["since"]) - R.when(item["all"][0]["stamp"])).total_seconds() / 86400.0, len({e["round"] for e in item["all"]})) if item["state"] == "approved" else None


def long(days_):
    """In words: a review that takes minutes shouldn't read as 0 days."""
    hours = days_ * 24
    n, unit = (days_, "day") if hours >= 36 else (hours, "hour") if hours >= 1.5 else (hours * 60, "minute")
    n = max(1, int(round(n)))
    return "%d %s%s" % (n, unit, "" if n == 1 else "s")


def in_the_middle(items):
    """For whoever plans: how long an approval takes here, and how often the first round is enough. "" before three were approved."""
    done = sorted(filter(None, map(took, items)))
    if len(done) < 3:
        return ""
    return "%d are approved. Half of them took no more than %s, and %d were right in the first round." % (len(done), long(done[(len(done) - 1) // 2][0]), sum(1 for _, rounds in done if rounds == 1))


def page(items, tracker="", now=None, old=(), late=3, known=None):
    """items: from rounds.state_of. known: what proof.look() says about the files of the answers. old: the ids of approved ones that changed since. late: from how many days on a wait stands out."""
    from urllib.parse import quote
    now, e = now or datetime.datetime.now(datetime.timezone.utc), html.escape
    items = sorted(items, key=lambda i: (ORDER.index(i["state"]), i["since"]))
    rows = []
    for i in items:
        n, task, state = days(i, now), i["handed"]["task"], i["state"]
        words, open_ = i["words"], state in ("waiting", "changes", "notes")
        if i["id"] in old:
            state, words = "changes", words + ", and changed since"
        link = '<a href="%s">%s</a>' % (e(tracker.replace("{task}", quote(task, safe="-._:"))), e(task)) if task and tracker.startswith(("http://", "https://")) else e(task)
        bad = len((i["handed"]["checks"] or {}).get("bad") or [])
        rows.append('<tr><td><b>%s</b><small>%s%s%s</small></td><td><span class="s %s">%s</span></td><td%s>%s</td><td>%s</td><td>%s</td></tr>' % (
            e(i["name"]), R.SOURCES[i["source"]] + (", with " + e(i["batch"]["name"]) if i["batch"] else ""), ", round %d" % i["round"] if i["round"] > 1 else "", ", %d problem%s in its checks" % (bad, "" if bad == 1 else "s") if bad else "", state, e(words) + ('</span><br><small>%s</small><span hidden>' % "<br>".join(e(x) for x in [R.signed(i)] + proof.told(i, known)) if i["answers"] else ""), ' class="late"' if open_ and n >= late else "", ago(n) + ("<small>, took %s and %d round%s</small>" % (long(took(i)[0]), took(i)[1], "" if took(i)[1] == 1 else "s") if took(i) else ""), e(i["from"]), link))
    turn = {}
    for i in items:
        for who in R.waits_for(i):
            turn[who] = turn.get(who, 0) + 1
    told = "Nothing waits for anybody." if not turn else "It is the turn of " + ", ".join("%s (%d)" % (e(n), c) for n, c in sorted(turn.items(), key=lambda x: -x[1])) + "."
    return PAGE.replace("RK-TOLD", " ".join(filter(None, [told, in_the_middle(items), "Made on %s UTC." % now.strftime("%Y-%m-%d %H:%M")])), 1).replace("RK-ROWS", "\n".join(rows) or '<tr><td colspan="5">No review was handed over yet.</td></tr>', 1)


def main(args):
    if hasattr(sys.stdout, "reconfigure") and not sys.stdout.isatty():
        sys.stdout.reconfigure(encoding="utf-8")  # names in any letters, on Windows too
    if len(args) < 2:
        print(__doc__.strip())
        return 2
    found = R.read_all(args[0])
    with open(args[1], "w", encoding="utf-8", newline="\n") as f:
        f.write(page(found, args[2] if len(args) > 2 else "", known=proof.of_all(found, args[0])))
    print("%d reviews in %s" % (len(found), args[1]))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
