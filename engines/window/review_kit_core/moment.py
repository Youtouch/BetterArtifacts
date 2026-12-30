# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""Any moment of the running game, not only an effect that starts: whoever plays presses a button in the window, and has a few
seconds to go back into the game before it is caught."""
import time

from .setup import number

BEFORE, FPS = 3.0, 60


class Moment:
    def __init__(self, seconds, running, say):
        """running: the game runs already, so the person is there. Otherwise they press once more when they are: go()."""
        self.seconds, self.say, self.at, self.told = max(1, min(4, int(number(seconds, 1)))), say, None, 0
        if running:
            self.go()

    @property
    def frames(self):
        return self.seconds * FPS

    def go(self):
        self.at = self.at or time.monotonic() + BEFORE

    def due(self):
        """Whether it is time. Counts down on the page until then."""
        left = self.at and self.at - time.monotonic()
        if left is not None and left <= 0:
            return True
        word = None if left is None else int(left) + 1
        if word != self.told:
            self.told = word
            self.say({"is": "count", "left": word})
        return False
