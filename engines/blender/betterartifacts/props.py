"""What the add-on keeps in the scene: the versions taken, the pages made, and the notes that came back."""
import bpy
from bpy.props import (BoolProperty, CollectionProperty, EnumProperty, FloatVectorProperty, IntProperty, PointerProperty, StringProperty)
from bpy.types import PropertyGroup

from . import notes
from .common import settings

KINDS = (
    ("PICTURES", "Pictures", "Stills: the view, a render, or picture files", "IMAGE_DATA", 0),
    ("CLIP", "Clip", "The animation, every version side by side on one play bar", "FILE_MOVIE", 1),
    ("MODEL", "Model", "The selected objects as a 3D model the reviewer can turn", "MESH_DATA", 2),
)


class BA_Version(PropertyGroup):
    """One version of the picture, clip or model. The first in the list is Today."""
    name: StringProperty(name="Name", description="What the reviewer sees above this version. Double-click to change it")
    path: StringProperty()  # a picture or .glb; for a clip, the folder of its frames
    detail: StringProperty()
    data: StringProperty()  # JSON: frames, camera or view, size


class BA_Page(PropertyGroup):
    """A page that was made, with what is needed to put its notes back where they belong."""
    review: StringProperty()
    round: IntProperty(default=1)
    data: StringProperty()


class BA_Note(PropertyGroup):
    name: StringProperty()  # the words
    who: StringProperty()
    ref: StringProperty()
    meaning: StringProperty()
    option: StringProperty()
    doc: IntProperty()
    frame: IntProperty()
    end: IntProperty()
    timed: BoolProperty()
    data: StringProperty()
    anchor: PointerProperty(type=bpy.types.Object)  # where its words are written in the view
    spot: FloatVectorProperty(size=3)
    placed: BoolProperty()
    done: BoolProperty(name="Done", description="You dealt with this note. It goes in the replies as done, and leaves the timeline and the view",
                       update=notes.on_done)
    answer: StringProperty(name="Answer", description="A line back to the reviewer. End it with a question mark to ask something, or start it with \"won't do:\"")


def show_items(self, _context):
    return notes.option_items(self)


class BA_Settings(PropertyGroup):
    kind: EnumProperty(name="What to send", items=KINDS, default="PICTURES")
    title: StringProperty(name="Title", description="The page's title. Empty uses the file's name")
    question: StringProperty(name="Question", description="What you want to hear about. Empty asks which one and why")
    round: IntProperty(name="Round", description="Goes up by one once the notes of a round came back", default=1, min=1)
    pictures: CollectionProperty(type=BA_Version)
    pictures_at: IntProperty()
    clips: CollectionProperty(type=BA_Version)
    clips_at: IntProperty()
    models: CollectionProperty(type=BA_Version)
    models_at: IntProperty()
    source: EnumProperty(name="From", items=(
        ("VIEW", "This view", "What the 3D view shows now"),
        ("CAMERA", "Camera", "Through the scene's camera, with the 3D view's shading")), default="VIEW")
    clip_source: EnumProperty(name="From", items=(
        ("CAMERA", "Camera", "Through the scene's camera, with the 3D view's shading"),
        ("VIEW", "This view", "From where the 3D view is now")), default="CAMERA")
    clip_width: IntProperty(name="Clip width", description="Width of a clip's pictures in pixels. Smaller makes a lighter page", default=960, min=160, max=3840, subtype="PIXEL")
    quality: IntProperty(name="Quality", description="Picture quality in the page", default=85, min=30, max=100, subtype="PERCENTAGE")
    overlays: BoolProperty(name="Show overlays", description="Keep the grid, bones and outlines in what you send", default=False)
    folder: StringProperty(name="Folder", description="Where pictures and pages are saved. // is the .blend file's own folder", subtype="DIR_PATH", default="//review")
    page: StringProperty()  # the last page made
    pages: CollectionProperty(type=BA_Page)

    notes: CollectionProperty(type=BA_Note)
    notes_at: IntProperty(update=notes.on_select)
    docs: StringProperty()  # JSON: whose files these are, for the replies
    options: StringProperty()  # JSON: [[id, label], ...] with notes
    show: EnumProperty(name="Version", description="Whose notes to show: each version is its own take, so their notes don't mix on the timeline",
                       items=show_items, update=notes.on_show)
    markers: StringProperty()  # JSON: the names of the timeline markers the add-on made
    hold: IntProperty(name="Show a drawing for", description="How many frames a drawing stays in the view, from the frame it was made on", default=12, min=1, soft_max=100, update=notes.on_show)
    words: BoolProperty(name="Words in the view", description="Write each note beside its drawing", default=True, update=notes.on_words)
    replies: StringProperty()


CLASSES = (BA_Version, BA_Page, BA_Note, BA_Settings)


def register():
    for c in CLASSES:
        bpy.utils.register_class(c)
    bpy.types.Scene.betterartifacts = PointerProperty(type=BA_Settings)


def unregister():
    del bpy.types.Scene.betterartifacts
    for c in reversed(CLASSES):
        bpy.utils.unregister_class(c)


def versions(scene):
    """(the list of the chosen kind, the name of its property, the name of its active index)."""
    name = {"PICTURES": "pictures", "CLIP": "clips", "MODEL": "models"}[settings(scene).kind]
    return getattr(settings(scene), name), name, name + "_at"
