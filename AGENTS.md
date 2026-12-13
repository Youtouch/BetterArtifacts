# Working on BetterArtifacts

- Zero runtime dependencies: Node 20+ standard library on the server, plain browser JS in `src/runtime` and `src/studio`.
  Keep it that way unless a dependency removes a lot of code.
- `src/runtime/runtime.js` is a classic script (no modules) so it can be injected into any page before game code.
- CLI output and validation messages are read by agents: keep them one line each, specific, and actionable.
- The file format in `docs/FORMAT.md` is the contract between humans, agents and tools. Change it deliberately and
  update `skills/ba-propose/references/FORMAT.md` (a copy, so skills stay self-contained).
- Run `npm test` before pushing. For Studio changes also run `scripts/studio-smoke.cjs` (see its header).
