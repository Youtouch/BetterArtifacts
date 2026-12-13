# Pipelines: where a review page lives

Every pipeline builds the same folder (`index.html` plus its media). What differs is how the developer opens it
and how the feedback comes back.

| Pipeline | The page lives | Feedback comes back | Agent's replies |
|---|---|---|---|
| **local** (default) | in a folder on the developer's computer | Send copies it; the developer pastes it to the agent | in chat |
| **claude** | a claude.ai artifact | saved in the artifact's database | on the page |
| **host** | any static web host | Send copies it; the developer pastes it to the agent | in chat |

**Which one:** the one the developer or the project's instructions name. If none is named, use **local**.
Never publish or upload a page under **local**, and ask before the first upload to a host: the page can contain
game captures and values.

## local

1. Build into a folder that will still be there when the developer looks:
   ```bash
   node <kit>/tools/review.mjs review.json <out>      # or: node <kit>/tools/build.mjs page.html <out>
   ```
2. Give the developer the full path to `<out>/index.html`. They open it in a browser; nothing has to run.
3. They press **Send**, which copies the feedback, and paste it to you. It starts `REVIEW <id> r<n>:`.

The page keeps their draft in the browser, so closing the tab loses nothing.

Optional, only if the developer asks to skip the pasting: `node <kit>/tools/serve.mjs <pages dir>` serves the
folder on this computer only (http://localhost:4417), saves Send as
`ReviewKit/db/feedback/<review>-r<round>-local.json` and shows the replies you write to
`ReviewKit/db/agent/<review>.json`. Opened at its top, it lists every page with where it stands: the newest round,
what was picked in each earlier round, and the page's capture of Today (`captures/today.*`) as a picture when it has one.

## claude

1. `publish_files` (claude-artifacts) with every file in `<out>`, `index.html` as `index.html`.
2. `declare_capabilities`: `{"db":{},"user":{},"dictation":{},"sample":{},"ui":{"claims":"all"}}`.
3. Send the link. Read feedback with `db_list` collection `feedback`; reply with `db_write` to `agent/<review>`.
4. Next round: publish again to the same artifact.

An artifact is private to the account that published it until that account shares it.

## host

Upload the contents of `<out>` to any static host (GitHub Pages, Netlify, itch.io, a team web server) with the
host's own tool, keeping the relative paths, and send the link. No database, so feedback works as in **local**.
Dictation and "Ask Claude" need claude.ai and are not shown.

Feedback format, for all three: [FEEDBACK.md](FEEDBACK.md).
