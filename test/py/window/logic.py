"""Unreal's own text of a Blueprint with graphs, as its exporter writes it: for the stand-in. The Blueprint is made up."""
import hashlib

ME = "/Game/Weapons/BP_Rifle.BP_Rifle"


def guid(*words):
    return hashlib.md5("|".join(map(str, words)).encode()).hexdigest().upper()


class Node:
    def __init__(self, cls, name, at, more="", pins=(), same=None, module="BlueprintGraph"):
        self.cls, self.name, self.at, self.more, self.pins, self.same, self.module = cls, name, at, more, list(pins), same or name, module
        self.to = {}

    def pin(self, name):
        return guid(self.same, "pin", name)


def link(a, out, b, into):
    a.to.setdefault(out, []).append((b, into))
    b.to.setdefault(into, []).append((a, out))


def pin(name, kind="exec", out=False, value="", friendly="", more="", of="None", text=""):
    return dict(name=name, kind=kind, out=out, value=value, friendly=friendly, more=more, of=of, text=text)


def pin_text(node, p):
    sub = ""
    kind = p["kind"]
    if kind in ("float", "double"):
        kind, sub = "real", p["kind"]
    to = "".join("%s %s," % (b.name, b.pin(q)) for b, q in node.to.get(p["name"], []))
    return ('CustomProperties Pin (PinId=%s,PinName="%s",%s%sPinType.PinCategory="%s",PinType.PinSubCategory="%s",PinType.PinSubCategoryObject=%s,PinType.PinSubCategoryMemberReference=(),PinType.PinValueType=(),PinType.ContainerType=None,'
            'PinType.bIsReference=False,%s%s%sPersistentGuid=00000000000000000000000000000000,bHidden=False,bNotConnectable=False,%sbOrphanedPin=False,)'
            % (node.pin(p["name"]), p["name"], 'PinFriendlyName=NSLOCTEXT("K2Node", "%s", "%s"),' % (p["friendly"], p["friendly"]) if p["friendly"] else "", 'Direction="EGPD_Output",' if p["out"] else "", kind, sub, p["of"],
               'DefaultValue="%s",' % p["value"] if p["value"] else "", "DefaultTextValue=%s," % p["text"] if p["text"] else "", "LinkedTo=(%s)," % to if to else "", p["more"] or "bAdvancedView=False,")).replace("bHidden=False,bNotConnectable=False,bHidden=True,", "bHidden=True,bNotConnectable=False,")


def text(graphs, more=""):
    """graphs: [(what it is in the Blueprint, its name, [nodes])]."""
    out = ['Begin Object Class=/Script/Engine.Blueprint Name="BP_Rifle" ExportPath="/Script/Engine.Blueprint\'%s\'"' % ME]
    for _, name, nodes in graphs:
        out.append('   Begin Object Class=/Script/Engine.EdGraph Name="%s" ExportPath="/Script/Engine.EdGraph\'%s:%s\'"' % (name, ME, name))
        out += ['      Begin Object Class=/Script/%s.%s Name="%s" ExportPath="x"\n      End Object' % (n.module, n.cls, n.name) for n in nodes]
        out.append("   End Object")
    for _, name, nodes in graphs:
        out.append('   Begin Object Name="%s" ExportPath="/Script/Engine.EdGraph\'%s:%s\'"' % (name, ME, name))
        for n in nodes:
            out.append('      Begin Object Name="%s" ExportPath="x"' % n.name)
            out += ["         " + x for x in n.more.split("\n") if x]
            out += ["         NodePosX=%d" % n.at[0]] * bool(n.at[0]) + ["         NodePosY=%d" % n.at[1]] * bool(n.at[1])
            out.append("         NodeGuid=%s" % guid(n.same))
            out += ["         " + pin_text(n, p) for p in n.pins]
            out.append("      End Object")
        out += ['      Schema="/Script/CoreUObject.Class\'/Script/BlueprintGraph.EdGraphSchema_K2\'"'] + ['      Nodes(%d)="/Script/%s.%s\'%s\'"' % (i, n.module, n.cls, n.name) for i, n in enumerate(nodes)] + ["   End Object"]
    count = {}
    for what, name, _ in graphs:
        if what:
            out.append('   %s(%d)="/Script/Engine.EdGraph\'%s\'"' % (what, count.get(what, 0), name))
            count[what] = count.get(what, 0) + 1
    return "\r\n".join("\r\n".join(x.split("\n")) for x in out + [more.rstrip()] * bool(more) + ["End Object", ""])


def rifle(now=True, large=False):
    """A rifle that fires: as it was submitted, and as somebody has it now, with the damage changed, a check for ammo, and no more sound."""
    f = lambda who, name, pure=False: ('bIsPureFunc=True\n' if pure else "") + 'FunctionReference=(MemberParent="/Script/CoreUObject.Class\'/Script/%s\'",MemberName="%s")\n' % (who, name)
    begin = Node("K2Node_Event", "K2Node_Event_0", (0, 0), 'EventReference=(MemberParent="/Script/CoreUObject.Class\'/Script/Engine.Actor\'",MemberName="ReceiveBeginPlay")\nbOverrideFunction=True\nbCommentBubblePinned=True\nEnabledState=Disabled\nbCommentBubbleVisible=True\n'
                 'NodeComment="This node is disabled and will not be called.\\nDrag off pins to build functionality."', [pin("OutputDelegate", "delegate", True), pin("then", out=True)])
    fire = Node("K2Node_CustomEvent", "K2Node_CustomEvent_0", (0, 208), 'CustomFunctionName="ServerFire"\nNodeComment="Runs on the server"', [pin("OutputDelegate", "delegate", True), pin("then", out=True), pin("AimPoint", "struct", True, of='"/Script/CoreUObject.ScriptStruct\'/Script/CoreUObject.Vector\'"')])
    check = Node("K2Node_IfThenElse", "K2Node_IfThenElse_0", (336, 208), "", [pin("execute"), pin("Condition", "bool", value="true"), pin("then", out=True, friendly="true"), pin("else", out=True, friendly="false")])
    more = Node("K2Node_PromotableOperator", "K2Node_PromotableOperator_0", (128, 368), 'bIsPureFunc=True\nOperationName="Greater"\nFunctionReference=(MemberParent="/Script/CoreUObject.Class\'/Script/Engine.KismetMathLibrary\'",MemberName="Greater_IntInt")', [pin("A", "int"), pin("B", "int", value="0"), pin("ReturnValue", "bool", True)])
    ammo = Node("K2Node_VariableGet", "K2Node_VariableGet_0", (-48, 384), 'VariableReference=(MemberName="AmmoInClip",bSelfContext=True)', [pin("AmmoInClip", "int", True), pin("self", "object", friendly="Target", more="bHidden=True,", of='"/Script/Engine.BlueprintGeneratedClass\'%s_C\'"' % ME)])
    hurt = Node("K2Node_CallFunction", "K2Node_CallFunction_0", (640, 192), f("Engine.GameplayStatics", "ApplyDamage"), [pin("execute"), pin("then", out=True), pin("self", "object", friendly="Target", more="bHidden=True,"), pin("DamagedActor", "object", of='"/Script/CoreUObject.Class\'/Script/Engine.Actor\'"'),
                pin("BaseDamage", "float", value="34.000000" if now else "28.000000"), pin("DamageTypeClass", "class", more="bAdvancedView=True,", of='"/Script/CoreUObject.Class\'/Script/Engine.DamageType\'"'), pin("ReturnValue", "float", True)])
    say = Node("K2Node_CallFunction", "K2Node_CallFunction_1", (976, 192), f("Engine.KismetSystemLibrary", "PrintString") + "AdvancedPinDisplay=Hidden", [pin("execute"), pin("then", out=True), pin("InString", "string", value="Hit (a \\\"good\\\" one)"), pin("Duration", "float", value="2.000000", more="bAdvancedView=True,")])
    sound = Node("K2Node_CallFunction", "K2Node_CallFunction_2", (976, 416), f("Engine.GameplayStatics", "PlaySound2D"), [pin("execute"), pin("then", out=True), pin("Sound", "object", of='"/Script/CoreUObject.Class\'/Script/Engine.SoundBase\'"')])
    knot = Node("K2Node_Knot", "K2Node_Knot_0", (880, 440), "", [pin("InputPin"), pin("OutputPin", out=True)])
    note = Node("EdGraphNode_Comment", "EdGraphNode_Comment_0", (592, 112), 'CommentColor=(R=0.050000,G=0.200000,B=0.500000,A=1.000000)\nNodeWidth=704\nNodeHeight=448\nNodeComment="%s"' % ("Damage and feedback" if now else "Damage"), module="UnrealEd")
    event = [begin, fire, hurt, say, note] + ([check, more, ammo] if now else [knot, sound])
    link(fire, "then", check if now else hurt, "execute")
    if now:
        link(check, "then", hurt, "execute")
        link(ammo, "AmmoInClip", more, "A")
        link(more, "ReturnValue", check, "Condition")
        link(hurt, "then", say, "execute")
    else:
        link(hurt, "then", knot, "InputPin")
        link(hurt, "then", say, "execute")
        link(knot, "OutputPin", sound, "execute")
    enter = Node("K2Node_FunctionEntry", "K2Node_FunctionEntry_1", (0, 0), 'FunctionReference=(MemberName="Reload")', [pin("then", out=True), pin("Rounds", "int", True)])
    put = Node("K2Node_VariableSet", "K2Node_VariableSet_0", (288, 0), 'VariableReference=(MemberName="AmmoInClip",bSelfContext=True)', [pin("execute"), pin("then", out=True), pin("AmmoInClip", "int", value="0"), pin("Output_Get", "int", True)])
    link(enter, "then", put, "execute")
    link(enter, "Rounds", put, "AmmoInClip")
    build = Node("K2Node_FunctionEntry", "K2Node_FunctionEntry_0", (0, 0), 'FunctionReference=(MemberName="UserConstructionScript")', [pin("then", out=True)])
    made = Node("K2Node_Event", "K2Node_Event_0", (0, 0), "", [pin("then", out=True)], same="made")
    rows = []
    for n in range(40 if large else 0):
        a, b = Node("K2Node_CustomEvent", "K2Node_CustomEvent_%d" % (n + 9), (0, 1400 + n * 300), 'CustomFunctionName="Wave%d"' % n, [pin("then", out=True)]), Node("K2Node_CallFunction", "K2Node_CallFunction_%d" % (n + 9), (400, 1400 + n * 300), f("Engine.Actor", "K2_DestroyActor"), [pin("execute"), pin("then", out=True)])
        link(a, "then", b, "execute")
        rows += [a, b]
    return text([("UbergraphPages", "EventGraph", event + rows), ("FunctionGraphs", "UserConstructionScript", [build]), ("FunctionGraphs", "Reload", [enter, put]), ("", "ExecuteUbergraph_BP_Rifle", [made])])


def paint(rough=0.4):
    """A material with a layered roughness, as Unreal writes one: every expression an object of its own."""
    def one(cls, name, at, *more):
        return ('   Begin Object Class=/Script/Engine.MaterialExpression%s Name="MaterialExpression%s_%s" ExportPath="x"\n   End Object' % (cls, cls, name),
                '   Begin Object Name="MaterialExpression%s_%s" ExportPath="x"\n%s\n      MaterialExpressionEditorX=%d\n      MaterialExpressionEditorY=%d\n      MaterialExpressionGuid=%s\n      Material="/Script/Engine.Material\'M_Paint\'"\n   End Object'
                % (cls, name, "\n".join("      " + x for x in more), at[0], at[1], guid(cls, name)))
    on = lambda cls, name, more="": '(Expression="/Script/Engine.MaterialExpression%s\'M_Paint:MaterialExpression%s_%s\'"%s)' % (cls, cls, name, more)
    all_ = [one("TextureSample", "0", (-900, 0), 'Texture="/Script/Engine.Texture2D\'/Game/Materials/T_Scratches.T_Scratches\'"'), one("ScalarParameter", "0", (-900, 300), "DefaultValue=%f" % rough, 'ParameterName="Roughness"'),
            one("Multiply", "0", (-500, 200), "A=" + on("TextureSample", "0", ",OutputIndex=1,Mask=1,MaskR=1"), "B=" + on("ScalarParameter", "0")), one("VectorParameter", "0", (-500, -100), "DefaultValue=(R=0.600000,G=0.100000,B=0.050000,A=1.000000)", 'ParameterName="Tint"'),
            one("Custom", "0", (-500, 500), 'Code="float3 a = Tint;\\r\\nreturn a * 2;"', 'Description="Glow"', 'Inputs(0)=(InputName="Tint",Input=%s)' % on("VectorParameter", "0")), one("Comment", "0", (-960, 150), "SizeX=900", "SizeY=260", 'Text="Roughness"')]
    data = ('   Begin Object Class=/Script/Engine.MaterialEditorOnlyData Name="M_PaintEditorOnlyData" ExportPath="x"\n   End Object',
            '   Begin Object Name="M_PaintEditorOnlyData" ExportPath="x"\n      BaseColor=%s\n      Roughness=%s\n      EmissiveColor=%s\n      ExpressionCollection=(Expressions=("/Script/Engine.MaterialExpressionMultiply\'M_Paint:MaterialExpressionMultiply_0\'"))\n   End Object'
            % (on("VectorParameter", "0", ",Mask=1,MaskR=1,MaskG=1,MaskB=1"), on("Multiply", "0"), on("Custom", "0")))
    return "\r\n".join("\n".join(['Begin Object Class=/Script/Engine.Material Name="M_Paint" ExportPath="x"'] + [a for a, _ in all_ + [data]] + [b for _, b in all_ + [data]]
                                 + ["   BlendMode=BLEND_Masked", "   EditorOnlyData=\"/Script/Engine.MaterialEditorOnlyData'M_PaintEditorOnlyData'\"", "End Object", ""]).split("\n"))


def sparks(rate=90.0, material="M_Spark", warm=0, drag=True):
    """A Niagara system as Unreal writes one: its emitter, two modules with their numbers kept beside the script, and a renderer."""
    import struct
    numbers = ",".join(str(b) for b in (struct.pack("<ff", rate, 0.5) if drag else struct.pack("<f", rate)))
    call = lambda n, name, *pins: ['    Begin Object Class=/Script/NiagaraEditor.NiagaraNodeFunctionCall Name="Call_%d"' % n, '     FunctionDisplayName="%s"' % name, "     ChangeId=%s" % guid(rate, n)] + list(pins) + ["    End Object"]
    return "\r\n".join(['Begin Object Class=/Script/Niagara.NiagaraSystem Name="NS_Hit" ExportPath="x"',
                        ' Begin Object Class=/Script/Niagara.NiagaraEmitter Name="Sparks_0" ExportPath="x"',
                        '  Begin Object Class=/Script/Niagara.NiagaraScript Name="EmitterUpdateScript"', "  End Object",
                        '  Begin Object Class=/Script/Niagara.NiagaraSpriteRendererProperties Name="Renderer_0"', "  End Object",
                        '  Begin Object Class=/Script/NiagaraEditor.NiagaraScriptSource Name="Source_0"', '   Begin Object Class=/Script/NiagaraEditor.NiagaraGraph Name="Graph_0"']
                       + call(0, "SpawnRate", '     CustomProperties Pin (PinId=A1,PinName="Loop",DefaultValue="Once",AutogeneratedDefaultValue="Infinite")') + (call(1, "Drag") if drag else [])
                       + ["   End Object", "  End Object", '  Begin Object Name="Renderer_0"', "   Material=\"/Script/Engine.Material'/Game/FX/%s.%s'\"" % (material, material), "  End Object",
<<<<<<< HEAD
                          '  Begin Object Name="EmitterUpdateScript"', '   RapidIterationParameters=(SortedParameterOffsets=(%s(Name="Constants.Sparks.SpawnRate.SpawnRate",TypeDefHandle=(RegisteredTypeIndex=12))),ParameterData=(%s))'
                          % ('(Name="Constants.Sparks.Drag.Amount",TypeDefHandle=(RegisteredTypeIndex=12),Offset=4),' if drag else "", numbers), "  End Object",
=======
                          '  Begin Object Name="EmitterUpdateScript"', '   RapidIterationParameters=(SortedParameterOffsets=(%s(Offset=0,Name="Constants.Sparks.SpawnRate.SpawnRate",TypeDefHandle=(RegisteredTypeIndex=12))),ParameterData=(%s))'
                          % ('(Offset=4,Name="Constants.Sparks.Drag.Amount",TypeDefHandle=(RegisteredTypeIndex=12)),' if drag else "", numbers), "  End Object",
>>>>>>> origin/main
                          '  UniqueEmitterName="Sparks"', "  VersionData(0)=(bLocalSpace=True)", " End Object", ' EmitterHandles(0)=(Name="Sparks",bIsEnabled=True)'] + ([" WarmupTickCount=%d" % warm] if warm else []) + ["End Object", ""])
