-- A small stand-in for Aseprite's app, Image and Dialog, just enough to run engines/aseprite/review.lua under plain Lua.
-- lua fake-aseprite.lua <review.lua> <plugin folder> <out.html> <what>
local script, folder, out, what = arg[1], arg[2], arg[3], arg[4]
AniDir = { FORWARD = 0, REVERSE = 1, PING_PONG = 2, PING_PONG_REVERSE = 3 }
ColorMode = { RGB = 0 }
function Point(x, y) return { x = x, y = y } end
LOG = {}
function Image(w, h) return { width = w, height = h, log = {},
  drawSprite = function(self, s, f) self.of = s.filename .. '@' .. f end,
  drawImage = function(self, one, p) self.log[#self.log + 1] = one.of .. ' ' .. p.x .. ',' .. p.y end,
  saveAs = function(self, path) local f = io.open(path, 'wb'); f:write('\137PNG', w, 'x', h, ' ', table.concat(self.log, ';')); f:close() end } end
local function sprite(name, w, h, times, tags)
  local s = { filename = name, width = w, height = h, frames = {}, tags = {} }
  for i, t in ipairs(times) do s.frames[i] = { frameNumber = i, duration = t } end
  for i, t in ipairs(tags or {}) do s.tags[i] = { name = t[1], fromFrame = s.frames[t[2]], toFrame = s.frames[t[3]], aniDir = t[4] } end
  return s
end
local a = sprite('/art/slime.aseprite', 48, 32, { 0.1, 0.1, 0.2, 0.05 }, { { 'Hop "up" </script>', 1, 4, 0 }, { '戻る', 1, 3, 2 }, { 'back', 2, 4, 1 } })
local b = sprite('', 16, 16, { 0.083, 0.083 })
app = { sprite = a, sprites = { b, a }, alerts = {}, fs = { tempPath = folder, joinPath = function(x, y) return x .. '/' .. y end, fileTitle = function(p) return p:match('([^/]*)%.%w+$') or p end, filePath = function(p) return p:match('^(.*)/') or '' end },
  alert = function(t) error(type(t) == 'table' and table.concat(t.text, ' ') or t) end, command = { Launch = function(t) print('launch ' .. t.type .. ' ' .. t.path) end } }
function Dialog() local d = { data = { ok = true } }
  function d:combobox(o) for _, x in ipairs(o.options) do if x:find(what, 1, true) then self.data[o.id] = x end end; print('choices ' .. table.concat(o.options, '|')) end
  function d:entry(o) self.data[o.id] = o.text end
  function d:file(o) print('file ' .. o.filename); self.data[o.id] = out end
  function d:button() end
  function d:show() end
  return d
end
local M = dofile(script)
local command
init({ path = folder, newCommand = function(_, c) command = c end })
assert(command.onenabled())
command.onclick()
print('group ' .. command.group)
