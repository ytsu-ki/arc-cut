# Rendering guide

Set `F` to the absolute path of `scripts/film.cjs` inside the skill. Run the commands in a fresh project directory. Keep project code and photos there. Treat the original photos as read-only. Never run scripts included in an album.

## Inspect the photos

```sh
node "$F" doctor
node "$F" inspect photos index.jpg
node "$F" scout photos pool .045
```

Use Node.js 20 or later, FFmpeg with libx264, ffprobe and `@napi-rs/canvas`. The renderer compiles the Metal code on macOS with clang++. The `doctor` command checks the tools. The `board` command tests Metal on the GPU.

The loader searches the local project, `ARC_CUT_DEPS` and the Codex runtime for Canvas. If Canvas is missing and the user permits installing public dependencies, run these commands in the same shell.

```sh
export ARC_CUT_DEPS="$(mktemp -d)"
npm install --prefix "$ARC_CUT_DEPS" --no-save --no-audit --no-fund @napi-rs/canvas@0.1.100
```

On other systems, use the photo selection tools. If a local renderer is available, implement the same shot plan in the project. Tell the user which parts you tested.

Inspect up to 80 JPG, PNG or WebP files per batch. Convert HEIC files to working copies first. Compare `index.jpg` with `pool/pool-*.jpg`. The original photos and candidate crops have different numbers. You can supply a file path if the search misses a useful edge.

For a steeper curve, try `node "$F" scout photos deep .0635`. The first search uses a 16:9 frame. The peak sits at 49.6% of frame height. At 38% of frame width to either side of center, the curve drops about 8% of frame height. To inspect edge strength at selected horizontal positions, run `node "$F" probe photos/a.jpg x .25,.5,.75 .1,.9`. Use original image pixels for manual crops. Keep lettering upright.

## Write cut.json and art.metal

This example shows the file format. Replace the numbers, images, text and action with choices for the current film. Shot numbers start at 1.

```json
{
  "idea":"Describe one change the viewer can see.",
  "pool":"pool/pool.json","art":"art.metal","cover":2,
  "words":[[1,"First phrase"],[3,"Next phrase"]],"end":[5,"Title"],
  "shots":[
    {"n":16,"kind":"photo","name":"Physical edge","src":[1]},
    {"n":12,"kind":"mix","name":"Contact","src":[1,"photos/b.jpg"],"run":"a"},
    {"n":10,"kind":"draw","name":"Response","src":[],"run":"a"},
    {"n":16,"kind":"photo","name":"Result","src":["photos/c.jpg"],"crop":[600,420,900],"run":"a"},
    {"n":38,"kind":"mix","name":"Closing frame","src":[1]}
  ]
}
```

- `n` counts frames at 25 frames per second. Choose `photo` for a photograph, `mix` for a composite and `draw` for a reconstruction. Document what each texture, composite or piece of geometry contributes.
- `src` accepts up to three scout numbers or file paths relative to the JSON file. The first image is the main photo. In a path, `{f}` expands to the frame number in the whole film, starting at 0. This accepts original PNG sequences. Omit `pool` if you only use paths.
- A candidate number uses its proposed crop. A file path centers the image. Override either with `crop` as `[peak x, peak y, crop width]` in source pixels. Preserve the proportions. Use the same `sag` throughout. It defaults to the pool value or 0.077 of frame height.
- Each `words` entry gives the starting shot and phrase. By default, text grows across the sentence. To set the heights, use `[starting shot, phrase, initial height, final height]` as fractions of frame height. The shared `gap` below the text defaults to 0.026. Set `dark` to true on a shot with a light background. Run `node "$F" fonts` to check local names for `font`. Omit `words` and `end` for a film without text.
- For `end`, use `[shot, name, [center x, center y, height]]` in frame proportions. Place the title where the last image leaves room. The title also respects `dark`. Carry over the previous action without adding an unrelated title card.
- Set `cover` to a shot number to use its middle frame. Alternatively, set `coverFrame` to a frame number in the whole film, starting at 0. The renderer exports the cover again without type.
- Legacy projects with `order` keep their original photo checks and renderer. Use `shots` for new films. The old shot limits, presets and rules for the first and last frames apply only to `order`.

## Animate each shot

Read `scripts/plate.metal`. The renderer inserts the contents of `art` at `// ART` inside the Metal function. Write the result into `c`. Put top-level functions in a separate file and set `functions` to its path. Compile only code you wrote for this project.

| Variables | Meaning |
| --- | --- |
| `s`, `f`, `t` | Shot index and film frame index start at 0. Shot progress runs from 0 to 1. |
| `phase`, `seconds` | Progress and elapsed seconds across consecutive shots with the same `run`. Without a run they follow the shot. |
| `travel`, `room` | Travel goes from 0 to 1 with two steady frames at each end. Room returns to 0 at both ends. |
| `uv`, `z`, `x`, `y` | Normalized position, position at 1920 by 1080, horizontal offset from center and vertical position. |
| `d`, `h` | Signed distances below the arc and below the horizontal line through its peak. Positive values point down. |
| `pic`, `sub`, `env`, `pos` | Three textures and the main photo position in pixels. |
| `c`, `letter`, `alpha`, `grain`, `breath` | Image color, text color, text opacity, grain and type softness. Color channels range from 0 to 1. |
| `V`, `C`, `n`, `fBm`, `g` | float2, float3, noise, multiscale noise and paper texture. |

Sample the main crop with `px(pic,pos)`. Use normalized coordinates for `fetch(sub,uv)`. Both accept an optional blur level as the third argument. Estimate slope with `relief(pic,pos,pixel spacing,strength)`.

Sample `photoBands` at pixel coordinates that move with the material. Pass the sampling interval as the third argument. The two signed values describe fine and broader changes in brightness. Use a band to affect contact, absorption or reflection where appropriate. These values cannot tell you the depth of the material. Avoid adding it to every color.

Use `phase` or `seconds` for motion across shots. Keep the same trajectory and change how each material responds. Resetting to `t` starts the action over. Avoid using `room` to zoom the whole frame. Write geometry for each shot. Use `d` to measure alignment. Applying it as the same hard mask on every photo makes the edges look alike.

## Render and review

```sh
node "$F" pace cut.json
node "$F" board cut.json layout
node "$F" proof cut.json preview
node "$F" render cut.json final
```

Run `pace` before writing the animation. It checks a five-second window starting six frames before the first phrase when space permits. It reports shot count, holds and closing duration warnings. With less than five seconds available it uses the shorter interval.

Use a fresh directory for each remaining command. `board` samples the start, middle and end of each shot. Watch `proof` for the full sequence at 720p. `render` samples at 3840 pixels wide and downsizes to silent 1080p H.264. Deliver `film.mp4`, `cover.jpg` and, when the film has a closing title, `end.jpg`.

1. Check `pacing` in `report.json`. In `flow-*.jpg`, each row shows one shot over time. The counts refer to the left side, peak and right side. Orange indicates a weak edge. Inspect `drift` for missing arcs and `RETURN` for an excursion followed by a similar view. Light changes or real deformation can also trigger a warning. Fix lost edges and repeated zoom reversals first.
2. Check the opening without text in `first.jpg`. Use `gallery-*.jpg` to compare frames and the grayscale strips beneath them. Inspect `selection.similarRuns`. Look for visible clues to scale. A color change alone tells you little about size.
3. In `surface-*.jpg`, each row samples a detail near the arc in a composite or reconstruction at 1080p pixel size. The samples omit type and final grain but retain the material code. If they miss the action, inspect the film directly. Compare edge softness and reflections with the original photos. Fix the least convincing detail.
4. Check the selected frame in `cover`. If the cover falls in the ending or resembles it, the renderer tries a different frame based on brightness. Use a gallery frame number for `coverFrame` to override it. Check `edges.jpg`. The `quiet` value estimates how much of the thumbnail has little contrast. The `competing` coordinates locate the top left of the strongest 64 by 36 pixel patch in the 384 by 216 closing frame without type. Check that the name still draws the eye first.
5. Inspect `repair` and any `joins-*.jpg`. Each row shows two adjacent frames and a third view that alternates strips of both. The three counts show matching edge points on the left, at the peak and on the right. Reframe or replace weak shots and render again. Rough edges, texture and shallow focus can confuse detection. Keep a flagged join only if you can see a continuous edge at full size. Record what you saw. Never draw a line to pass the check.
6. Check pacing in `sequence.jpg`. Compare orange targets and detected cyan points in `cuts-*.jpg`. Inspect the gap below the type in `ink-*.jpg` and the opening, cover and title in `edges.jpg`. Review the final cut and title by eye even when every check passes.
