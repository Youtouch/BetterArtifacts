# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Unreal's own question before something is submitted (Data Validation) asks for the approval too, in the folders where the studio
wants one: "approval" in ReviewKit/settings.json. What counts is in review_kit_core/gate.py, which a build machine asks as well.
"""
import time

import unreal

from review_kit_core import gate, rounds, studio
from review_kit_core.engine import ENGINE as E
from review_kit_core.team import place

from .editor import quiet
from .game import path_of

KEPT = 5.0  # seconds: a changelist is asked about one asset at a time, and all of them mean the same reviews
_read = [None, 0.0, []]


def reviews():
    now, folder = time.monotonic(), place()
    if _read[0] != folder or now - _read[1] > KEPT:
        _read[:] = [folder, time.monotonic(), rounds.read_all(folder)]
    return _read[2]


def about(asset):
    """What stands against submitting an asset, as gate.look() says it, or None."""
    path = path_of(asset)
    if not studio.of(path, "approval"):
        return None
    folder = E.project()["folder"]
    file = gate.short(folder, quiet(E.file_of, path) or "")
    return next((x for x in gate.look(folder, [file], reviews(), place()) if not x["ok"]), None) if file else None


@unreal.uclass()
class ReviewGuard(unreal.EditorValidatorBase):

    @unreal.ufunction(override=True)
    def k2_can_validate(self, usecase):
        return usecase == unreal.DataValidationUsecase.PRE_SUBMIT and any(x.get("approval") for x in (studio.settings().get("folders") or {}).values())

    @unreal.ufunction(override=True)
    def k2_can_validate_asset(self, asset):
        return bool(asset and studio.of(path_of(asset), "approval"))

    @unreal.ufunction(override=True)
    def k2_validate_loaded_asset(self, asset):
        wrong = about(asset)
        if not wrong:
            self.asset_passes(asset)
            return unreal.DataValidationResult.VALID
        words = unreal.Text("%s %s before it is submitted: %s. Press Review to see it" % (asset.get_name(), gate.HOW[wrong["how"]], wrong["words"]))
        if wrong["how"] == "must":
            self.asset_fails(asset, words)
            return unreal.DataValidationResult.INVALID
        self.asset_warning(asset, words)
        return unreal.DataValidationResult.VALID


_guard = []  # Unreal lets go of what nobody in Python holds


def start():
    if not _guard:
        _guard.append(ReviewGuard())
        unreal.get_editor_subsystem(unreal.EditorValidatorSubsystem).add_validator(_guard[0])
