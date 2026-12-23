# Figma

Three things, all with your own Figma account and nothing of ours in between:

- **Comments out:** a file's open comments as plain text an agent can work from, and as a file every other connection takes.
- **Frames in:** a review page made from frames you choose, with their open comments on them.
- **Notes back:** what was said on that page, as comments on the frames, at the spots that were marked.

## Your token

1. In Figma, open **Settings > Security**, and under **Personal access tokens** choose **Generate new token**.
2. Tick `file_content:read`, `file_comments:read`, and `file_comments:write` if you want to send notes back. Copy the token: Figma shows it once.
3. In the terminal you work in: `export FIGMA_TOKEN=…` (in PowerShell: `$env:FIGMA_TOKEN="…"`).

The token is only sent to `api.figma.com`. It is never written to a file, printed, or put in a link.

## Read the comments

```
npx github:Youtouch/BetterArtifacts figma comments https://www.figma.com/design/…
```

```
[checkout] "Checkout" 800×600 https://www.figma.com/design/…?node-id=1-1
  12. pin [Pay now] at 190,495px "Too small on a phone, make it 56 px high" (Ana, 2026-12-20)
     ↳ Lee, 2026-12-21: "Agree, and "Pay" is enough"
```

The number is Figma's own. In brackets is the layer under the pin. The same goes into `figma-<file>.feedback.json`, which
`betterartifacts export` turns into tickets and the rest. Resolved comments are left out; `--resolved` puts them in.

## Review frames

```
npx github:Youtouch/BetterArtifacts figma review <link to today's frame> <link to another> --title "Which checkout"
npx github:Youtouch/BetterArtifacts build which-checkout/review.json which-checkout/out
```

In Figma, right-click a frame and choose **Copy/Paste as > Copy link to selection**. The first frame is Today. A link to a section takes the
frames in it (six at most). A frame on a branch can stand beside the one in the main file.

## Send the notes back

```
npx github:Youtouch/BetterArtifacts figma send which-checkout-r1-sam.feedback.json
```

It lists the comments first and asks before it posts them (`--dry` only lists, `--yes` doesn't ask). They are posted in your name, with the
reviewer's name in the text. Each ends with a reference like `(which-checkout r1 Sam:a#1)`: run it again and only what is new is
posted. A reply written on the page under a comment from Figma goes under that comment.

## Without a token

Save what `GET /v1/files/<key>/comments` returns as a .json file, and if you can what `GET /v1/files/<key>/nodes?ids=…` returns. Then
`npx github:Youtouch/BetterArtifacts import figma comments.json nodes.json`, or [the connections page](https://youtouch.github.io/BetterArtifacts/connect/) under **Into a review**.

## Limits

- Figma lets a **View or Collab seat** read files or export frames only 20 times a month; a Dev or Full seat 10 times a minute or more.
  Reading comments costs one of those, making a review two. Short waits are waited out; long ones are said.
- A comment on the bare canvas has no frame, so it is listed at the end and is not on the review page.
- A note on a whole option is one comment, in the frame's top left corner.
- A note drawn as a circle or an arrow is posted as a pin at its middle or its start. Positions are right to about 1% of the frame.
- A note changed after it was posted is not changed in Figma. Send each person's own file, or the merged one, not both.
- Colors and spacing are changed in Figma by you: nothing here edits a design.

**Checked:** the answers we read and the comments we post against Figma's published API description (`@figma/rest-api-spec` 0.47.0), with stand-ins for the API on
our side, one of which checked every request and answer against that description (40 comments, sent, sent again); the review page in a real browser. **Not checked:** against Figma itself, since we have no account to test with.
