# Earia 0.7

API-based Hungarian/English role-playing game. Text and images run through the OpenUncensored API, with no local GPU, Python or models.

## Start

1. Extract the folder to a writable place (e.g. `C:\Games\earia`).
2. Run `START.cmd` (English) or `INDITAS.cmd` (Hungarian).
3. On first run choose a language, paste your own `ou-` API key, and check it.
4. The key is stored encrypted for your Windows user; it can be changed in Settings later.

The game runs at `http://127.0.0.1:43201` and opens the browser. Quit with the game's Exit button.

## Requirements

Windows 10/11 x64, a browser, internet. Node is bundled. Images spend your credit (about $0.01–0.04 each), text is billed per token; balance is shown in Settings.

## Layout

- `packs/style` – style (prompt prefixes, negatives, sizes, models)
- `packs/species` – species canon and base sheets
- `prompts` – narrator rules (Hungarian/English)
- `saves` – your games, characters, avatars, references, images
- `config.json` – settings and encrypted key

Saves use `game.json`; characters live in their own folders. The accepted character image is the reference, the head crop the avatar.## Image generation

The look is fixed in `packs/style/default.json`: colourful furry fantasy illustration, clean outlines, cel shading. Character sheets are clothed by default (clan clothing), full body on white; the "Nude depiction" toggle switches to nudity (erection and species anatomy for males). Scenes are built from the character references with the edit model.

If a Civitai checkpoint (Pony, Illustrious, SDXL) is down, the program falls back to `fallbackModel`. Every attempt is logged to `logs/image.log` (model, operation, size, reference count, error) without the key.

## Development

```bat
runtime\node.exe --test tests/*.test.mjs
```

Tests mock the API and start no paid calls.
