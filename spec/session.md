# Session document (Review Format 1.3)

`format`: `betterartifacts.session/1.3` · Schema: [session.schema.json](../schemas/session.schema.json)

A session document is what a review session sends back: one person's feedback on several review pages they went
through in one sitting (a lead's pages of the day), in one file. `tools/session.mjs` makes the session page;
`node tools/review.mjs split <file>` writes each page's feedback document back out.

| Field | Type | | Meaning |
|---|---|---|---|
| `format` | string | **MUST** (writers) | `betterartifacts.session/1.3` |
| `pages` | array, at least one | **MUST** | One [feedback document](feedback.md) per page the person opened, in the session's order. Each **MUST** be a valid feedback document on its own. Pages they never opened are left out. |
| `title` | string | | The session's name. |
| `status`, `sentAt`, `reviewer` | | | As in the feedback document. |
| `digest` | string | | A `SESSION "<title>": <n> pages, <k> reviewed` line, then each page's digest under `=== <i> of <n>:`, and a line for each page not reviewed. |

Readers **SHOULD** treat each page as a feedback document of its own: replies, `lastRound` and the next round
are per page, as if the person had sent each page alone.
