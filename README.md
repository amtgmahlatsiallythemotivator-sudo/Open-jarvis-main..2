# Open-Jarvis

A voice + chat personal assistant that runs in your browser, with a sci-fi "arc reactor" interface.
Talk to it or type, and it answers out loud.

![Open-Jarvis on a phone](docs/screenshot-mobile.png)

## What it can do

Built-in skills (no account or key needed):

| Say or type | What happens |
|---|---|
| "Hey Jarvis", "hello" | Greeting |
| "What time is it?", "What's the date?" | Time and date |
| "What is 23 times 19", "calculate (4+6)^2" | Maths (safe evaluator, no `eval`) |
| "Weather in Johannesburg" | Live weather from [Open-Meteo](https://open-meteo.com) (free, no key) |
| "Open YouTube", "open github.com" | Opens the site |
| "Search for React hooks", "play Black Coffee" | Google / YouTube search |
| "Set a timer for 5 minutes" | Timer with a spoken alert |
| "Remember to call mom", "read my notes", "clear my notes" | Notes saved in your browser |
| "Tell me a joke", "help", "clear chat", "stop" | Extras |

**AI mode (optional):** open ⚙ Settings and paste a Claude API key (from
[console.anthropic.com](https://console.anthropic.com)). Anything the built-in skills don't
cover is then answered by Claude (`claude-opus-5-5`), streamed live and read aloud. The key is
stored only in your browser's localStorage and is sent only to `api.anthropic.com`.
Because the key lives in the browser, only use this on your own device — don't host it publicly
with your key filled in.

Voice input uses the Web Speech API: it works in Chrome / Edge on desktop and Chrome on Android.
On other browsers you can still type, and replies are still spoken.

## Use it without installing anything

Open-Jarvis is published with GitHub Pages at
**https://amtgmahlatsiallythemotivator-sudo.github.io/Open-jarvis-main..2/**

On Android, open that link in Chrome, then tap **⋮ → Add to Home screen**. Jarvis gets its own
icon and opens full screen like an app. Every push to `main` redeploys it automatically.

## Run it in Termux (Android)

```bash
pkg update && pkg install -y nodejs git
git clone https://github.com/amtgmahlatsiallythemotivator-sudo/open-jarvis-main..2 open-jarvis
cd open-jarvis
npm install
npm start
```

Then open **http://localhost:3000** in Chrome on the same phone. Allow microphone access when asked
(Chrome only allows the mic on `localhost` or HTTPS, so use `localhost`, not your phone's IP).

To build a static version: `npm run build` (output in `dist/`), then `npm run preview`.

## Develop

```bash
npm start        # dev server on port 3000
npm test         # unit tests (vitest)
npm run build    # production build
```

Code layout:

- `src/App.jsx` – interface, conversation flow, settings
- `src/jarvis/commands.js` – built-in skills (add your own here)
- `src/jarvis/math.js` – arithmetic evaluator
- `src/jarvis/ai.js` – Claude integration
- `src/jarvis/speech.js` – speech recognition and text-to-speech hooks

### Adding a skill

In `runCommand` (`src/jarvis/commands.js`), match the text and return
`{ text }` — optionally with `url` (opens a link) or `timerSeconds`. Return `null` to let the AI answer.

## License

MIT — see [LICENSE](LICENSE).
