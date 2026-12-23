-- BetterArtifacts review, an extension for Aseprite 1.3: File > Export > Review Page.
-- It writes one web page with the sprite's tags, or the open sprites, side by side with their own timing. Nothing is uploaded.
-- Uses only what https://github.com/aseprite/api describes. The page is template.html with the review and its sheets written in.
local M = {}

local ESC = { ['"'] = '\\"', ['\\'] = '\\\\', ['\n'] = '\\n', ['\r'] = '\\r', ['\t'] = '\\t', ['<'] = '\\u003c' } -- "<" could end the script it sits in
function M.str(s) return '"' .. tostring(s):gsub('[%c"\\<]', function(c) return ESC[c] or string.format('\\u%04x', c:byte()) end) .. '"' end

local ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function M.base64(s)
  local out = {}
  for i = 1, #s, 3 do
    local a, b, c = s:byte(i, i + 2)
    local n = a * 65536 + (b or 0) * 256 + (c or 0)
    local function at(k) local d = math.floor(n / k) % 64 + 1; return ABC:sub(d, d) end
    out[#out + 1] = at(262144) .. at(4096) .. (b and at(64) or '=') .. (c and at(1) or '=')
  end
  return table.concat(out)
end

-- The frames a tag plays over one loop, counted from 0
function M.order(from, to, way)
  local up, out = {}, {}
  for f = from, to do up[#up + 1] = f end
  local function add(first, last, step) for i = first, last, step do out[#out + 1] = up[i] end end
  if way == 'reverse' then add(#up, 1, -1)
  elseif way == 'pingpong' then add(1, #up, 1); add(#up - 1, 2, -1)
  elseif way == 'pingpong_reverse' then add(#up, 1, -1); add(2, #up - 1, 1)
  else add(1, #up, 1) end
  return out
end
-- Frame times (seconds) as a frame rate and an order with repeats, which is how the page plays a sprite
function M.timing(frames, times)
  local best
  for fps = 1, 60 do
    local n, off = {}, 0
    for i, f in ipairs(frames) do
      n[i] = math.max(1, math.floor(times[f] * fps + 0.5))
      off = math.max(off, math.abs(n[i] / fps - times[f]))
    end
    if not best or off < best.off - 0.00001 then best = { fps = fps, n = n, off = off } end
    if off <= 0.001 then break end
  end
  local out = {}
  for i, f in ipairs(frames) do for _ = 1, best.n[i] do out[#out + 1] = tostring(f) end end
  return best.fps, table.concat(out, ' ')
end

local function put(html, slot, text) -- plain replacing: the text may hold "%", which gsub reads as its own
  local a, b = html:find(slot, 1, true)
  if not a then error('template.html is not the empty review page') end
  return html:sub(1, a - 1) .. text .. html:sub(b + 1)
end
-- shots: { label, sheet, fps, order, frames, seconds }; sheets: { name = base64 of a .png }
function M.page(template, title, question, shots, sheets, w, h)
  local opts, files, ids = {}, {}, 'abcdefghijklmnopqrstuvwxyz'
  for i, s in ipairs(shots) do
    opts[i] = string.format('{"id":%s,"label":%s,"summary":%s,"tokens":{"sprite-sheet":%s,"sprite-fps":%d,"sprite-order":%s}}',
      M.str(i == 1 and 'today' or ids:sub(i - 1, i - 1)), M.str(s.label), M.str(string.format('%d frame%s, %.2f s a loop.', s.frames, s.frames == 1 and '' or 's', s.seconds)), M.str(s.sheet), s.fps, M.str(s.order))
  end
  for name, data in pairs(sheets) do files[#files + 1] = M.str(name) .. ':"data:image/png;base64,' .. data .. '"' end
  table.sort(files)
  local scale = math.max(1, math.min(12, math.floor(math.min(900 / w, 480 / h))))
  local slug = title:lower():gsub('[^%w\128-\255]+', '-') -- other scripts' letters stay, or two sprites named in Japanese would be one review
    :gsub('^%-+', ''):gsub('%-+$', '')
  local spec = string.format('{"format":"betterartifacts.review/1.3","maker":{},"review":%s,"round":1,"title":%s,"question":%s,"view":%s,"loop":"auto","columns":1,"stage":{"width":960,"height":640},'
    .. '"tokens":{"sprite":"sprite @Sprite","sprite-scale":"1..12/1 =%d @Sprite :Size"},"panels":[{"sprite":"sprite","frame":"%dx%d","part":"sprite"}],"options":[%s]}',
    M.str(slug ~= '' and slug or 'sprite'), M.str(title), M.str(question), M.str(#shots > 1 and 'grid' or 'single'), scale, w, h, table.concat(opts, ','))
  local html = put(template, 'RK-TITLE', (title:gsub('&', '&amp;'):gsub('<', '&lt;')))
  return put(put(html, '/*RK-CONFIG*/', spec), '/*RK-FILES*/', '{' .. table.concat(files, ',') .. '}')
end

local function read(path, how)
  local f, why = io.open(path, how or 'rb')
  if not f then error(why or ("can't open " .. path)) end
  local s = f:read('a')
  f:close()
  return s
end
-- Every frame of a sprite on one sheet, w by h each; a smaller sprite stands in the middle of the bottom edge
local function sheet(sprite, w, h, path)
  local n = #sprite.frames
  local cols = math.min(n, math.max(1, math.floor(4096 / w)))
  local all = Image(cols * w, math.ceil(n / cols) * h, ColorMode.RGB)
  for f = 1, n do
    local one = Image(sprite.width, sprite.height, ColorMode.RGB)
    one:drawSprite(sprite, f)
    all:drawImage(one, Point((f - 1) % cols * w + (w - sprite.width) // 2, (f - 1) // cols * h + h - sprite.height))
  end
  all:saveAs(path)
  local data = M.base64(read(path))
  os.remove(path)
  return data
end
local WAY = { [AniDir and AniDir.REVERSE or 1] = 'reverse', [AniDir and AniDir.PING_PONG or 2] = 'pingpong', [AniDir and AniDir.PING_PONG_REVERSE or 3] = 'pingpong_reverse' }
local function name_of(sprite) return app.fs.fileTitle(sprite.filename) end

function M.make(what, title, question, out, template)
  local sprite, picked = app.sprite, {}
  if what == 'tags' then for _, t in ipairs(sprite.tags) do picked[#picked + 1] = { label = t.name, sprite = sprite, from = t.fromFrame.frameNumber - 1, to = t.toFrame.frameNumber - 1, way = WAY[t.aniDir] } end
  elseif what == 'open' then picked[1] = { label = name_of(sprite), sprite = sprite }; for _, s in ipairs(app.sprites) do if s ~= sprite then picked[#picked + 1] = { label = name_of(s), sprite = s } end end
  else picked[1] = { label = name_of(sprite), sprite = sprite } end
  if #picked > 27 then error('One page compares up to 27: choose fewer.') end
  local w, h, shots, sheets, names = 1, 1, {}, {}, {}
  for _, p in ipairs(picked) do w = math.max(w, p.sprite.width); h = math.max(h, p.sprite.height) end
  for i, p in ipairs(picked) do
    if not names[p.sprite] then
      names[p.sprite] = string.format('sheet-%d.png', i)
      sheets[names[p.sprite]] = sheet(p.sprite, w, h, app.fs.joinPath(app.fs.tempPath, string.format('review-%d-%d.png', os.time(), i)))
    end
    local times, seconds = {}, 0
    for f = 1, #p.sprite.frames do times[f - 1] = p.sprite.frames[f].duration end
    local frames = M.order(p.from or 0, p.to or #p.sprite.frames - 1, p.way)
    for _, f in ipairs(frames) do seconds = seconds + times[f] end
    local fps, order = M.timing(frames, times)
    local label, n = p.label ~= '' and p.label or ('Version ' .. i), 2
    while names[label] do label = p.label .. ' (' .. n .. ')'; n = n + 1 end -- two files or tags of one name
    names[label] = true
    shots[i] = { label = label, sheet = names[p.sprite], fps = fps, order = order, frames = #frames, seconds = seconds }
  end
  local f, why = io.open(out, 'wb')
  if not f then error(why) end
  f:write(M.page(read(template), title, question, shots, sheets, w, h))
  f:close()
end

local function ask(plugin)
  local sprite = app.sprite
  if not sprite then return app.alert('Open a sprite first.') end
  local TAGS, OPEN, ONE = 'the tags of this sprite', 'the open sprites (this one is Today)', 'this sprite alone'
  local choices = {}
  if #sprite.tags > 0 then choices[#choices + 1] = TAGS end
  if #app.sprites > 1 then choices[#choices + 1] = OPEN end
  choices[#choices + 1] = ONE
  local dlg = Dialog('Review page')
  dlg:combobox { id = 'what', label = 'Compare', option = choices[1], options = choices }
  dlg:entry { id = 'title', label = 'Title', text = name_of(sprite) }
  dlg:entry { id = 'question', label = 'Question', text = 'Which one moves best, and what feels off?' }
  dlg:file { id = 'out', label = 'Save as', save = true, filename = app.fs.joinPath(app.fs.filePath(sprite.filename), name_of(sprite) .. ' review.html'), filetypes = { 'html' } }
  dlg:button { id = 'ok', text = 'Make the page', focus = true }
  dlg:button { text = 'Cancel' }
  dlg:show()
  local d = dlg.data
  if not d.ok or d.out == '' then return end
  local ok, why = pcall(M.make, d.what == TAGS and 'tags' or d.what == OPEN and 'open' or 'one', d.title ~= '' and d.title or 'Sprite', d.question, d.out, app.fs.joinPath(plugin.path, 'template.html'))
  if not ok then return app.alert { title = 'Review page', text = { 'The page was not made.', tostring(why) } } end
  app.command.Launch { type = 'url', path = d.out }
end

function init(plugin)
  plugin:newCommand { id = 'BetterArtifactsReview', title = 'Review Page...', group = 'file_export', onclick = function() ask(plugin) end, onenabled = function() return app.sprite ~= nil end }
end
function exit() end
return M
