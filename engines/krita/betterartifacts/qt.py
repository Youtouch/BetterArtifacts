"""Qt as this Krita has it: 5 up to Krita 5, 6 from Krita 6. Without Krita (tests), whichever is installed."""
try:
    from krita import Krita
    inside = True
except ImportError:
    Krita, inside = None, False

if inside and int(Krita.instance().version().split(".")[0]) >= 6:
    from PyQt6 import QtCore, QtGui, QtWidgets
else:
    from PyQt5 import QtCore, QtGui, QtWidgets
