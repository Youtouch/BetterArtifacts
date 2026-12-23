# How to send a review page

A review page is one HTML file. There are two ways to get it to people, and it depends on what they will open it with.

## They are on a computer: send the file

Email, chat, a shared drive, a USB stick. They save it and open it, and it runs in their browser. Two things to know:

- **Opened inside a mail app or a cloud drive, it may look empty or show code.** Those only preview the file. Download it
  first, then open it. The page says so itself when a preview can't run it.
- **Some mail systems block HTML files.** Put it in a zip, or share it from a drive.
- **Too big to send?** Clips are what makes a page heavy. In the page maker, *Shorten or shrink the clip* keeps the part that
  matters at a size that is enough, and *Make the clips smaller* does all of them in one press.

## They are on a phone or a tablet: send a link

iPhones and iPads open a saved HTML file as a preview that can't run it. A page from the page maker still shows its question
and a plain picture of each option there, so people can answer "2, because…", but not draw or press anything. Android phones
differ. A link works everywhere.

A link means the page is on the internet or on your own network, so ask first whether it may be. Any place that serves
plain web pages will do:

| Where | Account | Good for | Who can see it |
|---|---|---|---|
| Your company's or studio's web server | Yours | Work that isn't public | Whoever can reach it |
| [Netlify Drop](https://app.netlify.com/drop) | Only to keep it | A quick link | Protected by a temporary password until you claim it |
| [Cloudflare Drop](https://www.cloudflare.com/drop/) | Only to keep it | A link for the next hour | Anyone with the link |
| [itch.io](https://itch.io/docs/creators/html5) | Yes | Game makers who already have a page there. A single HTML file can be uploaded as it is | You choose in the page's settings |
| GitHub Pages | Yes | Open projects | Everyone |

*Checked in December 2026. These services change their rules, so look before you rely on one.*

Most of them take a folder: put the page in a new folder, name it `index.html`, and drop the folder.

**Google Drive, Dropbox and OneDrive don't show web pages.** People have to download the file, so they count as sending the
file, not as a link.

**For work that isn't announced:** lock the page. In the page maker it is under *More choices > Lock it with a passphrase*; for any
other page, `betterartifacts lock page.html`. Only people with the passphrase can open it. Send the passphrase another way than
the page. [What that protects, and what it doesn't](TRUST.md).

## What comes back

They press **Send feedback**. That saves a small file whose name ends in `.feedback.json`, and copies the same as text. They send you
the file. Drop it on the [page maker](https://youtouch.github.io/BetterArtifacts/make/), and you see their pick and their notes, and can make the
next round. A page you made in the same browser is found by itself; on another computer, or for a page an agent made, drop the
page's `.html` file with it.

Someone answered in a message instead, or on the phone? Press **Type in an answer** and it counts with the others.

The page itself never sends anything, wherever it is. That is also why nobody's answers appear on the link: they are
in the files.
