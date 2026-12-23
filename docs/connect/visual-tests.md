# Visual tests: Storybook, Cypress, BackstopJS, Unity, Unreal and others

Run your tests, then:

```
npx github:Youtouch/BetterArtifacts shots
```

It looks for what your test runner left behind, says which one it found, and makes one page with every picture that changed,
before beside after. Accept or reject each one, press **Send feedback**, and:

```
npx github:Youtouch/BetterArtifacts shots apply <the file it saved>
```

puts the accepted ones where that runner keeps its reference pictures. A picture somebody changed after the page was made is left alone, and it says so.
The page and copies of the pictures are in `review/shots`: put `review/` in your `.gitignore`. Playwright has [its own guide](playwright.md); for a link on
every pull request, see [pull-requests.md](pull-requests.md).

| Runner | It reads | Accepted pictures go to |
|---|---|---|
| Storybook test runner, Jest (`jest-image-snapshot`) | `__diff_output__`, and `__received_output__` when it's there | `__snapshots__` or `__image_snapshots__` |
| Cypress Image Snapshot | `cypress/snapshots/**/__diff_output__` | `cypress/snapshots` |
| cypress-image-diff | `cypress-image-diff-screenshots` | its `baseline` folder |
| cypress-visual-regression | `cypress/snapshots/actual` | `cypress/snapshots/base` |
| BackstopJS | the report in `backstop_data` | `bitmaps_reference` |
| Loki | `.loki` | `.loki/reference` |
| reg-cli | the JSON report | the expected folder |
| reg-suit | `.reg` | nothing to write: merging accepts them |
| Unity Graphics Test Framework | `Assets/ActualImages` | `Assets/ReferenceImages` |
| Unreal screenshot tests | `Saved/Automation/Comparisons` | the ground truth folder |

More than one in the same folder? Point at one (`shots packages/web`) or name it (`--runner jest`).

## No test runner

- **The pictures a branch changes**, icons and textures too: `shots --git main`. Before comes out of git, after is what you have now. To put
  the rejected ones back: `shots apply <file> --restore`.
- **Two folders:** `shots old-screens new-screens`.

## Storybook and Jest

The failed test leaves one picture with three in it. The new one is cut out of that, exactly. Two settings get in the way: with
`onlyDiff` there is nothing to cut out, and with `blur` the picture is the blurred one. In both cases turn on
`storeReceivedOnFailure: true`. With `--ci`, Jest doesn't keep a screenshot that has no reference yet, so new ones
don't show; run once without `--ci`, or use `--git`.

## Unity

1. Run your graphics tests (**Window > General > Test Runner**), or in batch mode on a build machine.
2. In the project's folder, run `shots`. It reads `Assets/ActualImages` (`Assets/ActualImages~` in batch mode).
3. After `apply`, go back to Unity, which imports the new reference pictures.

An accepted picture goes to the same place under `Assets/ReferenceImages`, for that color space, platform and graphics API, as **Accept
Result** in the Graphics Tests window does. That is also so when the test used a shared one from `ReferenceImagesBase`: the
shared one stays. Reference pictures in `.exr` can't be shown.

## Unreal

1. Run the screenshot tests in **Session Frontend > Automation**, or with `-ExecCmds="Automation RunTests …"`.
2. In the project's folder, run `shots`. It reads `Saved/Automation/Comparisons`.
3. `apply` writes the accepted ones over the ground truth they were compared with; a new one goes to the folder Unreal's report
   names for it.

Unreal keeps a `.json` beside each ground truth that says which machine it was made on; it is left as it is. If you use Perforce, check the
files out first.

## Large projects

Pictures in Git LFS work when they are downloaded (`git lfs pull`). Up to about 12 MB of pictures go inside the page itself; beyond that, send
its whole folder. At most 400 go on one page.

**Checked:** with files the tools wrote themselves: jest-image-snapshot 6.5, BackstopJS 6.3 (its own comparison and report; only
the browser was replaced) and reg-cli 0.19. The cut-out picture was compared with the original pixel by pixel, in 16 cases of
size and direction. **Not checked in the app itself:** Storybook, the three Cypress plugins and Loki (folders as in their source or
readme); Unity (folders as in the source of com.unity.testframework.graphics 9.0.0-pre.43, and the
[manual](https://docs.unity3d.com/Packages/com.unity.testframework.graphics@9.0/manual/index.html)); Unreal (the
[documented fields](https://dev.epicgames.com/documentation/unreal-engine/API/Developer/ScreenShotComparisonTools/FImageComparisonResult) of its
report; the file names in the folder could not be looked up). If yours isn't found, please open an issue with a list of the files in that folder.
