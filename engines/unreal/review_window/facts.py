# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""All that is set in an asset, for a list of what changed in it: every part of it with its values, as a person knows them in Unreal.

Out of Unreal's own text of the asset, which leaves out what is as it comes. What is drawn as a graph is in graph.py."""
import hashlib
import re
import struct

from .graph import Thing, chosen, last, parts, read, short_value, split_name, unquote, words

# what nobody sets by hand: numbers that Unreal counts up with each save, what it made of the asset, and how somebody's editor looked
OURS_NOT = re.compile(
    r"Guid$|Guids?\(|Hash|ChangeId|RebuildId|^Cached|Compiled|CompileId|Thumbnail|EditorCamera|LastEdited|LastBuilt|^NodePos|ExposedVersion|ParameterStateId|DerivedData|DDC|^Schema$|^Nodes\(|^SubGraphs\(|StackEditorData|EditorData$|"
    r"EditorParameters$|MergeId|^Signature|ShaderLUT|^UniqueEmitterName$|^NodeGraph$|^GraphSource$|^Source$|NodeComment|bCommentBubble|^MetaData|MetaDataObjects|^Generated|^SkeletonGenerated|^ParentClass$|^Ubergraph|^FunctionGraphs|^MacroGraphs|"
    r"^EventGraphs|^DelegateSignatureGraphs|^IntermediateGenerated|^BlueprintSystemVersion|^CategorySorting|^SimpleConstructionScript$|^RootNodes\(|^AllNodes\(|^DefaultSceneRootNode$|^ComponentTemplate$|^VariableGuid|^bLegacy|^OriginalSection|"
    r"^AssetViewportSettings|^BakerSettings|^UserParameterHierarchy|^RootFolder|^SystemOverviewGraph|^SummaryViewRoot|^ScratchPad|^EditorParameters|^SummaryRoot|^ParameterHierarchy|^CustomProperties|^Usage(Id)?$|^SystemSpawnScript$|"
<<<<<<< HEAD
    r"^SystemUpdateScript$|^VersionData\(\d+\), (GraphSource|Script|Version|Spawn|Update|Event|Simulation|GPU|Emitter)|^RapidIteration|^OuterEmitterVersion|^LibraryVisibility|^bIsInheritable|^NewVariables\(|BulkData|GUID$|^LUT|BindingExists|CacheMesh|UVVersion|^IsControlActive|CompressCommandlet|^WidgetVariableNameToGuid|^WidgetTree$|^NodeGroupCollection$|^bPopulated|^Created$|^Author$|MeshDescription")
=======
    r"^SystemUpdateScript$|^VersionData\(\d+\), (GraphSource|Script|Version|Spawn|Update|Event|Simulation|GPU|Emitter)|^RapidIteration|^OuterEmitterVersion|^LibraryVisibility|^bIsInheritable|^NewVariables\(|BulkData|GUID$|^LUT|BindingExists|CacheMesh|UVVersion|^IsControlActive|CompressCommandlet|^WidgetVariableNameToGuid|^WidgetTree$|^NodeGroupCollection$|^bPopulated|^Created$|^Author$|MeshDescription|DataSetName|^RootName$|^ResolvedParameter|IsCachedParticleValue|^TickResolution$|^UsageFlags$|^bHasDefaultValue$|CanCallInitialized|^NumChannels$|^ImportedSampleRate$")
>>>>>>> origin/main
NOT_OURS = re.compile(
    r"^(EdGraph|K2Node|AnimGraph|AnimState|AnimationGraph|AnimationState|NiagaraGraph|NiagaraNode|NiagaraOverview|NiagaraScriptSource|NiagaraStack|NiagaraEditorParam|NiagaraBaker|NiagaraScriptRuntime|HierarchyRoot|Hierarchy|MaterialGraph|"
    r"MaterialExpression|ControlRigGraph|RigVM|RigVMEd|MetaData|SCS_Node|SimpleConstructionScript|WidgetGraph|PCGEditorGraph|ThumbnailInfo)|Graph$|GraphNode|GraphSchema|EditorData$|ThumbnailInfo|EditorFolder$|GeneratedClass$|BakerOutput")
MOST_LONG = 1500  # of a value with parts of its own: a longer one is told as how much it is, and a few letters that change with it


def letters(text):
    return hashlib.md5(text.encode("utf-8", "replace")).hexdigest()[:4]


def much(text):
    """A value that nobody reads, like the keys of a curve: how many there are, and letters that are others once it changed."""
    n = text.count("(") - 1 if text.startswith("((") else text.count(",") + 1
    return "%d values, %s" % (n, letters(text))


def name_of(key):
<<<<<<< HEAD
    """SourceModels(0) -> Source Models 1. VersionData(0) is only where Unreal keeps an emitter's own settings."""
    m = re.match(r"^(.*?)\((\d+)\)$", key)
=======
    """AuthoredKeys(0) -> Authored Keys 1. VersionData(0) is only where Unreal keeps an emitter's own settings."""
    m = re.match(r"^(.*?)\((\d+)\)$", key)
    if m and m.group(1) == "SourceModels":
        return "LOD %s" % m.group(2)
>>>>>>> origin/main
    return ("%s %d" % (split_name(m.group(1)), int(m.group(2)) + 1)) if m else split_name(key)


NAMES = ("Name", "VarName", "ParameterName", "MaterialSlotName", "SlotName", "SocketName", "BoneName", "TagName", "RowName", "CurveName", "SectionName")


def named(inner):
    """What an entry of a list is called, where it says so."""
    info = parts(inner["ParameterInfo"][1:-1]) if inner.get("ParameterInfo", "").startswith("(") else {}
    got = next((unquote(x[k]) for x in (info, inner) for k in NAMES if x.get(k) and not x[k].startswith("(")), "")
    return words(got) if got and got != "None" else ""


def items(text):
    """The entries of ((…),(…)), each without its brackets."""
    return [x.strip()[1:-1] for x in split(text[1:-1]) if x.strip().startswith("(")] if text.startswith("(") else []


def split(text):
    """By the commas that are in no brackets and no quotes."""
    out, deep, at, quoted = [], 0, 0, False
    for n, c in enumerate(text):
        if c == '"' and text[n - 1:n] != "\\":
            quoted = not quoted
        elif quoted:
            continue
        elif c in "()":
            deep += 1 if c == "(" else -1
        elif c == "," and not deep:
            out.append(text[at:n])
            at = n + 1
    return out + [text[at:]]


def leaves(key, value, deep=0, name=None):
    """[(name, value)] of one property, with the parts of a struct each on its own."""
    name, value = name or name_of(key), value.strip()
    if not value.startswith("("):
        said = words(value) if "LOCTEXT" in value or "INVTEXT" in value else short_value(value)
        return [(name, said)] if said not in ("", "None") else []
    if len(value) > 60000:
        return [(name, much(value))]
    inner = parts(value[1:-1])
    called = named(inner) if inner and "(" in key else ""
    if called:  # an entry with a name of its own: the slot Barrel, the parameter Glow
        base = split_name(key.partition("(")[0])
        name = (name.rpartition(", ")[0] + ", " if ", " in name else "") + ("%s" if base.endswith(("Parameter Values", "Parameters")) else base + " %s") % called
        inner = {k: v for k, v in inner.items() if k not in NAMES + ("ParameterInfo",) and not re.search(OURS_NOT, k)}
        if len(inner) == 1 and list(inner)[0] in ("ParameterValue", "Value"):
            return leaves(list(inner)[0], list(inner.values())[0], deep + 1, name)
    if "(" in key and not deep and len(value) > MOST_LONG and not key.startswith("VersionData("):
        return [(name, much(value))]
    if not inner and called:
        return [(name, "yes")]
    if not inner:
        plain = [short_value(x) for x in value[1:-1].split(",")] if "(" not in value[1:-1] else []
        return [(name, ", ".join(x for x in plain if x))] if 0 < len(plain) < 7 else [] if value == "()" else [(name, much(value))]
    if all(re.fullmatch(r"-?[\d.]+", v) and (len(k) < 2 or k in ("Min", "Max", "Pitch", "Yaw", "Roll")) for k, v in inner.items()) and len(inner) < 5:
        return [(name, ", ".join(re.sub(r"(\.\d*?[1-9])0+$|\.0+$", lambda m: m.group(1) or "", v) for v in inner.values()))]
    if deep > 2 or len(value) > MOST_LONG and deep > 1:
        return [(name, much(value))]
    out = []
    for k, v in inner.items():
        if not re.search(OURS_NOT, k):
<<<<<<< HEAD
            out += leaves(k, v, deep + 1, "%s, %s" % (name, name_of(k)))
=======
            out += leaves(k, v, deep + 1, name if k == "Numerator" else "%s, %s" % (name, name_of(k)))  # a rate of 30/1 is 30
>>>>>>> origin/main
    return out if len(out) < 40 else [(name, much(value))]


def title_of(x):
    """What a part is called: its own name, or what it is where Unreal made the name up."""
    plain = re.sub(r"_GEN_VARIABLE$", "", x.name)
    m = re.match(r"^(.*?)_(\d+)$", plain)
    if m and m.group(1).replace("_", "") in (x.cls, "Default__" + x.cls) or plain == x.cls:
        n = int(m.group(2)) + 1 if m else 1
        return split_name(x.cls) + (" %d" % n if n > 1 else "")
    return split_name(plain)


def own(x, names=()):
    """Its own values. names: the objects inside it, which are parts of their own."""
    out = []
    for k, v in x.more.items():
        if re.search(OURS_NOT, k) or "'" in v and last(v) in names:
            continue
        out += leaves(k, v)
    return [(re.sub(r"^Version Data 1, ", "", k), v) for k, v in out]  # where Unreal keeps an emitter's own settings


def source_file(x):
    """Which file it was imported from."""
    found = re.findall(r'RelativeFilename[\\"]*\s*:\s*[\\"]*([^"\\]+)', x.get("SourceData") or x.get("AssetImportData"))
    return [("Source file", found[0].replace("\\", "/").rsplit("/", 1)[-1])] if found else []


def variables(top):
    """The variables that a Blueprint adds: NewVariables(0)=(VarName="Ammo",…)."""
    out = []
    for k, v in top.more.items():
        if k.startswith("NewVariables("):
            got = parts(v[1:-1])
            kind = parts(got.get("VarType", "")[1:-1])
            what = last(kind.get("PinSubCategoryObject", "")) or unquote(kind.get("PinSubCategory", "")) or unquote(kind.get("PinCategory", ""))
            many = {"Array": " list", "Set": " set", "Map": " map"}.get(kind.get("ContainerType", ""), "")
            value = short_value(got.get("DefaultValue", ""))
            out.append((split_name(unquote(got.get("VarName", ""))), what.replace("None", "") + many + (", " + value if value else "")))
    return [("Variables", out)] if out else []


def generic(top):
    out = [(split_name(top.cls) or "Asset", own(top, set(top.inside)))] + variables(top)

    def deeper(x, before):
        for y in x.inside.values():
            if re.search(NOT_OURS, y.cls):
                continue
            name = ", ".join(before + [title_of(y)])
            out.append((name, source_file(y) if y.cls.endswith("ImportData") else own(y, set(y.inside) | set(x.inside))))
            deeper(y, (before + [title_of(y)])[-2:])
    deeper(top, [])
    return out


def effect(top):
    """A Niagara system: its emitters, what each of their modules is given, and how they are drawn."""
    emitters = {unquote(x.get("UniqueEmitterName")) or x.name for x in top.inside.values() if x.cls == "NiagaraEmitter"}
    out = [("Effect", [x for x in own(top, set(top.inside)) if not x[0].startswith("Emitter Handles")])]
    for k, v in top.more.items():
        if k.startswith("EmitterHandles("):
            got = parts(v[1:-1])
            out[0][1].append(("Emitter %s" % unquote(got.get("Name", "")), "off" if got.get("bIsEnabled") == "False" else "on"))

    def modules(x, who):
        """Every module under x with what it is given: typed into the module, set for it in the stack, or a number that Unreal keeps apart."""
        given, calls, numbers = {}, {}, []

        def walk(y):
            if y.cls == "NiagaraNodeFunctionCall":
                name = unquote(y.get("FunctionDisplayName")) or last(y.get("FunctionScript"))
                mine = calls.setdefault(name, [])
                if y.get("EnabledState") == "Disabled":
                    mine.append(("On", "no"))
                mine.extend((split_name(unquote(p.get("PinName", ""))), chosen(short_value(p["DefaultValue"]), p.get("PinType.PinSubCategoryObject", ""))) for p in y.pins
                            if p.get("DefaultValue") and p["DefaultValue"] != p.get("AutogeneratedDefaultValue") and not p.get("LinkedTo") and p.get("Direction") != '"EGPD_Output"')
            elif y.cls == "NiagaraNodeParameterMapSet":
                for p in y.pins:
                    name = unquote(p.get("PinName", ""))
                    if "." in name and p.get("DefaultValue") and not p.get("LinkedTo") and p.get("Direction") != '"EGPD_Output"':
                        module, _, value = name.partition(".")
                        given.setdefault(module, []).append((split_name(value), chosen(short_value(p["DefaultValue"]), p.get("PinType.PinSubCategoryObject", ""))))
            if y.cls == "NiagaraScript":
                numbers.extend(fast(y.get("RapidIterationParameters"), emitters))
            for z in y.inside.values():
                if z.cls != "NiagaraEmitter":
                    walk(z)
        walk(x)
        for emitter, module, name, value in numbers:
            if emitter == who:
                given.setdefault(module, []).append((split_name(name), value))
        for name in list(calls) + [n for n in given if n not in calls]:
            out.append((", ".join(w for w in (who, split_name(name)) if w), calls.get(name, []) + given.get(name, [])))
    for x in top.inside.values():
        if x.cls == "NiagaraEmitter":
            who = unquote(x.get("UniqueEmitterName")) or x.name
            out.append((who, own(x, set(x.inside))))
            modules(x, who)
            for y in x.inside.values():
                if y.cls.endswith("RendererProperties"):
                    out.append(("%s, %s" % (who, split_name(y.cls.replace("Niagara", "").replace("Properties", ""))), own(y)))
            curves = []

            def find(z):
                for w in z.inside.values():
                    if w.cls.startswith("NiagaraDataInterface") and not re.search(NOT_OURS, w.cls):
                        curves.append((split_name(w.cls.replace("NiagaraDataInterface", "")), own(w)))
                    find(w)
            find(x)
            out.extend(("%s, %s" % (who, name), values) for name, values in curves)
    whole = Thing("")
    whole.inside = {k: v for k, v in top.inside.items() if v.cls == "NiagaraScript"}
    modules(whole, "")
    return out


def number(raw):
    """What some bytes are, without knowing the type: Unreal writes that as a number of its own, which is another one in each session."""
    if len(raw) < 4:
        return ""
    whole, real = struct.unpack("<i", raw[:4])[0], struct.unpack("<f", raw[:4])[0]
    if len(raw) < 8:
        return "yes" if whole == -1 else str(whole) if -100000 < whole < 100000 and whole else "%.6g" % real if real == real else str(whole)
    return ", ".join("%.6g" % x for x in struct.unpack("<%df" % min(4, len(raw) // 4), raw[:4 * min(4, len(raw) // 4)]))


def fast(value, emitters):
    """[(emitter, module, input, value)] of the numbers that Unreal keeps beside a script, so that it needn't be compiled for each."""
    got = parts(value[1:-1]) if value.startswith("(") else {}
    data = bytes(int(x or 0) & 255 for x in got.get("ParameterData", "()")[1:-1].split(",")) if got.get("ParameterData", "()") != "()" else b""
    at = []
    for entry in items(got.get("SortedParameterOffsets", "")):
        name, offset = re.search(r'\bName="?([^",)]+)', entry), re.search(r"\bOffset=(\d+)", entry)
        if name:
            at.append((name.group(1), int(offset.group(1)) if offset else 0))
    ends = sorted({n for _, n in at} | {len(data)})
    out = []
    for name, n in at:
        way = name.split(".")[1:]  # Constants.Fountain.SpawnRate.SpawnRate
        emitter = way.pop(0) if way and way[0] in emitters else ""
        if len(way) > 1:
            out.append((emitter, way[0], ".".join(way[1:]), number(data[n:next((e for e in ends if e > n), n)])))
    return out


def facts(text):
    """[(part, [(name, value)])], in the form that review_kit_core/graphs.py takes."""
    top = read(text)
    ticks = re.search(r"\bTickResolution=\(Numerator=(\d+)", text)
    span = lambda v: re.sub(r"^Inclusive:(-?\d+):(?:Ex|In)clusive:(-?\d+)$", lambda m: "%g to %g s" % tuple(round(int(x) / float(ticks.group(1)), 3) for x in m.groups()), v) if ticks else v  # a sequence counts in parts of a second of its own
    got = effect(top) if top.cls == "NiagaraSystem" else generic(top)
    return [(name, [(k, span(v)) for k, v in values if k and v]) for name, values in got if name and any(v for _, v in values)]
