# Changing the Review Format

Other tools read and write these files, so the format changes more slowly than the kit. Every change follows this
process, including changes from the maintainer.

## 1. Open a proposal

Open an issue titled `Format proposal: <short name>`. Say:

- what a reviewer or an agent can do afterwards that they couldn't do before;
- the exact fields, with an example document;
- whether a reader of the current version can safely ignore it.

## 2. Decide the version

- **Minor (1.x).** The change only adds optional fields or new values that a reader of an older 1.x can ignore
  without misreading the document. A minor version needs at least 7 days of comments on the issue.
- **Major (2.0).** Anything else: removing or renaming a field, changing a field's meaning, or making something
  required. A major version needs at least 30 days of comments, a `migrate` path in `tools/format.mjs` and a note to
  every implementer listed in the README.

## 3. Land it

A format change is one pull request that updates all of these:

- the spec page in `spec/` and the entry in [spec/CHANGELOG.md](CHANGELOG.md);
- the JSON Schema in `schemas/`;
- new cases in `conformance/`, covering at least one valid and one invalid document;
- both readers in this repository, `tools/format.mjs` and `readers/python/`, which must still pass the suite;
- the kit and `tools/review.mjs`, if they write the new field.

The maintainer merges it once the comment period is over and the tests pass. The new version ships in the next
release.
