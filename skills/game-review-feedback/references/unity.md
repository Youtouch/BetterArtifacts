# From review tokens to Unity

Review pages are HTML/CSS, but they are built to map cleanly onto Unity. Keep the same names on both sides.

## UI Toolkit (UXML/USS)

USS supports custom properties, so tokens move over almost one to one.

| Review page | UI Toolkit |
|---|---|
| `color` token `--accent: #2ee6c5` | `:root { --accent: #2ee6c5; }` in a theme `.uss`, used as `var(--accent)` |
| `px` token `--radius: 12px` | `--radius: 12px;` then `border-radius: var(--radius);` |
| `#rrggbbaa` | `rgba(r, g, b, a)` (USS reads 8-digit hex too, but rgba is clearer) |
| `number` scale token | a USS variable for sizes, or `transform-origin` + `scale` on the root element |
| `bool` token / `.is-labels` class | a USS class toggled with `AddToClassList("is-labels")` |
| `select` font stack | a `-unity-font-definition` per option; ship the font assets you offer |
| `data-part="hotbar"` | `name="hotbar"` on the VisualElement, so code and USS can target it |
| absolute `left/top` in stage px | `position: absolute; left/top` in a 1920×1080 reference with `PanelSettings` Scale With Screen Size |
| flex rows/columns | the same flexbox properties |
| `backdrop-filter: blur` | not supported: use a darker panel color or a blurred render texture |

Put each review's token set in its own `.uss` theme file (`HUD-Corners.uss`), so options can be switched in game too.

## uGUI (Canvas)

- Canvas Scaler: Scale With Screen Size, reference resolution = the review's stage size.
- Position from the feedback `box` `[x, y, w, h]` (stage px, top-left origin): set the anchor to the region
  in `now` (for `bottom-right`, anchor and pivot at (1,0)) and compute the offset from that corner, so the
  element stays put on other aspect ratios.
- Colors and sizes: a `ScriptableObject` theme with fields named after the tokens, read by components.

## Effects and feel (from `impact-fx`-style pages)

| Token | Unity |
|---|---|
| sparks, spark-speed, spark-life, spark-size, spread, gravity | Particle System: Emission burst count, Start Speed, Start Lifetime, Start Size (or trail width), Shape cone angle, Gravity Modifier (page gravity px/s² ÷ pixels per unit ÷ 9.81), Limit Velocity drag ≈ 3 |
| spark-color, core-color, glow | Start Color, a flash sprite or light, bloom intensity / emissive HDR |
| ring, ring-size | a second short-lived particle or a scaling ring mesh |
| smoke, debris | separate particle systems, debris with Collision on the floor |
| shake | Cinemachine Impulse amplitude (page px ÷ screen height ≈ fraction of view) |
| hitstop | `Time.timeScale = 0` for N ms with unscaled realtime, or freeze the two animators only |
| slowmo | `Time.timeScale` ramp after contact for the window, then back to 1 |
| numbers | damage number prefab: float = rise and fade, punch = scale overshoot |
| sound layers (thump, clang, grit, room) | an AudioSource per layer or a FMOD/Wwise event with those as parameters; pitch → `AudioSource.pitch`, room → reverb send |

The page's timings are in seconds and stage pixels; say which conversion you used when you apply them.
