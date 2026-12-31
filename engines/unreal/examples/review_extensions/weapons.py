# An example of what a studio can add to the review window. Copy it to Content/Python/review_extensions in your project, or in one of your
# plugins, and change it: nothing else has to be done, and an update of the window leaves it alone.
#
# In this made-up project a weapon is an asset of the class WeaponDefinition (or of a Blueprint called BP_WeaponDefinition). It names a
# model, the effect at its muzzle and a few numbers.
import unreal

import review_window
from review_kit_core import extend

NEEDS = 1  # the version of extend.API that this was written for
WEAPONS = "/Game/Weapons"


def part(asset, name):
    """The address of an asset that a weapon names, or None."""
    thing = unreal.load_asset(asset).get_editor_property(name)
    return thing.get_path_name().split(".")[0] if thing else None


# 1. A kind of asset. Selected in the Content Browser it opens as its model, with its own numbers beside it to try.
@extend.asset("Weapon", classes=["WeaponDefinition", "BP_WeaponDefinition"])
def weapon(asset):
    return {
        "show": part(asset, "Mesh"),
        "values": [asset + ".Damage", asset + ".Spread"],
        "question": "Does this weapon look and feel right?",
    }


# 2. A kind that nothing else can show: the effect where it belongs, at the muzzle, frame by frame. Its assets are called MF_...
@extend.asset("Muzzle flash", match=lambda asset: asset.rsplit("/", 1)[-1].startswith("MF_"), folder=WEAPONS)
class MuzzleFlash:
    frames, fps = 30, 60

    def build(self, asset, at, turn):
        """Puts it in the level. Whatever comes back is looked after: hidden, framed by the cameras, and taken out again."""
        gun = review_window.place(unreal.load_asset(part(asset, "Mesh")), at, turn)
        self.angle = turn.yaw
        return [gun]

    def step(self, actors, frame, seconds, values):
        """The same frame has to give the same picture, whichever one was shown before."""
        kick = max(0.0, 1.0 - seconds * 8)
        actors[0].set_actor_rotation(unreal.Rotator(roll=0.0, pitch=6.0 * kick, yaw=self.angle), False)


# 3. Values that aren't a property of an asset: here two numbers that the studio keeps in a table of its own.
BALANCE = {}


@extend.values("Balance", folder=WEAPONS)
class Balance:
    def find(self, asset):
        now = BALANCE.setdefault(asset, {"Price": 1200, "Rarity": "Common"})
        return [
            extend.Value("Price", now["Price"], lo=0, hi=5000, help="In the shop, in coins"),
            extend.Value("Rarity", now["Rarity"], options=["Common", "Rare", "Legendary"]),
        ]

    def put(self, asset, name, value):
        """Somebody moved a slider: try it, in memory only. When the review closes, the first one comes back the same way."""
        BALANCE[asset][name] = value

    def write(self, asset, values):
        """Apply was pressed. This is where you would write your file or ask your server."""
        BALANCE[asset].update(values)


# 4. A check. It is asked with Check it, and whenever a weapon is handed over. The reviewer sees what it says.
@extend.check("Weapon numbers", folder=WEAPONS)
def numbers(asset):
    thing = unreal.load_asset(asset)
    try:
        damage = thing.get_editor_property("Damage")
    except Exception:
        return  # another kind of asset in this folder
    if damage <= 0:
        yield "it does no damage"
    elif damage > 100:
        yield extend.warn("it does %d damage, more than any other weapon" % damage)
