# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The graphs of a Blueprint, out of Unreal's own text of it: the form that it copies to the clipboard and exports.

A script can't reach the nodes themselves. The text has each with its place, pins, values and links, so nothing has to be opened."""
import re

OBJECT = re.compile(r'^\s*Begin Object(?: Class=(\S+))? Name="([^"]*)"')
PIN = re.compile(r"^\s*CustomProperties Pin \((.*)\)\s*$")
SAYS = re.compile(r'(?:NS)?LOCTEXT\("(?:[^"\\]|\\.)*",\s*(?:"(?:[^"\\]|\\.)*",\s*)?"((?:[^"\\]|\\.)*)"\)|INVTEXT\("((?:[^"\\]|\\.)*)"\)')
MOST_TEXT = 60 << 20
NO_TITLE = {"execute", "then", "exec"}  # the pins that the order runs through have no name in Unreal either
TITLES = {  # where the name of the class doesn't say it the way Unreal's editor does
    "IfThenElse": "Branch", "ExecutionSequence": "Sequence", "FunctionResult": "Return Node", "MakeArray": "Make Array", "MakeMap": "Make Map", "MakeSet": "Make Set", "Self": "Self", "DoOnceMultiInput": "Do Once MultiInput",
    "SpawnActorFromClass": "Spawn Actor from Class", "SpawnActor": "Spawn Actor", "CreateWidget": "Create Widget", "GetClassDefaults": "Get Class Defaults", "FormatText": "Format Text", "Select": "Select", "MultiGate": "MultiGate",
    "GetArrayItem": "Get", "LoadAsset": "Async Load Asset", "ConvertAsset": "Resolve", "EnumLiteral": "Literal enum", "ConstructObjectFromClass": "Construct Object from Class", "GenericCreateObject": "Construct Object from Class",
    "AddComponent": "Add Component", "AddComponentByClass": "Add Component by Class", "GetDataTableRow": "Get Data Table Row", "EaseFunction": "Ease", "AssignmentStatement": "Assign", "TemporaryVariable": "Local variable"}
FLOW = {"IfThenElse", "ExecutionSequence", "MultiGate", "DoOnceMultiInput", "SwitchInteger", "SwitchString", "SwitchName", "SwitchEnum", "Select"}


def split_name(name):
    """ApplyDamageToActor -> Apply Damage to Actor, as near as it gets to what Unreal's editor makes of a name. bIsDead -> Is Dead."""
    name = re.sub(r"^(K2_|BP_|b(?=[A-Z]))", "", str(name)).replace("_", " ")
    return re.sub(r"\s+", " ", re.sub(r"(?<=[a-z])(?=[A-Z0-9])|(?<=[A-Z0-9])(?=[A-Z][a-z])", " ", name)).strip()


def unquote(v):
    v = v.strip()
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t", "r": ""}.get(m.group(1), m.group(1)), v[1:-1]) if len(v) > 1 and v[0] == v[-1] == '"' else v


def words(v):
    """What a person reads of a text value, in any of the ways that Unreal writes one down."""
    m = re.search(SAYS, v)
    return unquote('"%s"' % (m.group(1) if m.group(1) is not None else m.group(2))) if m else unquote(v)


def parts(text):
    """{ name: value } of Name=value,Name=value, where a value may have brackets and quotes of its own."""
    out, name, at, deep, n, end = {}, None, 0, 0, 0, len(text)
    while n < end:
        c = text[n]
        if c == '"':
            n += 1
            while n < end and text[n] != '"':
                n += 2 if text[n] == "\\" else 1
        elif c == "(":
            deep += 1
        elif c == ")":
            deep -= 1
        elif c == "=" and not deep and name is None:
            name, at = text[at:n].strip(), n + 1
        elif c == "," and not deep:
            if name:
                out[name] = text[at:n]
            name, at = None, n + 1
        n += 1
    if name:
        out[name] = text[at:end]
    return out


def last(path):
    """/Script/Engine.Blueprint'"/Game/X/BP_Door.BP_Door_C"' -> BP_Door."""
    name = re.split(r"[.:/]", re.sub(r"[\"']+$", "", str(path).strip()))[-1]
    return re.sub(r"_C$", "", name.strip("\"'"))


class Thing:
    """One object of the text: its class, what is set on it, its pins and what is inside it."""

    def __init__(self, name):
        self.name, self.cls, self.more, self.pins, self.inside = name, "", {}, [], {}

    def get(self, name):
        return self.more.get(name, "")

    def within(self, name):
        return parts(self.get(name).strip()[1:-1]) if self.get(name).strip().startswith("(") else {}


def read(text):
    """The asset as a Thing. Each object stands in the text twice: that it is there, with its class, and later what is set on it."""
    top = Thing("")
    stack = [top]
    for line in text[:MOST_TEXT].splitlines():
        line = line.strip()
        if line.startswith("Begin Object"):
            m = re.match(OBJECT, line)
            name = m.group(2) if m else "?"
            it = stack[-1].inside.setdefault(name, Thing(name))
            if m and m.group(1):
                it.cls = m.group(1).rsplit(".", 1)[-1].strip("\"'")
            stack.append(it)
        elif line.startswith("End Object"):
            if len(stack) > 1:
                stack.pop()
        elif line.startswith("CustomProperties Pin "):
            m = re.match(PIN, line)
            if m:
                stack[-1].pins.append(parts(m.group(1)))
        else:
            name, is_, value = line.partition("=")
            if is_:
                stack[-1].more[name] = value
    return next(iter(top.inside.values()), top)


def all_graphs(asset):
    """[(graph, its name)]: the event graphs, functions and macros, each with the ones that are folded up in it. Not what Unreal made of them to run."""
    found, out, seen = {}, [], set()

    def collect(it):
        for x in it.inside.values():
            if x.cls.endswith("Graph") and not x.cls.startswith("AnimGraphNode"):
                found.setdefault(x.name, x)
            collect(x)
    collect(asset)

    def add(graph, name):
        if graph.name in seen:
            return
        seen.add(graph.name)
        out.append((graph, name))

        def deeper(it):
            for x in it.inside.values():
                if x.cls.endswith("Graph") and not x.cls.startswith("AnimGraphNode"):
                    add(x, split_name(x.name))
                else:
                    deeper(x)
        deeper(graph)
    for group in ("UbergraphPages", "FunctionGraphs", "MacroGraphs"):
        for key in sorted((k for k in asset.more if k.startswith(group + "(")), key=lambda k: int(re.sub(r"\D", "", k) or 0)):
            g = found.get(last(asset.more[key]))
            if g:
                add(g, "Construction Script" if g.name == "UserConstructionScript" else split_name(g.name))
    return out


PURE = ("bIsPureFunc", "bDefaultsToPureFunc")


def title(node, graph):
    """(title, second line, kind) of a node, as its editor shows it."""
    c = node.cls.replace("K2Node_", "")
    ref = lambda name: node.within(name)
    named = lambda name: unquote(ref(name).get("MemberName", ""))
    owner = lambda name: last(ref(name).get("MemberParent", ""))
    target = lambda who: "Target is %s" % split_name(who) if who and who != "None" else ""
    yes = lambda name: node.get(name) == "True"
    no_order = not any(p.get("PinType.PinCategory") == '"exec"' for p in node.pins)
    if node.cls == "EdGraphNode_Comment":
        return words(node.get("NodeComment")) or "Comment", "", "comment"
    if c == "Knot":
        return "", "", "knot"
    if c == "Event":
        name = named("EventReference") or unquote(node.get("CustomFunctionName"))
        return "Event " + split_name(re.sub(r"^Receive", "", name)), "", "event"
    if c == "CustomEvent":
        return unquote(node.get("CustomFunctionName")) or "Custom Event", "Custom Event", "event"
    if c in ("ComponentBoundEvent", "ActorBoundEvent"):
        return "%s (%s)" % (split_name(unquote(node.get("DelegatePropertyName"))), unquote(node.get("ComponentPropertyName")) or "Actor"), "", "event"
    if c == "EnhancedInputAction":
        return "EnhancedInputAction %s" % last(node.get("InputAction")), "", "event"
    if c in ("InputAction", "InputActionEvent"):
        return "InputAction %s" % unquote(node.get("InputActionName")), "", "event"
    if c in ("InputKey", "InputKeyEvent"):
        return unquote(node.within("InputKey").get("KeyName", "") or node.get("InputKey")), "", "event"
    if c in ("InputAxisEvent", "InputAxisKeyEvent"):
        return "InputAxis %s" % unquote(node.get("InputAxisName")), "", "event"
    if c in ("CallFunction", "CallArrayFunction", "CallParentFunction", "CallDataTableFunction", "CallMaterialParameterCollectionFunction", "CallFunctionOnMember", "CommutativeAssociativeBinaryOperator", "Message", "AsyncAction", "PromotableOperator"):
        name = named("FunctionReference") or unquote(node.get("ProxyFactoryFunctionName") or node.get("OperationName"))
        if c == "PromotableOperator" and node.get("OperationName"):
            name = unquote(node.get("OperationName"))
        name = split_name(re.sub(r"_(\w+?)(?:\1)?$", "", name) if c in ("PromotableOperator", "CommutativeAssociativeBinaryOperator") else name)
        return ("Parent: " if c == "CallParentFunction" else "") + name, "" if c == "PromotableOperator" else "Using Interface" if c == "Message" else target(owner("FunctionReference")), "pure" if any(yes(k) for k in PURE) or no_order else "call"
    if c in ("VariableGet", "VariableSet", "VariableSetRef"):
        name = named("VariableReference")
        return (split_name(name) if c == "VariableGet" else "Set %s" % split_name(name) if name else "Set"), "" if c == "VariableGet" else target(owner("VariableReference")), "get" if c == "VariableGet" and no_order else "set"
    if c == "MacroInstance":
        return split_name(last(node.within("MacroGraphReference").get("MacroGraph", ""))), "", "macro"
    if c in ("DynamicCast", "ClassDynamicCast"):
        return "Cast to %s%s" % (last(node.get("TargetType")), " Class" if c.startswith("Class") else ""), "", "cast"
    if c == "CastByteToEnum":
        return "Byte to %s" % last(node.get("Enum")), "", "pure"
    if c == "FunctionEntry":
        return graph, "", "ends"
    if c in ("FunctionResult", "TunnelBoundary"):
        return TITLES.get(c, "Return Node"), "", "ends"
    if c in ("Tunnel", "FunctionTerminator"):
        return "Inputs" if any(p.get("Direction") == '"EGPD_Output"' for p in node.pins) else "Outputs", "", "ends"
    if c == "Composite":
        return split_name(last(node.get("BoundGraph"))), "Collapsed Graph", "macro"
    if c in ("CallDelegate", "AddDelegate", "RemoveDelegate", "ClearDelegate", "AssignDelegate"):
        return {"CallDelegate": "Call %s", "AddDelegate": "Bind Event to %s", "RemoveDelegate": "Unbind Event from %s", "ClearDelegate": "Unbind all Events from %s", "AssignDelegate": "Assign %s"}[c] % split_name(named("DelegateReference")), target(owner("DelegateReference")), "call"
    if c == "CreateDelegate":
        return "Create Event", unquote(node.get("SelectedFunctionName")), "pure"
    if c in ("MakeStruct", "BreakStruct", "SetFieldsInStruct"):
        return {"MakeStruct": "Make %s", "BreakStruct": "Break %s", "SetFieldsInStruct": "Set members in %s"}[c] % split_name(last(node.get("StructType"))), "", "pure" if no_order else "call"
    if c == "SwitchEnum":
        return "Switch on %s" % last(node.get("Enum")), "", "flow"
    if c.startswith("Switch"):
        return "Switch on %s" % {"Integer": "Int"}.get(c[6:], c[6:]), "", "flow"
    if c == "ForEachElementInEnum":
        return "For Each %s" % last(node.get("Enum")), "", "flow"
    if c == "Timeline":
        return unquote(node.get("TimelineName")) or "Timeline", "Timeline", "call"
    if c == "MathExpression":
        return unquote(node.get("Expression")) or "Math Expression", "Math Expression", "pure"
    if c in ("GetSubsystem", "GetSubsystemFromPC", "GetEngineSubsystem", "GetEditorSubsystem"):
        return "Get %s" % last(node.get("CustomClass")), "", "pure"
    if c == "Literal":
        return last(node.get("ObjectRef")) or "Literal", "", "get"
    if node.cls == "K2Node_AnimGetter" or c == "TransitionRuleGetter":
        return split_name(c), "", "pure"
    if c.startswith("SpawnActorFromClass") or c in TITLES:
        what = next((last(p.get("DefaultObject", "")) for p in node.pins if p.get("PinName") == '"Class"'), "")
        return ("%s %s" % ({"SpawnActorFromClass": "SpawnActor", "CreateWidget": "Create"}[c], what) if what and what != "None" and c in ("SpawnActorFromClass", "CreateWidget") else TITLES[c]), "", "flow" if c in FLOW else "pure" if no_order else "call"
    if node.cls.startswith("AnimGraphNode_"):
        name = node.cls[len("AnimGraphNode_"):]
        what = last(node.within("Node").get("Sequence", "") or node.within("Node").get("BlendSpace", "")) if node.get("Node") else ""
        return "Output Pose" if name == "Root" else split_name(name) if not what or what == "None" else "%s %s" % (split_name(name), what), "", "ends" if name in ("Root", "StateResult", "TransitionResult") else "call"
    if node.cls.startswith("Anim") and "State" in node.cls:
        return split_name(last(node.get("BoundGraph")) or node.cls), split_name(re.sub(r"Node(Base)?$", "", node.cls)), "ends"
    return split_name(re.sub(r"^\w*?Node_", "", node.cls)) or "Node", "", "pure" if no_order else "call"


def kind_of_pin(p):
    """What goes through it, in Unreal's short words: exec, bool, float, object, or the name of a struct or enum, with [] for an array."""
    get = lambda k: unquote(p.get("PinType." + k, ""))
    what, of = get("PinCategory"), last(p.get("PinType.PinSubCategoryObject", ""))
    what = {"real": get("PinSubCategory") or "float", "byte": "byte", "mcdelegate": "delegate"}.get(what, what)
    what = of if of and of != "None" and what in ("struct", "object", "class", "interface", "enum", "byte", "softobject", "softclass") else what
    return what + {"Array": "[]", "Set": "{}", "Map": " map"}.get(get("ContainerType"), "")


GENERAL = {"real": "float", "int": "int", "int64": "int", "byte": "enum", "enum": "enum", "softobject": "object", "interface": "object", "class": "object", "softclass": "object", "mcdelegate": "delegate"}


def pin_of(p, linked):
    raw, kind = unquote(p.get("PinName", "")), kind_of_pin(p)
    name = words(p["PinFriendlyName"]) if p.get("PinFriendlyName") else split_name(raw) if raw not in NO_TITLE and raw != "self" else "Target" if raw == "self" else ""
    out = {"id": ("o " if p.get("Direction") == '"EGPD_Output"' else "i ") + raw, "n": name.strip(), "t": kind, "g": GENERAL.get(unquote(p.get("PinType.PinCategory", "")), unquote(p.get("PinType.PinCategory", "")))}
    if p.get("Direction") != '"EGPD_Output"' and not linked and kind != "exec":
        thing = p.get("DefaultObject", "")
        value = last(unquote(thing)) if thing and thing != "None" else words(p["DefaultTextValue"]) if p.get("DefaultTextValue") else unquote(p.get("DefaultValue", ""))
        value = re.sub(r"(\.\d*?[1-9])0+\b|\.0+\b", lambda m: m.group(1) or ".0", value) if kind in ("float", "double") or "," in value else value
        if value or kind == "string":
            out["v"] = value if value else '""'
    return out


def node_of(node, graph):
    text, second, kind = title(node, graph)
    num = lambda name: float(re.match(r"-?[\d.]+", node.get(name) or "0").group(0)) if re.match(r"-?[\d.]+", node.get(name) or "0") else 0.0
    out = {"id": unquote(node.get("NodeGuid")) or node.name, "t": text, "s": second, "k": kind, "x": num("NodePosX"), "y": num("NodePosY")}
    if kind == "comment":
        out.update(w=num("NodeWidth") or 400.0, h=num("NodeHeight") or 100.0)
        c = node.within("CommentColor")
        if c:
            out["color"] = "#%02x%02x%02x" % tuple(max(0, min(255, round((max(0.0, min(1.0, float(c.get(k) or 0))) ** (1 / 2.2)) * 255))) for k in "RGB")
        return out
    if node.get("NodeComment"):
        out["c"] = words(node.get("NodeComment"))
    if node.get("EnabledState") in ("Disabled", "DevelopmentOnly") and node.get("bUserSetEnabledState") == "True" and node.get("EnabledState") == "Disabled":
        out["off"] = True
    folded = node.get("AdvancedPinDisplay") == "Hidden"
    for p in node.pins:
        linked = bool(p.get("LinkedTo"))
        if kind != "knot" and not linked and (p.get("bHidden") == "True" or folded and p.get("bAdvancedView") == "True" or p.get("PinName") == '"OutputDelegate"'):
            continue
        out.setdefault("out" if p.get("Direction") == '"EGPD_Output"' else "in", []).append(pin_of(p, linked))
    return out


def graphs(text):
    """[{ name, nodes, links }], in the form that review_kit_core/graphs.py takes."""
    out, used = [], {}
    for graph, name in all_graphs(read(text)):
        used[name] = used.get(name, 0) + 1
        name = name if used[name] == 1 else "%s %d" % (name, used[name])
        nodes = [x for x in graph.inside.values() if x.cls.startswith(("K2Node", "EdGraphNode", "AnimGraphNode", "AnimState", "AnimEntry")) or "Node" in x.cls and x.pins]
        ghosts = [x for x in nodes if x.get("EnabledState") == "Disabled" and x.get("bUserSetEnabledState") != "True" and not any(p.get("LinkedTo") for p in x.pins)]  # the gray events that Unreal puts in every new Blueprint
        nodes = [x for x in nodes if x not in ghosts]
        made = {x.name: node_of(x, name) for x in nodes}
        pins = {(x.name, p.get("PinId", "")): ("o " if p.get("Direction") == '"EGPD_Output"' else "i ") + unquote(p.get("PinName", "")) for x in nodes for p in x.pins}
        links = set()
        for x in nodes:
            for p in x.pins:
                mine = (x.name, p.get("PinId", ""))
                if p.get("Direction") == '"EGPD_Output"':
                    for to in p.get("LinkedTo", "").strip("()").split(","):
                        other = tuple(to.split())
                        if len(other) == 2 and other in pins:
                            links.add((made[x.name]["id"], pins[mine], made[other[0]]["id"], pins[other]))
        if made and not all(n["k"] == "ends" and not links for n in made.values()):
            out.append({"name": name, "nodes": list(made.values()), "links": [list(x) for x in sorted(links)]})
    return out
