import json, os, sys
here = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [here, os.path.join(here, "..", "..", "engines", "unreal")]
import unreal
import review_kit_bridge as rk


class Shape(unreal.EnumBase):
    pass


Shape.DOT = Shape("DOT")
Shape.SPARK = Shape("SPARK")

flame = unreal.Obj(rate=60.0, size_end=4, color=unreal.LinearColor(1.0, 0.5, 0.0, 1.0), shape=Shape.DOT, glow=True)
asset = unreal.Obj(_name="DA_Campfire", flame=flame, label="Camp fire")
unreal.ASSETS["/Game/FX/Campfire/DA_Campfire"] = asset

print(rk.export_tokens("/Game/FX/Campfire/DA_Campfire",
                       {"Flame.Rate": (0, 400), "Flame.Color": None, "Flame.Shape": None, "Flame.Glow": None, "Label": None},
                       prefix="", group="Fire"))

fb = {"review": "campfire", "apply": {"option": "b", "set": [
    {"token": "flame-rate", "value": "120", "src": "/Game/FX/Campfire/DA_Campfire.Flame.Rate"},
    {"token": "flame-size-end", "value": "7.6", "src": "/Game/FX/Campfire/DA_Campfire.Flame.SizeEnd"},
    {"token": "flame-color", "value": "#ff8800", "src": "/Game/FX/Campfire/DA_Campfire.Flame.Color"},
    {"token": "flame-shape", "value": "spark", "src": "/Game/FX/Campfire/DA_Campfire.Flame.Shape"},
    {"token": "flame-glow", "value": "false", "src": "/Game/FX/Campfire/DA_Campfire.Flame.Glow"},
    {"token": "bad", "value": "1", "src": "/Game/FX/Campfire/DA_Campfire.Flame.Nope"},
    {"token": "loose", "value": "3"},
]}}
old = rk.apply_feedback(json.dumps(fb))
f = asset.props["flame"].props
assert f["rate"] == 120.0 and isinstance(f["rate"], float), f
assert f["size_end"] == 8 and isinstance(f["size_end"], int), f
assert f["shape"].name == "SPARK", f
assert f["glow"] is False
assert abs(f["color"].g - rk._to_linear(0x88 / 255)) < 1e-6
assert rk._hex(f["color"]) == "#ff8800", rk._hex(f["color"])
assert old["/Game/FX/Campfire/DA_Campfire.Flame.Rate"] == "60.0"
assert old["/Game/FX/Campfire/DA_Campfire.Flame.Glow"] == "true"
assert unreal.SAVED == ["/Game/FX/Campfire/DA_Campfire"]
assert any("Nope" in str(l) or "nope" in str(l) for l in unreal.LOG), unreal.LOG
rk.restore(old)
assert asset.props["flame"].props["rate"] == 60.0 and asset.props["flame"].props["shape"].name == "DOT"
print("unreal bridge logic ok")
