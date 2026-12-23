"""MTime as in https://help.autodesk.com/cloudhelp/2027/ENU/MAYA-API-REF/py_ref/class_open_maya_1_1_m_time.html"""
RATE = {6: 24.0, 8: 30.0}


class MTime:
    kSeconds, kFilm, kNTSCFrame = 2, 6, 8
    _ui = 6

    def __init__(self, value=1.0, unit=6):
        self._seconds = value if unit == self.kSeconds else value / RATE[unit]

    def asUnits(self, unit):
        return self._seconds if unit == self.kSeconds else self._seconds * RATE[unit]

    @staticmethod
    def uiUnit():
        return MTime._ui
