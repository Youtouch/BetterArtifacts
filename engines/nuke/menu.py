# Nuke runs this when it starts with its window, for every folder on its plug-in path:
# https://learn.foundry.com/nuke/developers/140/pythonreference/installing_plugins.html
import nuke

import betterartifacts_nuke

_menu = nuke.menu("Nuke").addMenu("Review")
_menu.addCommand("Add this frame as a version", betterartifacts_nuke.add_frame)
_menu.addCommand("Add a range as a version…", betterartifacts_nuke.add_range)
_menu.addCommand("Make the review page", betterartifacts_nuke.make_page)
_menu.addCommand("Bring notes in…", betterartifacts_nuke.bring_notes)
_menu.addCommand("Write replies", betterartifacts_nuke.write_replies)
_menu.addCommand("Review window", betterartifacts_nuke.show)
