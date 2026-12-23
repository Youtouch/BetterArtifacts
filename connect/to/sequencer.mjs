import { cut, markerLine, markerNote } from '../timeline.mjs';

// A Python script for the editor: Sequencer's marks, from its own API, at the sequence's own frame rate.
// https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/MovieSceneSequence (add_marked_frame_to_sequence, since 5.4)
const RGB = { dislike: '0.78, 0.07, 0.07', change: '0.91, 0.38, 0.02', like: '0.03, 0.37, 0.15', idea: '0.05, 0.13, 0.72' }; // linear
const py = (s) => JSON.stringify(s).replace(/[\ud800-\udbff][\udc00-\udfff]/g, (c) => `\\U${c.codePointAt(0).toString(16).padStart(8, '0')}`)
  .replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export default {
  id: 'sequencer', name: 'Unreal Sequencer', group: 'Video', ext: 'py', takes: 'timed',
  what: 'A script that adds the notes to the open Level Sequence as marked frames.',
  how: [
    'Once per project: Edit > Plugins, turn on Python Editor Script Plugin, and restart the editor.',
    'Open the Level Sequence the review was made from.',
    'File > Execute Python Script, and pick the file. Edit > Undo takes the marks out again.',
  ],
  write({ notes }) {
    const list = notes.map((x) => `    (${+x.t.toFixed(4)}, ${x.end > x.t ? +x.end.toFixed(4) : 'None'}, (${RGB[x.meaning] || RGB.idea}), ${py(markerLine(x, 80))}, ${py(cut(markerNote(x), 2000))}),`);
    // 'import' apart from its line: the page's bundler takes a line that starts with it for one of ours
    return { text: `# Review notes as marked frames in Sequencer: File > Execute Python Script (Unreal 5.4 or later)
${'import'} unreal

# seconds from the start of playback, end of the stretch, color, name, words
NOTES = [
${list.join('\n')}
]


def comment_of(mark):
    try:
        return str(mark.get_editor_property("comment"))
    except Exception:  # an Unreal whose marks have no comment yet
        return ""


def add_notes():
    editor = unreal.LevelSequenceEditorBlueprintLibrary
    sequence = editor.get_focused_level_sequence() or editor.get_current_level_sequence()
    if not sequence:
        return "Open the Level Sequence these notes are about, and run this script again."
    if not hasattr(sequence, "add_marked_frame_to_sequence"):
        return "This script needs Unreal 5.4 or later."
    rate = sequence.get_display_rate()
    first = sequence.get_playback_start()
    frame_of = lambda seconds: first + int(seconds * rate.numerator / rate.denominator + 0.5)
    marks = sequence.get_marked_frames_from_sequence()
    used = {m.get_editor_property("frame_number").value for m in marks}
    there = {comment_of(m) for m in marks}
    added = 0
    with unreal.ScopedEditorTransaction("Add review notes"):
        sequence.modify()
        for start, end, color, name, words in NOTES:
            if end is not None:  # a mark is one frame, so a stretch says where it ends
                words += "\\nuntil frame %d (%.2f s)" % (frame_of(end), end)
            if words in there:
                continue
            frame = frame_of(start)
            while frame in used:
                frame += 1
            used.add(frame)
            mark = unreal.MovieSceneMarkedFrame()
            mark.set_editor_property("frame_number", unreal.FrameNumber(frame))
            mark.set_editor_property("label", name)
            for key, value in (("comment", words), ("use_custom_color", True), ("custom_color", unreal.LinearColor(color[0], color[1], color[2], 1.0))):
                try:
                    mark.set_editor_property(key, value)
                except Exception:  # an Unreal whose marks have no comment or color yet
                    pass
            sequence.add_marked_frame_to_sequence(mark)
            added += 1
        sequence.sort_marked_frames()
    editor.refresh_current_level_sequence()
    return "%d of %d review notes added as marked frames to %s." % (added, len(NOTES), sequence.get_name())


message = add_notes()
unreal.log(message)
unreal.EditorDialog.show_message("Review notes", message, unreal.AppMsgType.OK)
` };
  },
};
