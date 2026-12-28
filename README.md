# ST-ReasoningHelper

A SillyTavern extension that lets you quickly set `reasoning_effort` for OpenAI-compatible (Custom) API endpoints via the context menu.

## Features

- **One-shot mode**: Set a reasoning effort that applies to the next request only, then automatically resets.
- **Persistent mode**: Set a reasoning effort that applies to every request until changed.
- **Standard effort levels**: `none`, `minimal`, `low`, `medium`, `high`, `xhigh`
- **Context menu integration**: Access via the Extensions menu (puzzle icon) or the quick-access button beside the chat input.
- **Visual indicator**: The input button changes color to show the active mode (orange = one-shot, green = persistent).

## Installation

### Manual Installation

1. Copy this folder to your SillyTavern extensions directory:
   ```
   public/scripts/extensions/third-party/ST-ReasoningHelper/
   ```

2. Restart SillyTavern.

3. The extension will appear in the Extensions menu (puzzle icon in the top bar).

### Git Installation

```bash
cd public/scripts/extensions/third-party/
git clone https://github.com/niclas/ST-ReasoningHelper.git
```

Then restart SillyTavern.

## Usage

### Setting reasoning effort for the next request

1. Click the **puzzle icon** (Extensions menu) in the top bar, or the **brain icon** beside the chat input.
2. In the popup, select a level under **"Next Request (one-shot)"**.
3. Click **Save**.
4. Send your next message — the selected `reasoning_effort` will be injected into the request.
5. After the request, the one-shot setting automatically clears.

### Setting persistent reasoning effort

1. Open the popup (puzzle icon or brain icon).
2. Enable **"Enable persistent mode"**.
3. Select a level under **"Persistent"**.
4. Click **Save**.
5. The selected `reasoning_effort` will be applied to every request until you change or disable it.

### Status indicator

The brain icon beside the chat input shows the current state:
- **No highlight**: No override active
- **Orange highlight**: One-shot mode active (shows `Next: <level>` on hover)
- **Green highlight**: Persistent mode active (shows `Auto: <level>` on hover)

## How it works

The extension listens to SillyTavern's `CHAT_COMPLETION_SETTINGS_READY` event. When a request is about to be sent to a Custom (OpenAI-compatible) endpoint, it merges the configured `reasoning_effort` into the `custom_include_body` field, which the SillyTavern backend then merges into the outgoing API request.

This approach:
- Preserves any existing `custom_include_body` values you've configured
- Only affects the Custom (OpenAI-compatible) connection source
- Works with any OpenAI-compatible API that supports the `reasoning_effort` parameter

## Supported values

| Value | Description |
|-------|-------------|
| `none` | No reasoning |
| `minimal` | Minimal reasoning effort |
| `low` | Low reasoning effort |
| `medium` | Medium reasoning effort |
| `high` | High reasoning effort |
| `xhigh` | Extra high reasoning effort |

Note: Not all API providers support all values. Check your provider's documentation for which `reasoning_effort` values are accepted.

## Requirements

- SillyTavern 1.12.0 or later
- A Custom (OpenAI-compatible) API connection configured in SillyTavern

## License

MIT
