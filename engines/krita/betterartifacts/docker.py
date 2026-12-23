"""The Review docker: versions of the picture in, a review page out, and the notes back as layers."""
import os
import tempfile

from krita import DockWidget

from . import notes
from .qt import Krita, QtCore, QtGui, QtWidgets
from .review_notes import read_files
from .review_page import image_review, write_page

HERE = os.path.dirname(os.path.abspath(__file__))
LONGEST = 3000  # a page carries its pictures inside, so a very big one is made smaller
SRGB = "sRGB-elle-V2-srgbtrc.icc"
GROUP = "Notes from "
LABEL = {"dislike": 6, "change": 4, "like": 2, "idea": 1}  # Krita's color labels: red, orange, green, blue


def _small(image):
    if max(image.width(), image.height()) > LONGEST:
        image = image.scaled(LONGEST, LONGEST, QtCore.Qt.AspectRatioMode.KeepAspectRatio, QtCore.Qt.TransformationMode.SmoothTransformation)
    return image


def picture_of(doc, node=None):
    """The document as it looks now, or one layer or group of it, as a QImage."""
    if node is None:
        # notes brought in earlier are for the artist, not for the next round's page
        shown = [n for n in doc.topLevelNodes() if n.type() == "grouplayer" and n.name().startswith(GROUP) and n.visible()]
        try:
            for n in shown:
                n.setVisible(False)
            if shown:
                doc.refreshProjection()
            doc.waitForDone()
            return doc.projection(0, 0, doc.width(), doc.height())
        finally:
            for n in shown:
                n.setVisible(True)
            if shown:
                doc.refreshProjection()
    alone = Krita.instance().createDocument(doc.width(), doc.height(), "version", "RGBA", "U8", SRGB, doc.resolution())
    try:
        for old in alone.topLevelNodes():
            old.remove()
        copy = node.duplicate()
        copy.setVisible(True)
        alone.rootNode().addChildNode(copy, None)
        alone.refreshProjection()
        alone.waitForDone()
        return alone.projection(0, 0, doc.width(), doc.height())
    finally:
        alone.close()


def save_picture(image, folder, name):
    """A .png, or a .jpg when that is much smaller and nothing is see-through."""
    image = _small(image)
    path = os.path.join(folder, name + ".png")
    if not image.save(path):
        raise OSError("can't write %s" % path)
    if os.path.getsize(path) > 6_000_000 and _solid(image):
        jpg = os.path.join(folder, name + ".jpg")
        if image.convertToFormat(QtGui.QImage.Format.Format_RGB32).save(jpg, "JPG", 93):
            os.remove(path)
            path = jpg
    return path, image.width(), image.height()


def _solid(image):
    if not image.hasAlphaChannel():
        return True
    tiny = image.scaled(256, 256, QtCore.Qt.AspectRatioMode.IgnoreAspectRatio, QtCore.Qt.TransformationMode.SmoothTransformation)
    return all(QtGui.qAlpha(tiny.pixel(x, y)) > 253 for x in range(256) for y in range(256))


def add_notes(doc, docs, option):
    """Everyone's notes on one option as groups of layers on top of the document. Returns how many notes."""
    stage = notes.stage_of(docs, option)
    groups, count = notes.draw(notes.people(docs, option), doc.width(), doc.height(), stage), 0
    for name, layers in reversed(groups):
        group = doc.createGroupLayer(GROUP + (name if name != "Notes" else "a reviewer"))
        doc.rootNode().addChildNode(group, None)
        for title, meaning, hide, x, y, image in reversed(layers):  # the first note on top
            node = doc.createNode(title[:250], "paintlayer")
            if (doc.colorModel(), doc.colorDepth(), doc.colorProfile()) != ("RGBA", "U8", SRGB):
                node.setColorSpace("RGBA", "U8", SRGB)
            group.addChildNode(node, None)
            if image is not None:
                bits = image.constBits()
                bits.setsize(image.width() * image.height() * 4)
                node.setPixelData(QtCore.QByteArray(bytes(bits)), x, y, image.width(), image.height())
            node.setColorLabel(LABEL.get(meaning, 8))
            node.setVisible(not hide)
            count += 1
    doc.refreshProjection()
    return count


class ReviewDocker(DockWidget):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Review")
        self.folder, self.made, self.page = tempfile.mkdtemp(prefix="review-"), 0, ""
        box = QtWidgets.QWidget(self)
        lay = QtWidgets.QVBoxLayout(box)
        self.setWidget(box)

        self.list = QtWidgets.QListWidget()
        self.list.setIconSize(QtCore.QSize(72, 72))
        self.list.setDragDropMode(QtWidgets.QAbstractItemView.DragDropMode.InternalMove)
        self.list.setToolTip("The first one is Today, what you have now. Drag to change the order, double-click to change a name.")
        self.list.model().rowsMoved.connect(self.refresh)
        self.list.itemSelectionChanged.connect(self.refresh)
        self.hint = QtWidgets.QLabel()
        self.hint.setWordWrap(True)

        self.add = QtWidgets.QPushButton("Add this picture as a version")
        self.add.setToolTip("The picture as it looks now. Change it, or show other layers, and add it again.")
        self.add.clicked.connect(lambda: self.add_version(False))
        self.layer = QtWidgets.QPushButton("Add only this layer")
        self.layer.setToolTip("The current layer or group by itself.")
        self.layer.clicked.connect(lambda: self.add_version(True))
        self.drop = QtWidgets.QPushButton("Remove")
        self.drop.clicked.connect(self.remove)
        row = QtWidgets.QHBoxLayout()
        row.addWidget(self.layer)
        row.addWidget(self.drop)

        self.title = QtWidgets.QLineEdit()
        self.title.setPlaceholderText("Title")
        self.question = QtWidgets.QLineEdit()
        self.question.setPlaceholderText("Which one, and why?")
        self.question.setToolTip("What you want to know from the people who review it.")
        self.round = QtWidgets.QSpinBox()
        self.round.setRange(1, 99)
        self.round.setPrefix("Round ")
        top = QtWidgets.QHBoxLayout()
        top.addWidget(self.title, 1)
        top.addWidget(self.round)

        self.make = QtWidgets.QPushButton("Make the review page…")
        self.make.clicked.connect(self.make_page)
        self.notes = QtWidgets.QPushButton("Bring notes in…")
        self.notes.setToolTip("Open the feedback file a reviewer sent back. The notes become layers on this picture.")
        self.notes.clicked.connect(self.bring_notes)
        self.said = QtWidgets.QLabel()
        self.said.setWordWrap(True)
        for w in (self.add, row, self.list, self.hint, top, self.question, self.make, self.notes, self.said):
            lay.addLayout(w) if isinstance(w, QtWidgets.QLayout) else lay.addWidget(w)
        self.refresh()

    def canvasChanged(self, canvas):
        self.refresh()

    # what the buttons do
    def refresh(self, *_):
        doc, n = Krita.instance().activeDocument(), self.list.count()
        for i in range(n):
            self.list.item(i).setToolTip("Today: what you have now" if i == 0 else "A proposal")
        self.hint.setText("Add the picture you have now, then the ones to compare it with." if n == 0 else "This one is Today. Add another to compare, or ask for notes on it alone." if n == 1 else "The first is Today. Drag to change the order.")
        self.add.setEnabled(bool(doc))
        self.layer.setEnabled(bool(doc))
        self.notes.setEnabled(bool(doc))
        self.make.setEnabled(n > 0)
        self.drop.setEnabled(bool(self.list.selectedItems()))
        if doc and not self.title.text():
            self.title.setPlaceholderText(self.doc_name(doc))

    @staticmethod
    def doc_name(doc):
        return os.path.splitext(os.path.basename(doc.fileName() or ""))[0] or doc.name() or "Picture"

    def add_version(self, only_layer):
        doc = Krita.instance().activeDocument()
        if not doc:
            return
        node = doc.activeNode() if only_layer else None
        if only_layer and not node:
            return self.tell("Choose a layer or a group first.")
        if self.list.count() >= 27:
            return self.tell("That is as many as one page holds.")
        try:
            image = picture_of(doc, node)
            if image.isNull():
                return self.tell("Krita gave no picture. Try again when it has finished drawing.")
            self.made += 1
            path, w, h = save_picture(image, self.folder, "v%d" % self.made)
        except OSError as e:
            return self.tell(str(e))
        item = QtWidgets.QListWidgetItem(QtGui.QIcon(QtGui.QPixmap.fromImage(image).scaled(144, 144, QtCore.Qt.AspectRatioMode.KeepAspectRatio, QtCore.Qt.TransformationMode.SmoothTransformation)),
                                         node.name() if node else "Today" if self.list.count() == 0 else "Version %d" % (self.list.count() + 1))
        item.setFlags(item.flags() | QtCore.Qt.ItemFlag.ItemIsEditable)
        item.setData(QtCore.Qt.ItemDataRole.UserRole, [path, w, h])
        self.list.addItem(item)
        self.tell("")
        self.refresh()

    def remove(self):
        for item in self.list.selectedItems():
            self.list.takeItem(self.list.row(item))
        self.refresh()

    def versions(self):
        """[(name, path, width, height), ...] in the list's order, each name once."""
        out, seen = [], set()
        for i in range(self.list.count()):
            item = self.list.item(i)
            name, n = item.text().strip() or "Version %d" % (i + 1), 2
            base = name
            while name in seen:
                name, n = "%s (%d)" % (base, n), n + 1
            seen.add(name)
            out.append((name, *item.data(QtCore.Qt.ItemDataRole.UserRole)))
        return out

    def write(self, out):
        v = self.versions()
        title = self.title.text().strip() or self.title.placeholderText() or "Picture"
        spec, files = image_review(title, title, [(name, path) for name, path, _, _ in v], question=self.question.text().strip(), size=v[0][2:4], round=self.round.value())
        return write_page(os.path.join(HERE, "template.html"), out, spec, files)

    def make_page(self):
        doc = Krita.instance().activeDocument()
        folder = os.path.dirname(doc.fileName()) if doc and doc.fileName() else os.path.expanduser("~")
        name = "%s review r%d.html" % (self.title.text().strip() or self.title.placeholderText() or "Picture", self.round.value())
        for c in '/\\:*?"<>|':
            name = name.replace(c, "-")
        out, _ = QtWidgets.QFileDialog.getSaveFileName(self, "Save the review page", os.path.join(folder, name), "Web page (*.html)")
        if not out:
            return
        try:
            self.write(out if out.lower().endswith((".html", ".htm")) else out + ".html")
        except (OSError, ValueError) as e:
            return self.tell("Not saved: %s" % e)
        self.tell("Saved. Send the file to anyone: it opens in a browser, and Send there gives a feedback file to bring in here.")
        QtGui.QDesktopServices.openUrl(QtCore.QUrl.fromLocalFile(out if out.lower().endswith((".html", ".htm")) else out + ".html"))

    def bring_notes(self):
        doc = Krita.instance().activeDocument()
        paths, _ = QtWidgets.QFileDialog.getOpenFileNames(self, "Choose the feedback files", os.path.expanduser("~"), "Feedback (*.json);;All files (*)")
        if not paths or not doc:
            return
        try:
            docs = read_files(paths)
        except ValueError as e:
            return self.tell(str(e))
        ids, label = notes.options_with_notes(docs)
        if not ids:
            return self.tell("No notes in there.")
        here = self.doc_name(doc).lower()  # of a set, the picture with this file's name first
        ids.sort(key=lambda i: os.path.splitext(os.path.basename(next((d["options"][i].get("file") for d in docs if i in d["options"]), None) or ""))[0].lower() != here)
        option = ids[0]
        if len(ids) > 1:
            name, ok = QtWidgets.QInputDialog.getItem(self, "Bring notes in", "Which version is this picture?", [label[i] for i in ids], 0, False)
            if not ok:
                return
            option = next(i for i in ids if label[i] == name)
        was = doc.activeNode()
        n = add_notes(doc, docs, option)
        if was:
            doc.setActiveNode(was)  # so the next stroke goes where they were painting, not on a note
        stage = notes.stage_of(docs, option)
        off = abs(doc.width() / doc.height() - stage[0] / stage[1]) > 0.02 * doc.width() / doc.height()
        self.tell("%d note%s on %s added as layers." % (n, "" if n == 1 else "s", label[option]) + (" This picture has another shape than the one they reviewed, so the spots are only close." if off else ""))

    def tell(self, text):
        self.said.setText(text)
