"""Local Wwise Authoring adapter for BetterArtifacts. See docs/connect/audio.md."""
import argparse
import json
import math
from pathlib import Path
import sys
import uuid


def read(path):
    return Path(path).read_text(encoding="utf-8-sig")


def guid(value):
    return "{" + str(uuid.UUID(value)).upper() + "}"


def call(client, name, args=None, fields=None):
    options = {"return": fields} if fields else {}
    response = client.call("ak." + name, args or {}, options=options)
    if response is None:
        raise ValueError("Wwise did not complete " + name + ". Check the authoring log and WAAPI version.")
    return response


def selection(client, offset_ms):
    objects = call(client, "wwise.ui.getSelectedObjects", fields=["id", "name", "type", "path"])["objects"]
    if len(objects) != 1:
        raise ValueError("Select exactly one Event or source object in Wwise.")
    if offset_ms is not None and offset_ms < 0:
        raise ValueError("Capture offset cannot be negative.")
    obj = objects[0]
    target = dict(project=guid(call(client, "wwise.core.getProjectInfo")["id"]),
                  id=guid(obj["id"]), name=obj["name"], type=obj["type"], path=obj["path"])
    if offset_ms is not None:
        target["offsetMs"] = offset_ms
    return target


def checked_object(client, target):
    if guid(call(client, "wwise.core.getProjectInfo")["id"]) != guid(target["project"]):
        raise ValueError("Open the Wwise project that was used to build this review.")
    obj_id = guid(target["id"])
    result = call(client, "wwise.core.object.get", {"from": {"id": [obj_id]}},
                  ["id", "name", "type", "path", "notes"])["return"]
    if len(result) != 1 or guid(result[0]["id"]) != obj_id:
        raise ValueError("This object no longer exists in the project.")
    return result[0]


def locate(mapping, rows, index):
    if not 1 <= index <= len(rows):
        raise ValueError("Use a row number starting at 1.")
    row = rows[index - 1]
    cue = next((c for c in mapping["cues"] if (c["review"], c["round"]) == (row["review"], row["round"])), None)
    if not cue:
        raise ValueError("This note belongs to another review or round.")
    if not row.get("option"):
        raise ValueError("This is a general comment. Select a take-specific row.")
    target = cue["options"][row.get("source", row["option"])].get("wwise")
    if not target:
        raise ValueError("This take has no Wwise binding.")
    return target, row


def cursor(target, row):
    if "offsetMs" not in target or row.get("seconds") is None:
        return None
    t = float(row["seconds"])
    if not math.isfinite(t) or t < 0 or target["offsetMs"] < 0:
        raise ValueError("Invalid capture time.")
    return {"time": int(target["offsetMs"]) + round(t * 1000)}


def follow(client, target, row, action, apply=False, voice=None):
    obj = checked_object(client, target)
    result = {"object": obj["path"], "reference": row["ref"]}
    if action == "note":
        if not str(row.get("note") or "").strip():
            raise ValueError("Choose a row containing a note.")
        text = " ".join(str(row.get(k) or "") for k in ("review", "round", "ref", "reviewer", "tc", "endTc", "note"))
        line = "[BetterArtifacts] " + " ".join(text.split())
        old = obj.get("notes") or ""
        result.update(append=line, applied=False, duplicate=line in old.splitlines())
        if apply and not result["duplicate"]:
            call(client, "wwise.core.object.setNotes", {"object": obj["id"], "value": old + ("\n" if old else "") + line})
            result["applied"] = True
        return result
    time = cursor(target, row)
    if action == "jump":
        call(client, "wwise.ui.commands.execute", {"command": "FindInProjectExplorer", "objects": [obj["id"]]})
        if time:
            result["position"] = call(client, "wwise.core.profiler.setCursorTime", time)
    else:
        if not time:
            raise ValueError("Inspect needs a timed note and offsetMs for the open profiler capture.")
        for api in ("getVoices", "getRTPCs", "getMeters"):
            result[api] = call(client, "wwise.core.profiler." + api, time)
        if voice is not None:
            result["contributions"] = call(client, "wwise.core.profiler.getVoiceContributions",
                                           dict(time, voicePipelineID=voice))
    return result


def game_syncs(settings, game_object):
    # Only allow explicit game syncs. Feedback text is never interpreted as WAAPI commands.
    actions = []
    for key, fn, group, value in (("states", "setState", "stateGroup", "state"),
                                  ("switches", "setSwitch", "switchGroup", "switchState")):
        for name, setting in settings.get(key, {}).items():
            args = {group: name, value: setting}
            if key == "switches":
                args["gameObject"] = game_object
            actions.append(("soundengine." + fn, args))
    for name, number in settings.get("rtpcs", {}).items():
        if not isinstance(number, (int, float)) or not math.isfinite(number):
            raise ValueError("Invalid RTPC value for " + name)
        actions.append(("soundengine.setRTPCValue", {"rtpc": name, "value": number, "gameObject": game_object}))
    if not actions:
        raise ValueError("This take has no states, switches or rtpcs.")
    return actions


def run(client, args):
    if args.action == "bind":
        data = json.loads(read(args.cues))
        cues = data.get("cues", [data])
        if not 1 <= args.cue <= len(cues):
            raise ValueError("Unknown cue number.")
        options = cues[args.cue - 1]["options"]
        if not 1 <= args.take <= len(options):
            raise ValueError("Unknown take number.")
        take = options[args.take - 1]
        binding = selection(client, args.offset_ms)
        take["wwise"] = {**{k: v for k, v in take.get("wwise", {}).items()
                            if k in ("states", "switches", "rtpcs")}, **binding}
        with open(args.out, "x", encoding="utf-8") as f:
            json.dump(data, f, indent=2, ensure_ascii=False)
        return binding
    if args.action == "capture":
        dest = Path(args.out).resolve()
        if dest.suffix.lower() != ".wav" or dest.exists():
            raise ValueError("Choose a new WAV file for the captured audio.")
        call(client, "wwise.core.profiler.exportAudioAsWav", {"file": str(dest)})
        if not dest.is_file() or dest.stat().st_size <= 44:
            raise ValueError("No audio exported. Enable audio in the profiler and load an audio capture.")
        return {"file": str(dest)}
    mapping = json.loads(read(args.map))
    if args.action == "syncs":
        cue = next(c for c in mapping["cues"] if c["review"] == args.review)
        target = cue["options"][args.option]["wwise"]
        checked_object(client, target)
        actions = game_syncs(target, args.game_object)
        if args.apply:
            for fn, params in actions:
                call(client, fn, params)
        return {"applied": args.apply, "calls": actions}
    target, row = locate(mapping, json.loads(read(args.rows)), args.row)
    return follow(client, target, row, args.action, getattr(args, "apply", False), getattr(args, "voice", None))


def main():
    parser = argparse.ArgumentParser(description="Wwise Authoring on this computer. Requires waapi-client.")
    commands = parser.add_subparsers(dest="action", required=True)
    bind = commands.add_parser("bind", help="Bind the selected object to one take in a new cue list")
    bind.add_argument("cues")
    bind.add_argument("--cue", type=int, default=1)
    bind.add_argument("--take", type=int, required=True)
    bind.add_argument("--offset-ms", type=int, help="Profiler capture time at the start of this take")
    bind.add_argument("--out", required=True)
    commands.add_parser("capture", help="Export the current profiler audio capture").add_argument("--out", required=True)
    for name in ("jump", "inspect", "note", "syncs"):
        p = commands.add_parser(name)
        p.add_argument("map", help="Designer audio-map.json")
        if name == "syncs":
            p.add_argument("review")
            p.add_argument("option")
            p.add_argument("--game-object", type=int, required=True, help="Existing registered game object ID")
        else:
            p.add_argument("rows", help="JSON from audio notes --json")
            p.add_argument("row", type=int, help="1-based row number")
        if name in ("note", "syncs"):
            p.add_argument("--apply", action="store_true", help="Apply the previewed change in Wwise")
        if name == "inspect":
            p.add_argument("--voice", type=int, help="Include volume and filter contributions for this voice pipeline ID")
    args = parser.parse_args()
    try:
        from waapi import WaapiClient
    except ImportError:
        parser.error("Install Audiokinetic's waapi-client in this Python environment.")
    try:
        with WaapiClient(url="ws://127.0.0.1:8080/waapi", allow_exception=True) as client:
            print(json.dumps(run(client, args), indent=2, ensure_ascii=False))
    except StopIteration:
        parser.error("Unknown review.")
    except Exception as e:
        sys.exit("Wwise: " + str(e))


if __name__ == "__main__":
    main()
