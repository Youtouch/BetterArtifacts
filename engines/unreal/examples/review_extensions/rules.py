# The studio's own rules for who looks and what counts as approved. They are in a file of their own that doesn't import unreal, so that a build
# machine and Epic's Submit Tool, which run without the editor, can ask them too (review_kit_core/gate.py).
from review_kit_core import extend

WEAPONS = "/Game/Weapons"


# Who is suggested when a weapon is handed over. "> Sam" is asked once the ones before have approved.
@extend.reviewers(folder=WEAPONS)
def weapon_reviewers(asset):
    return ["Kim", "> Sam"] if "/Boss/" in asset else ["Kim"]


# What an approved review still lacks. It is asked where ReviewKit/settings.json has "approval" for the folder.
@extend.approval("Weapons need a task", folder=WEAPONS)
def has_task(asset, review):
    if not review["task"]:
        return "weapons need a task from the tracker"


# What else has to happen. The event is the one of the setting "events".
@extend.on("answered", folder=WEAPONS)
def tell_design(event):
    print("%s answered %s: %s" % (event["who"], event["name"], event["answer"]))
