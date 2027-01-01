# arc-cut

The first shot of our Venice film shows the glowing mouth of a glass furnace in Murano. In the next shot, the arch of the Rialto Bridge follows the same curve.

arc-cut is an agent skill for making short films from still photos. It uses the same kind of match cut as the Claude Opus 5.5 launch film.

Your agent lines up the edges and writes the animation for each shot. In the Venice film, gold flecks catch the light as the glass turns. Later, the curve reappears in the wake of a gondola.

## Make a preview

Give your agent a few photos. Look for a curved edge with its highest point and both sides in view. Leave some room around it. Your agent handles the crop.

> Use $arc-cut to make a five-second preview with these photos. Find extra photos if you need them.

You can also start with a subject.

> Use $arc-cut to make a short travel film about Venice.

To show a specific product or place, include a photo that clearly identifies it. Your agent records the sources and credits for any photos it finds.

By default, you get a silent 1080p film in 16:9, a cover without text and a still of the closing title.

## Install the skill

If your agent can read this repository and run local code, ask it to install the skill.

> Install the skill in `skills/arc-cut` and check that this Mac can render a preview.

For a manual install in Codex, copy the entire [skills/arc-cut](skills/arc-cut) directory to `~/.agents/skills/arc-cut`.

## Check your Mac

The renderer uses Metal on macOS. It needs Node.js 20 or later, `@napi-rs/canvas`, FFmpeg with `libx264`, `ffprobe` and the Xcode Command Line Tools.

Run this check at the root of the repository.

```sh
node skills/arc-cut/scripts/film.cjs doctor
```

The command checks your tools. Rendering a preview tests the GPU. See the [rendering guide](skills/arc-cut/references/render.md) for setup and troubleshooting.
