# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""The graphs of a Blueprint or a material, out of Unreal's own text of it: the form that it copies to the clipboard and exports.

A script can't reach the nodes themselves. The text has each with its place, pins, values and links, so nothing has to be opened."""
import hashlib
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


known = {}   # { an enum made in the editor: { its name for a value: what a person reads there } }
ask = [None]  # how to get the text of another asset: such an enum calls its values NewEnumerator0 and so on


def chosen(value, enum):
    """What a person reads for one of an enum's values."""
    if not value.startswith("NewEnumerator") or not ask[0]:
        return value
    path = unquote(re.sub(r"^.*?'|'\"?$", "", enum.strip())).strip('"').split(".")[0]
    if path not in known:
        text = ask[0](path) or ""
        known[path] = {m.group(1): words(m.group(2)) for m in re.finditer(r'"?(NewEnumerator\d+)"?\s*,\s*((?:NS)?LOCTEXT\((?:"(?:[^"\\]|\\.)*"[,\s]*)+\)|INVTEXT\("(?:[^"\\]|\\.)*"\)|"(?:[^"\\]|\\.)*")', text)}
    return known[path].get(value) or value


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
    return re.sub(r"_C$", "", re.split(r"[.:/'\"]", re.sub(r"[\"')]+$", "", str(path).strip()))[-1])


class Thing:
    """One object of the text: its class, what is set on it, its pins and what is inside it."""

    def __init__(self, name):
        self.name, self.cls, self.more, self.said, self._pins, self.inside = name, "", {}, [], None, {}

    @property
    def pins(self):
        """Read when somebody asks: most of the text is what Unreal made of the graphs to run them, which nobody does."""
        if self._pins is None:
            self._pins = [parts(m.group(1)) for m in (re.match(PIN, line) for line in self.said) if m]
        return self._pins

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
            stack[-1].said.append(line)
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
    return out or [(g, split_name(g.name)) for g in asset.inside.values() if g.cls.endswith("Graph") and g.inside and not g.name.startswith("ExecuteUbergraph")]


SIGNS = {"Add": "+", "Subtract": "-", "Multiply": "×", "Divide": "÷", "Percent": "%", "EqualEqual": "==", "NotEqual": "!=", "Greater": ">", "GreaterEqual": ">=", "Less": "<", "LessEqual": "<=", "EqualExactly": "===",
         "BooleanAND": "AND", "BooleanOR": "OR", "BooleanXOR": "XOR", "BooleanNAND": "NAND", "BooleanNOR": "NOR", "Not": "NOT", "And": "&", "Or": "|", "Min": "MIN", "Max": "MAX", "FMin": "MIN", "FMax": "MAX", "Abs": "ABS"}


def sign(name):
    """What Unreal's editor shows large on a small node without a title, for a function that it draws like that. None for the others."""
    if name.startswith("Array_") and name != "Array_Set" and "Elem" not in name:
        return split_name(name[6:]).upper()
    if name.startswith("Conv_"):
        return "•"
    return SIGNS.get(name) or SIGNS.get(re.sub(r"_\w+$", "", name))


def runs(p):
    """Whether the order goes through this pin. A control rig has a struct for it."""
    return p.get("PinType.PinCategory") == '"exec"' or last(p.get("PinType.PinSubCategoryObject", "")).endswith("ExecuteContext")


PURE = ("bIsPureFunc", "bDefaultsToPureFunc")


def title(node, graph):
    """(title, second line, kind) of a node, as its editor shows it."""
    c = node.cls.replace("K2Node_", "")
    ref = lambda name: node.within(name)
    named = lambda name: unquote(ref(name).get("MemberName", ""))
    owner = lambda name: last(ref(name).get("MemberParent", ""))
    target = lambda who: "Target is %s" % split_name(who) if who and who != "None" else ""
    yes = lambda name: node.get(name) == "True"
    no_order = not any(runs(p) for p in node.pins)
    if node.get("ModelNodePath"):  # a node of a control rig, or of another graph of that family: its name in the model, with a number where there are several
        return split_name(re.sub(r"(_\d+)+$", "", re.split(r"[|.]", unquote(node.get("ModelNodePath")))[-1])) or "Node", "", "pure" if no_order else "call"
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
        mark = sign(name) if c != "CallParentFunction" and (c in ("PromotableOperator", "CommutativeAssociativeBinaryOperator") or owner("FunctionReference") in ("KismetMathLibrary", "KismetArrayLibrary", "KismetStringLibrary", "KismetTextLibrary")) else None
        if mark:
            return mark, split_name(re.sub(r"^(Array|Conv)_", "", name) if name.startswith(("Array_", "Conv_")) else re.sub(r"_\w+$", "", name)), "op"
        name = split_name(re.sub(r"_(\w+?)(?:\1)?$", "", name) if c in ("PromotableOperator", "CommutativeAssociativeBinaryOperator") else name)
        return ("Parent: " if c == "CallParentFunction" else "") + name, "" if c == "PromotableOperator" else "Using Interface" if c == "Message" else target(owner("FunctionReference")), "pure" if any(yes(k) for k in PURE) or no_order else "call"
    if c in ("VariableGet", "VariableSet", "VariableSetRef"):
        name = named("VariableReference")
        return (split_name(name) if c == "VariableGet" else "Set %s" % split_name(name) if name else "Set"), "" if c == "VariableGet" else target(owner("VariableReference")), "get" if c == "VariableGet" and no_order else "set"
    if c == "MacroInstance":
        return split_name(last(node.within("MacroGraphReference").get("MacroGraph", ""))), "", "macro"
    if c in ("DynamicCast", "ClassDynamicCast"):
        return "Cast to %s%s" % (last(node.get("TargetType")), " Class" if c.startswith("Class") else ""), "", "cast"
    if c in ("EnumEquality", "EnumInequality", "GetArrayItem"):
        return {"EnumEquality": "==", "EnumInequality": "!=", "GetArrayItem": "GET"}[c], {"EnumEquality": "Equal", "EnumInequality": "Not Equal", "GetArrayItem": "Get"}[c], "op"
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
    if runs(p):
        return "exec"
    what = {"real": get("PinSubCategory") or "float", "byte": "byte", "mcdelegate": "delegate"}.get(what, what)
    what = of if of and of != "None" and what in ("struct", "object", "class", "interface", "enum", "byte", "softobject", "softclass") else what
    return what + {"Array": "[]", "Set": "{}", "Map": " map"}.get(get("ContainerType"), "")


GENERAL = {"real": "float", "int": "int", "int64": "int", "byte": "enum", "enum": "enum", "softobject": "object", "interface": "object", "class": "object", "softclass": "object", "mcdelegate": "delegate"}


def pin_of(p, linked):
    raw, kind = unquote(p.get("PinName", "")), kind_of_pin(p)
    name = words(p["PinFriendlyName"]) if p.get("PinFriendlyName") else split_name(raw.rsplit(".", 1)[-1]) if raw not in NO_TITLE and raw != "self" else "Target" if raw == "self" else ""
    out = {"id": ("o " if p.get("Direction") == '"EGPD_Output"' else "i ") + raw, "n": name.strip(), "t": kind, "g": "exec" if kind == "exec" else GENERAL.get(unquote(p.get("PinType.PinCategory", "")), unquote(p.get("PinType.PinCategory", "")))}
    if p.get("Direction") != '"EGPD_Output"' and not linked and kind != "exec":
        thing = p.get("DefaultObject", "")
        value = last(unquote(thing)) if thing and thing != "None" else words(p["DefaultTextValue"]) if p.get("DefaultTextValue") else unquote(p.get("DefaultValue", ""))
        value = re.sub(r"(\.\d*?[1-9])0+\b|\.0+\b", lambda m: m.group(1) or ".0", value) if kind in ("float", "double") or "," in value else value
        value = chosen(value, p.get("PinType.PinSubCategoryObject", ""))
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
        if not linked and node.get("ModelNodePath") and p.get("ParentPin", "").strip("()"):  # a part of a value: on the page once something hangs on it
            continue
        out.setdefault("out" if p.get("Direction") == '"EGPD_Output"' else "in", []).append(pin_of(p, linked))
    return out


def graphs(text):
    """[{ name, nodes, links }], in the form that review_kit_core/graphs.py takes."""
    out, used, ids = [], set(), set()
    for graph, name in all_graphs(read(text)):
        name = next(x for x in [name] + ["%s %d" % (name, n) for n in range(2, len(used) + 3)] if x not in used)
        used.add(name)
        nodes = [x for x in graph.inside.values() if x.cls.startswith(("K2Node", "EdGraphNode", "AnimGraphNode", "AnimState", "AnimEntry")) or "Node" in x.cls and x.pins]
        ghosts = [x for x in nodes if x.get("EnabledState") == "Disabled" and x.get("bUserSetEnabledState") != "True" and not any(p.get("LinkedTo") for p in x.pins)]  # the gray events that Unreal puts in every new Blueprint
        nodes = [x for x in nodes if x not in ghosts]
        made = {x.name: node_of(x, name) for x in nodes}
        for x, n in made.items():  # a graph that somebody copied can have its nodes under the same number
            n["id"] = next(i for i in [n["id"], "%s-%s" % (n["id"][:30], name)] + ["%s-%s" % (n["id"][:30], k) for k in range(len(ids) + 1)] if i not in ids)
            ids.add(n["id"])
        pins = {(x.name, p.get("PinId", "")): ("o " if p.get("Direction") == '"EGPD_Output"' else "i ") + unquote(p.get("PinName", "")) for x in nodes for p in x.pins}
        links = set()
        for x in nodes:
            for p in x.pins:
                mine = (x.name, p.get("PinId", ""))
                if p.get("Direction") == '"EGPD_Output"':
                    for to in p.get("LinkedTo", "").strip("()").split(","):
                        other = tuple(to.strip().rsplit(" ", 1))  # a name can have spaces
                        if len(other) == 2 and other in pins:
                            links.add((made[x.name]["id"], pins[mine], made[other[0]]["id"], pins[other]))
        if made and not all(n["k"] == "ends" and not links for n in made.values()):
            out.append({"name": name, "nodes": list(made.values()), "links": [list(x) for x in sorted(links)]})
    return out


# ---------- materials: every expression is an object of its own, and says itself what its inputs hang on ----------

NOISE = re.compile(r"^(MaterialExpression|Material$|Function$|GraphNode|SubgraphExpression|b(Collapsed|CommentBubble|RealtimePreview|NeedToUpdatePreview|IsParameterExpression|ShowOutputNameOnPin|ShowMaskColorsOnPin|HidePreviewWindow|ShaderInputData|Show\w*)|MenuCategories|Outputs|FunctionInputs|FunctionOutputs|AttributeSetTypes|Desc$|Text$|ExpressionGUID|Group$|SortPriority|ParameterName$|ParameterId$|InputName$|InputType$|OutputName$|MaterialFunction$|Declaration$|b?LastPreviewed$|ShowCode$|NodeName$|Name$|Preview$|InputExpressions$|OutputExpressions$|PinDirection$|SubgraphName$|ReroutePins|bUsePreviewValueAsDefault$|Code$|Description$|NodeColor|NodeGuid|VariableGuid|DeclarationGuid|Id$|InputsAre|SliderM)")
ROOT = ("MaterialDomain", "BlendMode", "ShadingModel", "TwoSided", "OpacityMaskClipValue")
OUTS = {"TextureSample": ("RGB", "R", "G", "B", "A", "RGBA"), "TextureSampleParameter2D": ("RGB", "R", "G", "B", "A", "RGBA"), "VectorParameter": ("RGB", "R", "G", "B", "A", "RGBA"), "VertexColor": ("RGB", "R", "G", "B", "A"), "ParticleColor": ("RGB", "R", "G", "B", "A")}


def short_value(v):
    """(R=0.500000,G=0.500000,B=0.500000,A=1.000000) -> 0.5, 0.5, 0.5, 1. An asset by its name."""
    v = unquote(v)
    if v.startswith("("):
        inside = parts(v[1:-1])
        return ", ".join(re.sub(r"\.?0+$", "", x) if re.fullmatch(r"-?\d+\.\d+", x) else last(x) for x in inside.values()) if inside and len(inside) < 7 else ""
    return last(v) if "'" in v or v.startswith("/") else re.sub(r"(\.\d*?[1-9])0+$|\.0+$", lambda m: m.group(1) or "", v) if re.fullmatch(r"-?\d+\.\d+", v) else v


def hangs_on(value):
    """(the name of an expression, which of its outputs) for an input that is linked."""
    got = parts(value.strip()[1:-1]) if value.startswith("(") and "Expression=" in value else {}
    to = unquote(got.get("Expression", ""))
    return (re.split(r"[.:']", to.rstrip("'\""))[-1], int(got.get("OutputIndex", "0") or 0)) if to and to != "None" else None


def expression_title(x):
    """(title, second line, kind) of an expression."""
    c, name = x.cls.replace("MaterialExpression", ""), unquote(x.get("ParameterName"))
    if c == "Comment":
        return words(x.get("Text")) or "Comment", "", "comment"
    if c == "Reroute":
        return "", "", "knot"
    if c.startswith("NamedReroute"):
        return unquote(x.get("Name")) or "Named Reroute", "Named Reroute", "get"
    if name and name != "None":
        return name, split_name(c), "set"
    if c.startswith("Constant") and c != "ConstantBiasScale":  # as Unreal's editor names them: by what they are
        return ", ".join(short_value(x.get(k)) or "0" for k in {"Constant": "R", "Constant2Vector": "RG"}.get(c, "")) or short_value(x.get("Constant")) or "0", "", "pure"
    if c == "ComponentMask":
        return "Mask ( %s )" % " ".join(k for k in "RGBA" if x.get(k) == "True"), "", "pure"
    if c == "TextureCoordinate":
        return "TexCoord[%s]" % (x.get("CoordinateIndex") or "0"), "", "event"
    if c == "Composite":
        return unquote(x.get("SubgraphName")) or "Composite", "Collapsed Graph", "macro"
    if c == "MaterialFunctionCall":
        return last(x.get("MaterialFunction")) or "Material Function", "Material Function", "call"
    if c in ("FunctionInput", "FunctionOutput"):
        return unquote(x.get("InputName") or x.get("OutputName")) or split_name(c), ", ".join(w for w in (split_name(c), unquote(x.get("InputType")).replace("FunctionInput_", "")) if w), "ends"
    if c == "Custom":
        return unquote(x.get("Description")) or "Custom", "HLSL", "macro"
    return split_name(c), "", "event" if c.startswith(("Texture", "RuntimeVirtual")) else "flow" if "Switch" in c else "pure"


def material(text):
    """The graph of a material or a material function, in the same form."""
    it = read(text)
    found = {}

    def collect(o):
        for x in o.inside.values():
            if x.cls.startswith("MaterialExpression"):
                found[x.name] = x
            collect(x)
    collect(it)
    if not found:
        return []
    num = lambda x, name: float(re.match(r"-?[\d.]+", x.get(name) or "0").group(0)) if re.match(r"-?[\d.]+", x.get(name) or "0") else 0.0
    letters = lambda name: hashlib.md5(name.encode("utf-8")).hexdigest()
    nodes, links, used = {}, [], {}

    def inputs(x, into):
        out = []
        for k, v in into.items():
            to = hangs_on(v)
            if to and to[0] in found:
                out.append({"id": "i " + k, "n": split_name(re.sub(r"\(\d+\)$", "", k)) if not k.startswith("Inputs(") else unquote(parts(v.strip()[1:-1]).get("InputName", "")) or k, "t": "", "g": ""})
                links.append((to, x, "i " + k))
        return out

    def listed(x):  # FunctionInputs(0)=(…,Input=(Expression=…,InputName="UV")) and a Custom's Inputs(0)=(InputName="UV",Input=(Expression=…))
        out = {}
        for k, v in x.more.items():
            if "(" in k and not k.startswith("FunctionOutputs(") and v.startswith("("):
                inner = parts(v[1:-1])
                hung = next((w for w in inner.values() if hangs_on(w)), v)
                here = parts(hung[1:-1])
                name = unquote(inner.get("InputName") or here.get("InputName") or inner.get("Name") or "") or k
                out[name if name not in out else k] = hung
        return out
    for name, x in found.items():
        text_, second, kind = expression_title(x)
        node = nodes[name] = {"id": letters(name), "t": text_, "s": second, "k": kind, "x": num(x, "MaterialExpressionEditorX"), "y": num(x, "MaterialExpressionEditorY")}
        if kind == "comment":
            node.update(w=num(x, "SizeX") or 400.0, h=num(x, "SizeY") or 100.0)
            c = x.within("CommentColor")
            if c:
                node["color"] = "#%02x%02x%02x" % tuple(max(0, min(255, round((max(0.0, min(1.0, float(c.get(k) or 0))) ** (1 / 2.2)) * 255))) for k in "RGB")
            continue
        if x.get("Desc"):
            node["c"] = unquote(x.get("Desc"))
        node["in"] = inputs(name, dict({k: v for k, v in x.more.items() if "(" not in k}, **listed(x)))
        if x.cls.endswith("NamedRerouteUsage") and last(x.get("Declaration")) in found:  # no wire in Unreal either: it has the name of the other one
            node["t"] = expression_title(found[last(x.get("Declaration"))])[0]
        if x.get("Code"):
            code = unquote(x.get("Code"))
            node["in"].append({"id": "= Code", "n": "Code", "t": "", "g": "", "v": "%d lines, %s" % (code.count("\n") + 1, letters(code)[:4])})
        shown = {"Constant": "R", "Constant2Vector": ("R", "G"), "ComponentMask": "RGBA", "TextureCoordinate": ("CoordinateIndex",)}.get(x.cls.replace("MaterialExpression", ""), ())  # in its title already
        for k, v in x.more.items():
            if k in shown or k == "Constant" or k == "PreviewValue" and x.get("bUsePreviewValueAsDefault") != "True" or k.startswith("Const") and any(p["id"] == "i " + k[5:] for p in node["in"]):
                continue  # what is typed in counts only where nothing hangs on the input
            if "Expression=" not in v and not re.match(NOISE, k) and "(" not in k and short_value(v) and len(node["in"]) < 12:
                node["in"].append({"id": "= " + k, "n": split_name(re.sub(r"^Const(?=[A-Z])", "", k)), "t": "", "g": "", "v": short_value(v)[:200]})
    top = next((x for x in it.inside.values() if x.cls.endswith("EditorOnlyData")), None)
    if it.cls.startswith("Material") and not it.cls.startswith("MaterialFunction"):
        root = nodes[""] = {"id": letters("the material itself"), "t": it.name, "s": "Material", "k": "ends", "x": num(it, "EditorX"), "y": num(it, "EditorY")}
        root["in"] = inputs("", dict(top.more if top else {}, **it.more)) + [{"id": "= " + k, "n": split_name(k), "t": "", "g": "", "v": short_value(it.get(k))} for k in ROOT if it.get(k)]
    for (a, n), b, into in links:
        outs = OUTS.get(found[a].cls.replace("MaterialExpression", ""), ())
        made = [unquote(parts(parts(v[1:-1]).get("Output", "")[1:-1]).get("OutputName", "")) for k, v in sorted(found[a].more.items()) if k.startswith("FunctionOutputs(")]
        names = made or outs
        used.setdefault(a, {})[n] = names[n] if n < len(names) else "" if n == 0 else str(n)
    for a, outs in used.items():
        nodes[a]["out"] = [{"id": "o %d" % n, "n": name, "t": "", "g": ""} for n, name in sorted(outs.items())]
    def inside(name):
        """The nodes that it is folded up in, the innermost first, and then the graph itself."""
        way = []
        while name in found:
            name = last(found[name].get("SubgraphExpression"))
            name = name if name in found and name not in way else ""
            way.append(name)
        return way or [""]
    lines = {}
    for (a, n), b, into in links:
        out, to, mine, theirs = "o %d" % n, into, inside(a), inside(b)
        group = next(g for g in mine if g in theirs)
        if mine[0] != group:  # from out of a folded up node: there the link starts at that node, and at the same one of its outputs each time
            a, out, name = mine[mine.index(group) - 1], "o %s %d" % (letters(a)[:6], n), nodes[a]["t"]
            pins = nodes[a].setdefault("out", [])
            pins += [] if any(p["id"] == out for p in pins) else [{"id": out, "n": name, "t": "", "g": ""}]
        if theirs[0] != group:
            name = nodes[b]["t"]
            b, to = theirs[theirs.index(group) - 1], "i %s %s" % (letters(b)[:6], into)
            pins = nodes[b].setdefault("in", [])
            pins += [] if any(p["id"] == to for p in pins) else [{"id": to, "n": name, "t": "", "g": ""}]
        lines.setdefault(group, set()).add((nodes[a]["id"], out, nodes[b]["id"], to))
    out, taken = [], set()
    for group in [""] + sorted((k for k, x in found.items() if x.cls.endswith("Composite")), key=lambda k: (nodes[k]["y"], nodes[k]["x"], k)):  # what is folded up into one node has places of its own
        mine = [n for k, n in nodes.items() if inside(k)[0] == group]
        name = "Material graph" if not group else expression_title(found[group])[0]
        name = next(x for x in [name] + ["%s %d" % (name, k) for k in range(2, len(taken) + 3)] if x not in taken)
        taken.add(name)
        if mine:
            out.append({"name": name, "nodes": mine, "links": [list(x) for x in sorted(lines.get(group, ()))]})
    return out
