# arc-cut

arc-cut is an agent skill for making short films from still photos on a Mac. It matches curved edges across shots so the subject changes while the curve stays in place.

In our eight-second Venice film, the glowing rim of a glass furnace in Murano lines up with the arch of the Rialto Bridge. A few seconds later, the same curve appears in the wake of a gondola.

Give your agent a few photos or a subject. By default, you get a silent 1080p MP4 in 16:9, a cover without text and a still of the closing title.

## Install in Codex

If your agent has access to this repository, ask it to install [arc-cut](skills/arc-cut) and check your Mac.

To install it yourself, sign in to the GitHub CLI with an account that can read this repository. Run this command in your project.

```sh
gh skill install ytsu-ki/arc-cut arc-cut --agent codex --scope project
```

## Make your first film

Attach a few photos and ask for a preview.

> Use $arc-cut to make a five-second preview with these photos. Find extra photos if you need them.

For the best match, include a few photos that show the top of a curve and both sides. Leave room around the edge. Your agent handles the crop.

You can also start with a subject.

> Use $arc-cut to make a short travel film about Venice.

Your agent records the sources and credits for photos it finds. If the film needs to show a particular product or place, include a photo that clearly identifies it.

## How the cuts work

The Claude Opus 5.5 launch film inspired the edit. Your agent lines up the curves, writes the animation for each shot and checks the alignment between frames.

The motion depends on the material. In the Venice film, flecks of gold catch the light as the glass turns. On the canal, ripples break up the reflections of the buildings.

## Check your setup

The renderer uses Metal on macOS. It needs Node.js 20 or later, `@napi-rs/canvas`, FFmpeg with `libx264`, `ffprobe` and the Xcode Command Line Tools.

After installing the skill with the command above, run this check in the same project.

```sh
node .agents/skills/arc-cut/scripts/film.cjs doctor
```

The command checks your tools. Rendering a preview tests the GPU. See the [rendering guide](skills/arc-cut/references/render.md) for setup and troubleshooting.
