# A review page in another language

The buttons, hints and questions of a review page can be in the language of the people who answer: Français, Español, Deutsch,
Português, 日本語 or 简体中文. What you write yourself (your question, the names of the options) stays as you wrote it.

- **In the [page maker](https://youtouch.github.io/BetterArtifacts/make/):** choose it under *Language of the buttons and hints*. The
  message to send with the file comes in that language too.
- **In a review.json, or the `rk-config` of a page by hand:** `"lang": "fr"`. Codes: `fr` `es` `de` `pt` `ja` `zh`.
- **People with different languages:** `"lang": ["fr", "ja"]` or `"lang": "all"`. The page then speaks the one each reader's browser
  prefers, and English to everyone else. Each language adds about 30 KB.

What comes back stays in English around their words: the text and the `.feedback.json` are the same in every language, so the page
maker, coding agents and other tools read them as before.

## Making it better

The translations were made by a machine and nobody who speaks the languages has checked them yet. They cover what most people see; a
line that is missing shows in English. To fix or add one, edit [`kit/words.txt`](../kit/words.txt): the English line as the page
shows it, then one line for each language. For a new language, add a line such as `@ it Italiano` at the top and `it …` under each line.

## The review window inside an editor

The window in Unreal takes the language that the editor is in, where it is one of these, and English for all others. Its first page says that a machine translated it, and has a button for English
that each person sets for themselves. The rarer messages, like the ones about something that went wrong, are in English still.

What leaves the window stays English, so that everybody in the studio reads the same: the line for the changelist, the overview, saved web pages and what goes to the studio's chat.

Its lines are in [`engines/window/words.txt`](../engines/window/words.txt), in the same form. The words of the review itself come from `kit/words.txt`.
