"""near.py <folder of the image> < a crash report: what Unreal exports next to each place for which the report has only a number.
Its own names for a few functions, and nothing else of it."""
import bisect, os, re, subprocess, sys

seen, kept = [], {}
for lib, at in re.findall(r"(libUnrealEditor-\w+\.so)!UnknownFunction\((0x[0-9a-f]+)\)", sys.stdin.read()):
    if (lib, at) not in seen:
        seen.append((lib, at))
for lib, at in seen[:24]:
    if lib not in kept:
        file = next((os.path.join(d, lib) for d, _, names in os.walk(sys.argv[1]) if lib in names), None)
        out = subprocess.run(["nm", "-D", "--defined-only", file], capture_output=True, text=True).stdout if file else ""
        kept[lib] = sorted((int(x[0], 16), x[2]) for x in map(str.split, out.splitlines()) if len(x) == 3 and x[1] in "TtWw")
    all_, n = kept[lib], int(at, 16)
    i = bisect.bisect_right(all_, (n, "~"))
    near = ["%+d %s" % (a - n, name) for a, name in all_[max(0, i - 2):i + 1]]
    print("  %s %s: %s" % (lib[16:-3], at, subprocess.run(["c++filt"], input=" | ".join(near), capture_output=True, text=True).stdout.strip()[:600]))
