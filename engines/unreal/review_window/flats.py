# Copyright 2026 the BetterArtifacts authors. Licensed under the Apache License, Version 2.0.
"""What the window reviews outside the level: a sound as its waveform, and textures as the pictures they are.

A sound wave and a texture are written out as they were brought in. A Sound Cue or a MetaSound has no recording of its own,
so Unreal plays it once and what comes out is recorded, again for each set of values you try. Nothing in the project changes
before Apply. Written from Epic's Python API reference and tested against a stand-in for the unreal module, not inside Unreal.
"""
import array
import math
import os
import struct
import sys
import time

import unreal

from .editor import quiet, set_quietly, settings_of, subsystem
from review_kit_core.setup import OWN, Problem
from .things import KINDS, Thing

VOLUME, PITCH = OWN["sound"] + "Volume", OWN["sound"] + "Pitch"
MOST_WAVE = 16 * 1024 * 1024   # a longer one plays in the page with fewer samples
LONGEST = 30.0                 # seconds of a sound that has no end
QUIET = 0.0004                 # under this it counts as silence: -68 dB


# ---------- .wav files ----------

def wave_info(raw):
    """(channels, samples a second, bits, format, where the samples start, how many bytes) of a .wav, or None."""
    if raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        return None
    at, form = 12, None
    while at + 8 <= len(raw):
        kind, size = raw[at:at + 4], struct.unpack("<I", raw[at + 4:at + 8])[0]
        if kind == b"fmt ":
            code, channels, rate, _, _, bits = struct.unpack("<HHIIHH", raw[at + 8:at + 24])
            if code == 0xFFFE and size >= 26:
                code = struct.unpack("<H", raw[at + 32:at + 34])[0]
            form = (channels, rate, bits, code)
        elif kind == b"data" and form:
            size = min(size, len(raw) - at - 8)
            return form + (at + 8, size)
        at += 8 + size + (size & 1)
    return None


def wave_file(samples, channels, rate):
    """16 bit samples as a .wav."""
    if sys.byteorder == "big":
        samples = array.array("h", samples)
        samples.byteswap()
    data = samples.tobytes()
    return b"RIFF" + struct.pack("<I", 36 + len(data)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, channels, rate, rate * channels * 2, channels * 2, 16) + b"data" + struct.pack("<I", len(data)) + data


def samples_of(raw):
    """(16 bit samples, channels, samples a second), or None for a form of .wav this doesn't read."""
    info = wave_info(raw)
    if not info or info[3] != 1 or info[2] != 16:
        return None
    channels, rate, _, _, at, size = info
    out = array.array("h")
    out.frombytes(raw[at:at + size - size % (2 * channels)])
    if sys.byteorder == "big":
        out.byteswap()
    return out, channels, rate


def lighter(raw):
    """The same sound in a file that a page can hold. A long one gets one channel, then half the samples until it fits."""
    got = samples_of(raw) if len(raw) > MOST_WAVE else None
    if not got:
        return raw, ""
    s, channels, rate = got
    if channels > 1:
        left, right = s[0::channels], s[1::channels]
        s = array.array("h", ((a + b) >> 1 for a, b in zip(left, right)))
    while len(s) * 2 > MOST_WAVE:
        s = array.array("h", ((a + b) >> 1 for a, b in zip(s[0::2], s[1::2])))
        rate //= 2
    return wave_file(s, 1, rate), "plays here in mono at %d kHz" % round(rate / 1000)


def trimmed(raw):
    """A recording without the silence before and after the sound. None when there is nothing else in it."""
    got = samples_of(raw)
    if not got:
        return raw
    s, channels, rate = got
    step, floor = channels * max(1, rate // 500), int(32767 * QUIET)
    loud = [i for i in range(0, len(s), step) if max(s[i:i + step]) > floor or min(s[i:i + step]) < -floor]
    if not loud:
        return None
    return wave_file(s[loud[0]:min(len(s), loud[-1] + step + channels * (rate // 20))], channels, rate)


def png_size(raw):
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", raw[16:24])
    if raw[:2] == b"\xff\xd8":
        at = 2
        while at + 9 < len(raw) and raw[at] == 0xFF:
            if 0xC0 <= raw[at + 1] <= 0xCF and raw[at + 1] not in (0xC4, 0xC8, 0xCC):
                return struct.unpack(">HH", raw[at + 5:at + 9])[::-1]
            at += 2 + struct.unpack(">H", raw[at + 2:at + 4])[0]
    return None


def written(asset, exporter, file):
    """Unreal's own export of an asset into a file, with no questions asked. The file's bytes, or None."""
    os.makedirs(os.path.dirname(file), exist_ok=True)
    if os.path.exists(file):
        os.remove(file)
    task = unreal.AssetExportTask()
    for k, v in {"object": asset, "exporter": exporter(), "filename": file, "automated": True, "prompt": False, "replace_identical": True}.items():
        task.set_editor_property(k, v)
    if not unreal.Exporter.run_asset_export_task(task) or not os.path.exists(file):
        return None
    with open(file, "rb") as f:
        return f.read() or None


# ---------- one of them ----------

class Flat(Thing):
    """It answers to the calls of a thing in the level, and there is nothing in the level."""

    turns = False

    def spawn(self):
        self.asset = unreal.EditorAssetLibrary.load_asset(self.path)
        if not self.asset:
            raise Problem(f"{self.path} is not in this project any more")
        self.size = 1.0

    def go(self, frame, fps, values, kinds, extra=None):
        pass

    def length(self):
        return 1, 60

    def cameras(self):
        return []


class Picture(Flat):
    """A texture, as the picture that was brought in."""

    ending = ".png"

    def media(self, file):
        exporter = getattr(unreal, "TextureExporterPNG", None)
        raw = quiet(written, self.asset, exporter, file) if exporter else None
        if not raw:
            raise Problem(f"Unreal can't write {self.asset.get_name()} as a picture. A texture with values brighter than white has to be reviewed on a material")
        return raw

    def about(self):
        words = []
        size = [quiet(self.asset.blueprint_get_size_x), quiet(self.asset.blueprint_get_size_y)]
        if all(size):
            words.append("%d by %d" % tuple(size))
        packed = quiet(self.asset.get_editor_property, "compression_settings")
        if packed is not None:
            words.append(str(getattr(packed, "name", packed)).replace("TC_", "").replace("_", " ").lower() + " compression")
        if quiet(self.asset.get_editor_property, "srgb") is False:
            words.append("not sRGB")
        return ", ".join(words), {}


class Sound(Flat):
    """A sound wave, a Sound Cue or a MetaSound."""

    ending = ".wav"

    @staticmethod
    def needs_playing(path):
        asset = quiet(unreal.EditorAssetLibrary.load_asset, path)
        return bool(asset) and not isinstance(asset, unreal.SoundWave) or type(asset).__name__ == "MetaSoundSource"

    def spawn(self):
        super().spawn()
        self.meta = hasattr(unreal, "MetaSoundSource") and isinstance(self.asset, unreal.MetaSoundSource)
        self.cue = isinstance(self.asset, unreal.SoundCue)
        self.played = self.meta or self.cue  # it has to be played to be heard

    def media(self, file):
        """The recording itself, or None for one that has to be played first."""
        if self.played:
            return None
        raw = quiet(written, self.asset, unreal.SoundExporterWAV, file)
        if not raw or not wave_info(raw):  # more than two channels, or a wave that was made in Unreal
            self.played = True
            return None
        return raw

    # ---------- its values ----------
    def prop(self, name):
        """The property behind Volume or Pitch."""
        return {VOLUME: "volume_multiplier" if self.cue else "volume", PITCH: "pitch_multiplier" if self.cue else "pitch"}.get(name)

    def builder(self):
        """What reads and writes the inputs of a MetaSound, or None."""
        sub = getattr(unreal, "MetaSoundEditorSubsystem", None)
        got = quiet(unreal.get_editor_subsystem(sub).find_or_begin_building, self.asset) if self.meta and sub else None
        return got[0] if isinstance(got, (tuple, list)) else got

    def names(self, folder):
        inputs = quiet(self.builder().get_graph_input_names) if self.meta and self.builder() else None
        inputs = inputs[0] if isinstance(inputs, tuple) else inputs
        own = [str(n) for n in inputs or [] if not str(n).startswith("UE.") and str(n) not in ("Volume", "Pitch")]  # those are Unreal's own, like when it starts
        return [VOLUME, PITCH] + [OWN["sound"] + n for n in own]

    def read(self, name):
        if self.prop(name):
            v = quiet(self.asset.get_editor_property, self.prop(name))
            return None if v is None else ("float", float(v))
        kind, literal = self.input(name)
        return (kind, literal) if kind else None

    def input(self, name):
        """(kind, value) of an input of a MetaSound: a number, a whole number or a switch. A trigger, a wave or a text is none of them."""
        b, access = self.builder(), getattr(unreal, "MetasoundFrontendLiteralBlueprintAccess", None)
        got = quiet(b.get_graph_input_default, name[len(OWN["sound"]):]) if b and access else None
        literal = got[0] if isinstance(got, (tuple, list)) else got
        if literal is None:
            return None, None
        what = str(getattr(quiet(access.get_type, literal), "name", "")).upper()
        if what not in ("FLOAT", "INTEGER", "BOOLEAN"):
            return None, None
        if hasattr(access, "get_meta_sound_literal_as_float"):  # since 5.8
            value = getattr(access, "get_meta_sound_literal_as_" + {"BOOLEAN": "bool"}.get(what, what.lower()))(literal)
        else:  # the number and whether it worked. A switch gives only the second, and nothing at all when it is off
            value = getattr(access, "get_%s_value_from_literal" % {"BOOLEAN": "bool", "INTEGER": "int"}.get(what, "float"))(literal)
            value = value[0] if isinstance(value, tuple) else value is not None
        return {"FLOAT": ("float", float(value)), "INTEGER": ("int", int(value)), "BOOLEAN": ("bool", bool(value))}[what]

    def can_write(self):
        return True

    def write(self, values, kinds):
        """Into the asset, and read back: what did not get in is returned."""
        left = []
        quiet(self.asset.modify, True)  # so that undo takes them back
        access = getattr(unreal, "MetasoundFrontendLiteralBlueprintAccess", None)
        for name, value in values.items():
            if self.prop(name):
                quiet(self.asset.set_editor_property, self.prop(name), float(value))
            else:
                make = {"float": "create_float_meta_sound_literal", "int": "create_int_meta_sound_literal", "bool": "create_bool_meta_sound_literal"}[kinds[name]]
                b = self.builder()
                if b and access:
                    quiet(b.set_graph_input_default, name[len(OWN["sound"]):], getattr(access, make)(value))
            now = self.read(name)
            if not now or abs(float(now[1]) - float(value)) > 1e-3 * max(1.0, abs(float(value))):
                left.append(name)
        return left

    def about(self):
        kind = "MetaSound" if self.meta else "Sound Cue" if self.cue else ""
        return kind, {}


# ---------- a sound that has to be played ----------

class Recorder:
    """Plays a Sound Cue or a MetaSound once and records what Unreal sends to the speakers. tick() until done; raw is the .wav."""

    def __init__(self, sound, values, kinds, folder, longest=LONGEST):
        self.sound, self.values, self.kinds, self.folder = sound, values, kinds, folder
        self.longest = max(0.5, min(120.0, longest or LONGEST))
        self.raw, self.done, self.state, self.put_back = None, False, "start", []
        self.name = "recording-%d" % int(time.monotonic() * 1000)
        self.since, self.size, self.part = 0.0, -1, None

    @property
    def world(self):
        return subsystem("UnrealEditorSubsystem").get_editor_world()

    def tick(self):
        try:
            getattr(self, self.state)(time.monotonic())
        except Exception:
            self.stop()
            raise

    def start(self, now):
        # The page plays it as loud and as high as the asset says, so it is recorded without either
        for name in (VOLUME, PITCH):
            src = "%s.%s" % (self.sound.path, self.sound.prop(name))
            self.put_back.append((src, set_quietly(src, 1.0, True)))
        settings = settings_of("LevelEditorMiscSettings")
        if settings:  # the editor is silent outside Play unless this is on
            was = quiet(settings.get_editor_property, "bEnableRealTimeAudio")
            if was is False:
                quiet(settings.set_editor_property, "bEnableRealTimeAudio", True)
                self.put_back.append((settings, False))
        unreal.AudioMixerLibrary.start_recording_output(self.world, self.longest + 1)
        inputs = {n[len(OWN["sound"]):]: (self.kinds.get(n), v) for n, v in self.values.items() if n.startswith(OWN["sound"]) and not self.sound.prop(n)}
        preview = quiet(unreal.get_editor_subsystem, unreal.AudioPreviewSubsystem) if hasattr(unreal, "AudioPreviewSubsystem") else None
        if preview:  # what the sound editors use
            self.playing, self.hush = preview.is_previewing, preview.stop_preview
            preview.preview_sound(self.sound.asset, 0.0)
            put = {"float": preview.set_preview_float_parameter, "int": preview.set_preview_int_parameter, "bool": preview.set_preview_bool_parameter}
        else:
            self.part = part = unreal.GameplayStatics.create_sound2d(self.world, self.sound.asset, 1.0, 1.0, 0.0, None, False, False)
            if not part:
                raise Problem("Unreal has no sound device to play %s on" % self.sound.asset.get_name())
            quiet(part.set_ui_sound, True)  # it plays while no game runs
            self.playing, self.hush = part.is_playing, part.stop
            put = {"float": part.set_float_parameter, "int": part.set_int_parameter, "bool": part.set_bool_parameter}
        for name, (kind, value) in inputs.items():
            if kind in put:
                quiet(put[kind], name, value)
        if self.part:
            self.part.play(0.0)
        self.since, self.state = now, "listen"

    def listen(self, now):
        long = now - self.since
        if long < 0.25 or (self.playing() and long < self.longest):
            return
        quiet(self.hush)
        self.since, self.state = now, "tail"

    def tail(self, now):
        if now - self.since < 0.25:  # what is still on its way to the speakers
            return
        os.makedirs(self.folder, exist_ok=True)
        unreal.AudioMixerLibrary.stop_recording_output(self.world, unreal.AudioRecordingExportType.WAV_FILE, self.name, self.folder)
        self.restore()
        self.since, self.state = now, "wait"

    def wait(self, now):
        file = os.path.join(self.folder, self.name + ".wav")
        size = os.path.getsize(file) if os.path.exists(file) else -1
        if size > 44 and size == self.size:  # written to its end
            with open(file, "rb") as f:
                raw = f.read()
            quiet(os.remove, file)
            self.raw, self.done = trimmed(raw), True
            if not self.raw:
                raise Problem("Unreal played %s but nothing was heard. Is the editor muted, or is this sound silent by itself?" % self.sound.asset.get_name())
            return
        self.size = size
        if now - self.since > 10:
            raise Problem("Unreal made no recording of %s. Is a sound device connected to this computer?" % self.sound.asset.get_name())

    def restore(self):
        back, self.put_back = self.put_back, []
        for what, was in back:
            if isinstance(what, str):
                quiet(set_quietly, what, was, True)
            else:
                quiet(what.set_editor_property, "bEnableRealTimeAudio", was)

    def stop(self):
        if self.state == "listen":
            quiet(self.hush)
        if self.state in ("listen", "tail"):
            quiet(unreal.AudioMixerLibrary.stop_recording_output, self.world, unreal.AudioRecordingExportType.WAV_FILE, self.name, self.folder)
        self.restore()


def seconds_of(raw):
    info = wave_info(raw)
    return info[5] / float(max(1, info[0] * info[1] * info[2] // 8)) if info else 0.0


def words_of(raw):
    """What a recording is: "1.24 s, stereo, 48 kHz"."""
    info = wave_info(raw)
    if not info:
        return ""
    return "%.2f s, %s, %s kHz" % (seconds_of(raw), {1: "mono", 2: "stereo"}.get(info[0], "%d channels" % info[0]), ("%.1f" % (info[1] / 1000.0)).rstrip("0").rstrip("."))


def decibels(volume):
    return 20 * math.log10(max(1e-3, volume))


KINDS.update({"sound": Sound, "picture": Picture})
