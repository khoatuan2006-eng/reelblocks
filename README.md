<p align="center"><img src="docs/readme/banner.webp" alt="Reelblocks: a story in, an animated comic out" width="100%"></p>
<p align="center"><sub>Real shots from a film made with Reelblocks.</sub></p>

<p align="center">
  <b>Turn a plain text story into a narrated animated comic, directed by an AI that looks at its own shots.</b>
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> · <a href="#how-it-works">How it works</a> · <a href="#bring-your-own-brain">Models</a> · <a href="README.vi.md">Tiếng Việt</a>
</p>

---

Reelblocks does not generate video pixels. An AI **director** works on a real stage: it picks characters, poses and faces from a library of layered PSD art, places them, moves the camera, adds effects and sounds, **looks at the rendered frames**, and fixes what is wrong. A normal engine then renders the film.

- 🎭 **Characters stay the same.** They are drawings, so nobody's face melts between shots, and a series keeps its cast from episode to episode.
- 👀 **The director sees.** It checks real frames of every scene and corrects them before the film is made.
- ✏️ **Every scene can be fixed.** Click a scene, say what is wrong, and only what you remarked on is reworked.
- 💬 **Speech bubbles follow the voice.** The text changes as the line is read. No model writes them.
- 💾 **Nothing is paid for twice.** Every result is stored by its inputs. Stop halfway, run the same command, and it goes on from there.

## How it works

<p align="center"><img src="docs/readme/how-it-works.svg" alt="1 Read the story, 2 Cast art from your library, 3 Voice the lines, 4 Direct each scene while looking at its own frames, 5 Render. Your remark on a scene goes back to the director." width="100%"></p>

Every step is a **block** with typed inputs and outputs. Blocks do not depend on each other, so you can replace one without touching the rest. The order they run in is plain data: [flows/film.flow.json](flows/film.flow.json).

Parts that are useful on their own:

| Where | What |
|---|---|
| [packages/core](packages/core) | A small runner for agent workflows: typed contracts, stored results, budgets, sending work back. It knows nothing about films |
| [blocks/scene.direct](blocks/scene.direct) | An agent that directs with tools and reviews its own pictures |
| [packages/engine](packages/engine) | 2D stage, camera, faces, speech bubbles and shader effects, in Node |
| [apps/mcp](apps/mcp) | One MCP door, so an IDE can do the same jobs as an API model |

## Quick start

You need Git, Node 22.18+, Python 3.12, and `ffmpeg` with `ffprobe` in your PATH.

```sh
git clone https://github.com/khoatuan2006-eng/reelblocks.git
cd reelblocks
npm ci
python -m pip install -r requirements.txt
npm run check
npm test
```

The tests need no art and no API key.

### Make a film

> [!IMPORTANT]
> **No art is included.** You need your own library of layered PSD files that you have the right to use. The indexer reads characters whose pose groups are named `动作…` and whose face groups are named `…表情…`. Other layouts may need work.

1. Copy `config/paths.example.json` to `config/paths.local.json` and set your folders.
2. Prepare the library. The last command has a model describe each picture so that it can be found by meaning. Here that is Gemini, with your key in `GEMINI_API_KEY`:

   ```sh
   npm run library -- model
   npm run library -- index
   npm run library -- cards --usd=0.5
   ```

3. Make the film:

   ```sh
   npm run film -- story.txt --voice=edge.vi-VN-HoaiMyNeural --series="My series" --claude=claude-sonnet-5-6
   ```

A page opens where you can watch the work and remark on any scene. Use the same `--series` for the next episode.

## Bring your own brain

Nothing calls a model unless you say which one.

| Option | Who does the thinking |
|---|---|
| `--usd=0.5` | An API model from [config/models.json](config/models.json), stopped before it passes your limit |
| `--claude=<model>` | The Claude Code command line, on your own login |
| `--agy=<model>` | The Antigravity command line, on your own login |
| `--ide=<name>` | An IDE you open yourself, through MCP |

## Good to know

- Reelblocks is at an early stage. Commands and formats may still change.
- It works best with Vietnamese stories for now. Prompts and command output are in Vietnamese.
- The voices go through unofficial Edge and CapCut clients. Check their terms before you publish anything commercial.
- You are responsible for the rights to your story, art, sounds and voices.

## Join in

Useful places to start: support for other PSD layouts, English prompts, more voices, a small set of free art so that anyone can try a film. Open an issue before a large change. The rules of the code are in [AGENTS.md](AGENTS.md) and the full design in [BLUEPRINT.md](BLUEPRINT.md), both in Vietnamese.

If Reelblocks is useful to you, a ⭐ helps others find it.
