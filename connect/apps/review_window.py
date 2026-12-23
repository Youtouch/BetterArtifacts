"""The Review window for apps with Python and Qt in them (Nuke, Maya): the versions, the page, the notes with the reviewer's drawing over
the picture they saw, and the answers. What it does is in review_desk.py; the app is the object given to Window."""
import math
import os
import webbrowser
from pathlib import Path

try:  # Nuke 16 and Maya 2025 and newer have PySide6, the ones before PySide2
    from PySide6 import QtCore, QtGui, QtWidgets
except ImportError:
    from PySide2 import QtCore, QtGui, QtWidgets

from .review_desk import Desk, Problem, line_of
from .review_notes import RGB, WORDS

Qt = QtCore.Qt


def plain(text="", wrap=True):
    label = QtWidgets.QLabel(text)
    label.setTextFormat(Qt.PlainText)  # notes are other people's words: never read as HTML
    label.setWordWrap(wrap)
    label.setTextInteractionFlags(Qt.TextSelectableByMouse)
    return label


class Preview(QtWidgets.QWidget):
    """The picture a note is about, with what was drawn on it. Shapes are fractions of the picture."""

    def __init__(self):
        super().__init__()
        self.setMinimumSize(240, 135)
        self.setSizePolicy(QtWidgets.QSizePolicy.Expanding, QtWidgets.QSizePolicy.Expanding)
        self.picture, self.stage, self.note = QtGui.QPixmap(), None, None

    def show_note(self, note, path, stage):
        self.note, self.stage = note, stage
        self.picture = QtGui.QPixmap(path) if path else QtGui.QPixmap()
        self.update()

    def paintEvent(self, _event):
        p = QtGui.QPainter(self)
        p.setRenderHint(QtGui.QPainter.Antialiasing)
        p.setRenderHint(QtGui.QPainter.SmoothPixmapTransform)
        p.fillRect(self.rect(), QtGui.QColor(24, 24, 26))
        if self.picture.isNull():
            p.setPen(QtGui.QColor(150, 150, 155))
            p.drawText(self.rect(), Qt.AlignCenter, "The picture shows here" if not self.note else "No picture: this list didn't make that page")
            return
        w, h = self.stage or [self.picture.width(), self.picture.height()]

        def fit(w, h, box):
            k = min(box.width() / w, box.height() / h)
            return QtCore.QRectF(box.x() + (box.width() - w * k) / 2, box.y() + (box.height() - h * k) / 2, w * k, h * k)
        stage = fit(w, h, QtCore.QRectF(self.rect()))  # versions of another size sit in the middle of the page's stage, as on the page
        p.drawPixmap(fit(self.picture.width(), self.picture.height(), stage), self.picture, QtCore.QRectF(self.picture.rect()))
        if self.note and self.note["shape"]:
            path = shape_path(self.note["shape"], stage)
            for color, width in ((QtGui.QColor(0, 0, 0, 150), 5), (QtGui.QColor(*RGB[self.note["meaning"]]), 2.5)):
                p.setPen(QtGui.QPen(color, width, Qt.SolidLine, Qt.RoundCap, Qt.RoundJoin))
                p.drawPath(path)


def shape_path(shape, stage):
    path = QtGui.QPainterPath()

    def at(x, y):
        return QtCore.QPointF(stage.x() + x * stage.width(), stage.y() + y * stage.height())
    kind = shape["kind"]
    if kind == "pen":
        for run in shape["runs"]:
            path.moveTo(at(*run[0]))
            for q in run[1:] or run:
                path.lineTo(at(*q))
    elif kind == "arrow":
        a, b = at(*shape["points"][0]), at(*shape["points"][1])
        path.moveTo(a)
        path.lineTo(b)
        way, size = math.atan2(b.y() - a.y(), b.x() - a.x()), 12
        for turn in (2.6, -2.6):
            path.moveTo(b)
            path.lineTo(b + QtCore.QPointF(math.cos(way + turn) * size, math.sin(way + turn) * size))
    elif "box" in shape:
        x, y, w, h = shape["box"]
        box = QtCore.QRectF(at(x, y), at(x + w, y + h)).normalized()
        if kind == "circle":
            path.addEllipse(box)
        elif kind == "box":
            path.addRect(box)
        else:
            path.moveTo(box.topLeft())
            path.lineTo(box.bottomRight())
            path.moveTo(box.topRight())
            path.lineTo(box.bottomLeft())
    else:
        path.addEllipse(at(*shape["points"][0]), 7, 7)
    return path


class Window(QtWidgets.QDialog):
    def __init__(self, app, parent=None):
        super().__init__(parent)
        self.setWindowFlags(Qt.Window)
        self.setWindowTitle("Review")
        self.resize(560, 720)
        self.desk, self.app, self.filling = Desk(app), app, False
        self.rows, self.on = [], None  # the notes in the table, and the one below it
        self.tabs = QtWidgets.QTabWidget()
        self.tabs.addTab(self._send_tab(), "Send")
        self.tabs.addTab(self._notes_tab(), "Notes")
        self.said = plain()
        box = QtWidgets.QVBoxLayout(self)
        box.addWidget(self.tabs)
        box.addWidget(self.said)

    # ---------- parts ----------

    def _button(self, text, do, tip=""):
        b = QtWidgets.QPushButton(text)
        b.setAutoDefault(False)
        b.setToolTip(tip)
        b.clicked.connect(lambda *_: self.run(do))
        return b

    def _send_tab(self):
        page = QtWidgets.QWidget()
        box = QtWidgets.QVBoxLayout(page)
        row = QtWidgets.QHBoxLayout()
        row.addWidget(self._button("Add this frame", self.add_frame, "Keep the frame you see as a version"))
        row.addStretch(1)
        self.first, self.last = QtWidgets.QSpinBox(), QtWidgets.QSpinBox()
        for spin, word in ((self.first, "from"), (self.last, "to")):
            spin.setRange(-1000000, 1000000)
            row.addWidget(QtWidgets.QLabel(word))
            row.addWidget(spin)
        row.addWidget(self._button("Add this range", self.add_range, "Keep these frames as a version that plays"))
        box.addLayout(row)
        self.kind = QtWidgets.QComboBox()
        self.kind.currentIndexChanged.connect(lambda *_: self.run(self._pick_kind))
        box.addWidget(self.kind)
        self.versions = QtWidgets.QListWidget()
        self.versions.setEditTriggers(QtWidgets.QAbstractItemView.DoubleClicked | QtWidgets.QAbstractItemView.EditKeyPressed)
        self.versions.itemChanged.connect(lambda item: self.run(lambda: self._rename(item)))
        box.addWidget(self.versions, 1)
        row = QtWidgets.QHBoxLayout()
        row.addWidget(self._button("Up", lambda: self._move(-1), "The first one is Today, the others are what you propose"))
        row.addWidget(self._button("Down", lambda: self._move(1)))
        row.addWidget(self._button("Take off the list", self._drop, "Its pictures stay in the folder"))
        row.addStretch(1)
        box.addLayout(row)
        form = QtWidgets.QFormLayout()
        self.title, self.question, self.round = QtWidgets.QLineEdit(), QtWidgets.QLineEdit(), QtWidgets.QSpinBox()
        self.question.setPlaceholderText("Which one, and why?")
        self.round.setRange(1, 999)
        form.addRow("Title", self.title)
        form.addRow("Question", self.question)
        form.addRow("Round", self.round)
        box.addLayout(form)
        row = QtWidgets.QHBoxLayout()
        row.addWidget(self._button("Make the review page", self.make_page, "One web page with every version in it. Nothing is uploaded"), 1)
        row.addWidget(self._button("Show the folder", self.show_folder))
        box.addLayout(row)
        return page

    def _notes_tab(self):
        page = QtWidgets.QWidget()
        box = QtWidgets.QVBoxLayout(page)
        row = QtWidgets.QHBoxLayout()
        row.addWidget(self._button("Bring notes in…", self.bring_notes, "One or several .feedback.json files that reviewers sent you"))
        self.show_of = QtWidgets.QComboBox()
        self.show_of.currentIndexChanged.connect(lambda *_: self.run(self._pick_option))
        row.addWidget(self.show_of, 1)
        box.addLayout(row)
        split = QtWidgets.QSplitter(Qt.Vertical)
        self.table = QtWidgets.QTableWidget(0, 3)
        self.table.setHorizontalHeaderLabels(["Frame", "Who", "Note"])
        self.table.verticalHeader().hide()
        self.table.horizontalHeader().setStretchLastSection(True)
        self.table.setEditTriggers(QtWidgets.QAbstractItemView.NoEditTriggers)
        self.table.setSelectionBehavior(QtWidgets.QAbstractItemView.SelectRows)
        self.table.setSelectionMode(QtWidgets.QAbstractItemView.SingleSelection)
        self.table.itemSelectionChanged.connect(lambda: self.filling or self._show_note())
        self.table.cellClicked.connect(lambda *_: self.run(self._go))
        split.addWidget(self.table)
        self.preview = Preview()
        split.addWidget(self.preview)
        split.setSizes([280, 260])
        box.addWidget(split, 1)
        self.words = QtWidgets.QPlainTextEdit()
        self.words.setReadOnly(True)
        self.words.setMaximumHeight(90)
        box.addWidget(self.words)
        row = QtWidgets.QHBoxLayout()
        self.done, self.reply = QtWidgets.QCheckBox("Done"), QtWidgets.QLineEdit()
        self.reply.setPlaceholderText("Your answer")
        self.done.clicked.connect(lambda *_: self.run(self._answered))
        self.reply.editingFinished.connect(lambda: self.run(self._answered))
        row.addWidget(self.done)
        row.addWidget(self.reply, 1)
        box.addLayout(row)
        row = QtWidgets.QHBoxLayout()
        row.addWidget(self._button("Write replies", self.write_replies, "One file for each reviewer, to send back"), 1)
        row.addWidget(self._button("Remove all notes", self._remove_notes, "Takes out what this window put in, and nothing of yours"))
        box.addLayout(row)
        return page

    # ---------- doing things ----------

    def run(self, do):
        """Every button ends here: a problem is told in words, and the window shows what is kept."""
        if self.filling:
            return None
        try:
            was = self.desk.path
            if self.desk.open().path != was:  # the artist opened another file: what the fields say belongs to the one before
                self.fill(True)
            said = do()
        except (Problem, ValueError, OSError) as e:
            self.tell(str(e))
            said = None
        else:
            self.fill()
        if said:
            self.said.setText(said)
        return said

    def tell(self, words):
        self.said.setText(words)
        box = QtWidgets.QMessageBox(self)
        box.setWindowTitle("Review")
        box.setTextFormat(Qt.PlainText)
        box.setText(words)
        (getattr(box, "exec", None) or box.exec_)()  # PySide2 has only exec_

    def refresh(self):
        """When the window comes up: the file that is open may be another one."""
        self.run(lambda: None)

    def fill(self, fields=False):
        self.filling = True
        try:
            s = self.desk.state
            at = self.versions.currentRow()
            self.kind.clear()
            self.kind.addItems(["Pictures (%d)" % len(s["pictures"]), "Clips (%d)" % len(s["clips"])])
            self.kind.setCurrentIndex(0 if s["kind"] == "pictures" else 1)
            self.versions.clear()
            for v in self.desk.versions:
                item = QtWidgets.QListWidgetItem(v["name"])
                item.setToolTip(v["detail"])
                item.setFlags(item.flags() | Qt.ItemIsEditable)
                self.versions.addItem(item)
            self.versions.setCurrentRow(min(max(at, 0), self.versions.count() - 1))
            for field, value in ((self.title, s["title"]), (self.question, s["question"])):
                if fields or not field.hasFocus():
                    field.setText(value)
            self.round.setValue(s["round"])
            if fields:
                self.first.setValue(int(self.app.range()[0]))
                self.last.setValue(int(self.app.range()[1]))
            self._fill_notes()
        finally:
            self.filling = False

    def _fill_notes(self):
        s, key = self.desk.state, self._note()["key"] if self._note() else None
        self.show_of.clear()
        self.show_of.addItem("All versions", "*")
        for oid, label in self.desk.options():
            self.show_of.addItem(label, oid)
        self.show_of.setCurrentIndex(max(0, self.show_of.findData(s["show"])))
        self.rows = self.desk.shown()
        self.table.setRowCount(len(self.rows))
        at = 0
        for i, n in enumerate(self.rows):
            f = n["frames"][0] if n["frames"] else None
            cells = ["" if not f else "%d" % f[0] if f[0] == f[1] else "%d-%d" % tuple(f), n["who"], n["title"]]
            for k, text in enumerate(cells):
                item = QtWidgets.QTableWidgetItem(text)
                if k == 2:
                    item.setIcon(swatch(n["meaning"]))
                if self.desk.done(n):
                    item.setForeground(QtGui.QBrush(QtGui.QColor(128, 128, 132)))
                self.table.setItem(i, k, item)
            at = i if n["key"] == key else at
        if self.rows:
            self.table.selectRow(at)
        self._show_note()

    def _note(self):
        at, rows = self.table.currentRow(), self.rows
        return rows[at] if 0 <= at < len(rows) else None

    def _show_note(self):
        n, was = self._note(), self.on
        self.on = n
        for w in (self.done, self.reply):
            w.setEnabled(bool(n))
        path = stage = None
        if n and n["take"]:
            data = n["take"]["data"]
            pictures = self.desk.pictures_of(n["take"])
            i = (n["frames"][0][0] - data["start"]) // data["step"] if n["frames"] and "step" in data else 0
            path = pictures[max(0, min(len(pictures) - 1, i))]
            stage = self.desk._page_for(self.desk.state["docs"])["stage"]
        self.preview.show_note(n, path if path and os.path.isfile(path) else None, stage)
        if not n:
            self.words.setPlainText("")
            self.done.setChecked(False)
            self.reply.setText("")
            return
        about = [WORDS.get(n["meaning"], "Note") + (" on " + n["label"] if n["label"] else ""), n["priority"] + " priority" if n["priority"] else "", ", ".join(n["tags"]), n["ref"]]
        lines = ["%s%s" % (n["who"] + ": " if n["who"] else "", n["text"] or "(no words)")] + ["    %s: %s" % (who or "Someone", text) for who, text in n["replies"]]
        self.words.setPlainText("\n".join(lines + [", ".join(x for x in about if x)]))
        self.done.setChecked(self.desk.done(n))
        if not self.reply.hasFocus() or not was or was["key"] != n["key"]:
            self.reply.setText(self.desk.state["answers"].get(n["key"], {}).get("text", ""))

    def _keep_fields(self):
        self.desk.state.update(title=self.title.text().strip(), question=self.question.text().strip(), round=self.round.value())
        self.desk.save()

    def add_frame(self):
        self._keep_fields()
        v = self.desk.take_picture()
        return "Added \"%s\": %s." % (v["name"], v["detail"])

    def add_range(self):
        self._keep_fields()
        v = self.desk.take_clip(self.first.value(), self.last.value())
        return "Added \"%s\": %s." % (v["name"], v["detail"])

    def make_page(self):
        self._keep_fields()
        path = self.desk.make_page()
        self.open_path(path)
        return "%s, %.1f MB. One file to send, any way you like." % (os.path.basename(path), os.path.getsize(path) / 1e6)

    def show_folder(self):
        self.open_path(self.desk._folder())

    def open_path(self, path):
        webbrowser.open(Path(path).as_uri())

    def bring_notes(self):
        paths = QtWidgets.QFileDialog.getOpenFileNames(self, "Feedback files", self.desk.folder, "Feedback (*.json)")[0]
        return self.desk.bring_notes(paths) if paths else None

    def write_replies(self):
        self._answered()
        paths = self.desk.write_replies()
        return "%d repl%s written to %s. Send each reviewer theirs: they drop it on their review page (or use its ··· menu, Open a feedback file)." % (
            len(paths), "y" if len(paths) == 1 else "ies", os.path.dirname(paths[0]))

    def _pick_kind(self):
        self.desk.state["kind"] = ("pictures", "clips")[self.kind.currentIndex()]
        self.desk.save()

    def _rename(self, item):
        self.desk.versions[self.versions.row(item)]["name"] = item.text().strip() or "Untitled"
        self.desk.save()

    def _move(self, by):
        at, items = self.versions.currentRow(), self.desk.versions
        if 0 <= at < len(items) and 0 <= at + by < len(items):
            items.insert(at + by, items.pop(at))
            self.desk.save()
            self.filling = True
            self.versions.setCurrentRow(at + by)
            self.filling = False

    def _drop(self):
        at = self.versions.currentRow()
        if 0 <= at < len(self.desk.versions):
            del self.desk.versions[at]
            self.desk.save()

    def _pick_option(self):
        self.desk.state["show"] = self.show_of.currentData()
        return self.desk.put_notes()

    def _go(self):
        n = self._note()
        if n and n["frames"]:
            self.app.go(n["frames"][0][0], n["take"])

    def _answered(self):
        n = self.on
        if not n:
            return None
        was = self.desk.done(n)
        if self.done.isChecked() == was and self.reply.text() == self.desk.state["answers"].get(n["key"], {}).get("text", ""):
            return None
        self.desk.answer(n, self.done.isChecked(), self.reply.text())
        return self.desk.put_notes() if self.done.isChecked() != was else None

    def _remove_notes(self):
        self.desk.remove_notes()


def swatch(meaning):
    dot = QtGui.QPixmap(12, 12)
    dot.fill(QtGui.QColor(*RGB[meaning]))
    return QtGui.QIcon(dot)


_open = None


def show(app, tab=0):
    """The one window, brought to the front. Returns it."""
    global _open
    if _open is None:
        _open = Window(app, QtWidgets.QApplication.activeWindow())
    _open.tabs.setCurrentIndex(tab)
    _open.show()
    _open.raise_()
    _open.activateWindow()
    _open.refresh()
    return _open
