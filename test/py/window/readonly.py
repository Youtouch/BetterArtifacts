"""RK_READONLY=1: a project that Perforce keeps, on Windows. Every file of the reviews is read-only once the engine has had a turn, as after
a submit and a sync, and a read-only file can't be replaced, written over or removed there."""
import builtins
import os
import shutil
import stat


def kept(path, dir_fd=None):
    try:
        return not os.stat(path, dir_fd=dir_fd).st_mode & stat.S_IWUSR
    except (OSError, TypeError, ValueError):
        return False


def refuse(path):
    raise PermissionError(13, "Access is denied", str(path))


def windows():
    replace, remove, unlink, open_, access = os.replace, os.remove, os.unlink, builtins.open, os.access

    def replace_(a, b, **more):
        return refuse(b) if kept(b) else replace(a, b, **more)

    def remove_(path, dir_fd=None, real=remove):
        return refuse(path) if kept(path, dir_fd) else real(path, dir_fd=dir_fd)

    def open__(file, mode="r", *a, **more):
        if isinstance(file, (str, bytes, os.PathLike)) and set(mode) & set("wa+") and kept(file):
            refuse(file)
        return open_(file, mode, *a, **more)
    os.replace, os.remove, os.unlink, builtins.open = replace_, remove_, lambda path, dir_fd=None: remove_(path, dir_fd, unlink), open__
    os.access = lambda path, mode, **more: access(path, mode, **more) and not (mode & os.W_OK and os.path.isfile(path) and kept(path))
    shutil._use_fd_functions = False  # as on Windows


def lock(*folders):
    for folder in folders:
        for d, _, files in os.walk(folder):
            for f in files:
                if not f.endswith((".part", ".half", ".in-review-window.html")):  # those are never submitted
                    os.chmod(os.path.join(d, f), 0o444)
