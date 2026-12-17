# Security

Review pages run code in the reviewer's browser, and the tools in `tools/` run on the developer's machine, so
security problems matter here. What each part can reach, and a Content Security Policy for hosting pages yourself,
is in [docs/TRUST.md](docs/TRUST.md).

## Reporting a vulnerability

Please don't open a public issue. Report it privately through GitHub:
[Report a vulnerability](https://github.com/Youtouch/BetterArtifacts/security/advisories/new) (the **Security** tab,
then **Report a vulnerability**). Include what is affected, how to reproduce it, and what an attacker could do.

You'll get a reply as soon as the maintainer can look at it. Please give a reasonable time for a fix before telling
anyone else.

## Supported versions

Only the latest version on `main` gets fixes.
