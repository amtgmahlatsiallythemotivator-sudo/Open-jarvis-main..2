import { useCallback, useEffect, useRef, useState } from 'react';
import './App.css';
import { runCommand } from './jarvis/commands';
import { askClaude, describeError, SYSTEM_PROMPT } from './jarvis/ai';
import { askGemini, describeGeminiError, DEFAULT_GEMINI_MODEL } from './jarvis/gemini';
import { useSpeechRecognition, useSpeechSynthesis } from './jarvis/speech';

const SETTINGS_KEY = 'jarvis.settings';
const DEFAULT_SETTINGS = {
  provider: 'gemini',
  geminiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  apiKey: '', // Claude
  city: '',
  voice: '',
  speak: true,
};
const PROVIDER_NAMES = { gemini: 'Gemini', claude: 'Claude' };
const activeKey = (s) => (s.provider === 'claude' ? s.apiKey : s.geminiKey);
const SUGGESTIONS = ['What time is it?', 'Weather in Johannesburg', 'What is 23 times 19', 'Tell me a joke', 'Help'];

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY)) ?? {};
    // Older versions only had a Claude key: keep using Claude for them.
    if (!saved.provider && saved.apiKey) saved.provider = 'claude';
    return { ...DEFAULT_SETTINGS, ...saved };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

let nextId = 1;
const msg = (role, text, extra = {}) => ({ id: nextId++, role, text, ...extra });

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <div className="clock">
      <span>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      <small>{now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</small>
    </div>
  );
}

function Reactor({ state, onClick, label }) {
  return (
    <button type="button" className={`reactor reactor--${state}`} onClick={onClick} aria-label={label} title={label}>
      <span className="reactor__ring reactor__ring--outer" />
      <span className="reactor__ring reactor__ring--mid" />
      <span className="reactor__ring reactor__ring--inner" />
      <span className="reactor__core" />
    </button>
  );
}

function Settings({ settings, voices, onChange, onClose }) {
  const [draft, setDraft] = useState(settings);
  const set = (k) => (e) => setDraft({ ...draft, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className="settings-backdrop" onClick={onClose}>
      <form
        className="settings"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onChange(draft);
          onClose();
        }}
      >
        <h2>Settings</h2>
        <label>
          AI brain
          <select value={draft.provider} onChange={set('provider')}>
            <option value="gemini">Google Gemini (free tier)</option>
            <option value="claude">Anthropic Claude (paid)</option>
          </select>
          <small>
            Optional. An AI key lets Jarvis answer anything beyond the built-in skills. Keys are stored only in this
            browser and sent only to the AI provider you pick.
          </small>
        </label>
        {draft.provider === 'gemini' ? (
          <>
            <label>
              Gemini API key
              <input type="password" value={draft.geminiKey} onChange={set('geminiKey')} placeholder="AIza..." autoComplete="off" />
              <small>
                Free: sign in at{' '}
                <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                  aistudio.google.com/apikey
                </a>{' '}
                and tap "Create API key".
              </small>
            </label>
            <label>
              Gemini model
              <input value={draft.geminiModel} onChange={set('geminiModel')} placeholder={DEFAULT_GEMINI_MODEL} />
              <small>Leave as {DEFAULT_GEMINI_MODEL} unless you know you want a different one.</small>
            </label>
          </>
        ) : (
          <label>
            Claude API key
            <input type="password" value={draft.apiKey} onChange={set('apiKey')} placeholder="sk-ant-..." autoComplete="off" />
            <small>Paid per use. Get one at console.anthropic.com.</small>
          </label>
        )}
        <label>
          Home city (for weather)
          <input value={draft.city} onChange={set('city')} placeholder="e.g. Pretoria" />
        </label>
        <label>
          Voice
          <select value={draft.voice} onChange={set('voice')}>
            <option value="">Automatic</option>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={draft.speak} onChange={set('speak')} />
          Speak replies out loud
        </label>
        <div className="settings__actions">
          <button type="button" className="ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit">Save</button>
        </div>
      </form>
    </div>
  );
}

export default function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [messages, setMessages] = useState(() => [
    msg('assistant', 'Jarvis online. Tap the reactor or type a command. Say "help" to see what I can do.'),
  ]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const logRef = useRef(null);
  const abortRef = useRef(null);
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const tts = useSpeechSynthesis();

  const saveSettings = (s) => {
    setSettings(s);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  };

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, thinking]);

  const say = useCallback(
    (text) => {
      if (settings.speak) tts.speak(text, settings.voice);
    },
    [settings.speak, settings.voice, tts],
  );

  const handle = useCallback(
    async (raw) => {
      const text = raw.trim();
      if (!text) return;
      tts.cancel();
      const userMsg = msg('user', text);
      setMessages((m) => [...m, userMsg]);
      setInput('');

      const result = await runCommand(text, { defaultCity: settings.city });
      if (result) {
        if (result.clear) {
          setMessages([msg('assistant', result.text)]);
        } else {
          setMessages((m) => [...m, msg('assistant', result.text, { url: result.url })]);
        }
        if (result.url) window.open(result.url, '_blank', 'noopener');
        if (result.timerSeconds) {
          setTimeout(() => {
            const done = `Your ${result.timerLabel} timer is done.`;
            setMessages((m) => [...m, msg('assistant', `⏰ ${done}`)]);
            if (settings.speak) tts.speak(done, settings.voice);
          }, result.timerSeconds * 1000);
        }
        if (!result.silence) say(result.text);
        return;
      }

      if (!activeKey(settings)) {
        const reply =
          "I don't have a built-in skill for that yet. Add a free Gemini API key in settings and I can answer anything. Say \"help\" for what I can do now.";
        setMessages((m) => [...m, msg('assistant', reply)]);
        say(reply);
        return;
      }

      // Conversation so far (text only), starting from the first user message.
      // messagesRef may already contain userMsg (state can update while awaiting), so add it only once.
      const all = [...messagesRef.current.filter((m) => m.id !== userMsg.id), userMsg].filter((m) => !m.pending);
      const firstUser = all.findIndex((m) => m.role === 'user');
      const history = all.slice(Math.max(firstUser, all.length - 30)).map((m) => ({ role: m.role, content: m.text }));
      while (history.length && history[0].role !== 'user') history.shift();

      const reply = msg('assistant', '', { pending: true });
      setMessages((m) => [...m, reply]);
      setThinking(true);
      const controller = new AbortController();
      abortRef.current = controller;
      const update = (t, extra = {}) =>
        setMessages((m) => m.map((x) => (x.id === reply.id ? { ...x, text: t, ...extra } : x)));
      try {
        const answer =
          settings.provider === 'claude'
            ? await askClaude({ apiKey: settings.apiKey, history, signal: controller.signal, onText: (t) => update(t) })
            : await askGemini({
                apiKey: settings.geminiKey,
                model: settings.geminiModel,
                system: SYSTEM_PROMPT,
                history,
                signal: controller.signal,
                onText: (t) => update(t),
              });
        update(answer, { pending: false });
        say(answer);
      } catch (error) {
        if (controller.signal.aborted) {
          update('(stopped)', { pending: false });
        } else {
          const errText = settings.provider === 'claude' ? describeError(error) : describeGeminiError(error);
          update(errText, { pending: false, error: true });
          say(errText);
        }
      } finally {
        setThinking(false);
        abortRef.current = null;
      }
    },
    [settings, say, tts],
  );

  const stt = useSpeechRecognition({ onResult: handle });

  const state = stt.listening ? 'listening' : thinking ? 'thinking' : tts.speaking ? 'speaking' : 'idle';
  const statusText = {
    listening: stt.interim || 'Listening…',
    thinking: 'Thinking…',
    speaking: 'Speaking…',
    idle: stt.supported ? 'Tap the reactor to talk' : 'Voice input not supported here — type below',
  }[state];

  const onReactor = () => {
    if (stt.listening) stt.stop();
    else if (thinking) abortRef.current?.abort();
    else if (tts.speaking) tts.cancel();
    else if (stt.supported) stt.start();
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          J.A.R.V.I.S.
          <small>{activeKey(settings) ? `AI core: ${PROVIDER_NAMES[settings.provider]}` : 'AI core: offline skills'}</small>
        </div>
        <Clock />
        <button type="button" className="icon-btn" onClick={() => setShowSettings(true)} aria-label="Settings">
          ⚙
        </button>
      </header>

      <section className="hero">
        <Reactor state={state} onClick={onReactor} label={statusText} />
        <p className={`status status--${state}`}>{statusText}</p>
      </section>

      <main className="log" ref={logRef} aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className={`bubble bubble--${m.role}${m.error ? ' bubble--error' : ''}`}>
            {m.text || (m.pending ? <span className="dots" aria-label="Thinking" /> : null)}
            {m.url && (
              <a href={m.url} target="_blank" rel="noreferrer">
                Open link ↗
              </a>
            )}
          </div>
        ))}
      </main>

      <div className="chips">
        {SUGGESTIONS.map((s) => (
          <button key={s} type="button" onClick={() => handle(s)}>
            {s}
          </button>
        ))}
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          handle(input);
        }}
      >
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type a command…" aria-label="Command" />
        {stt.supported && (
          <button
            type="button"
            className={`mic${stt.listening ? ' mic--on' : ''}`}
            onClick={stt.listening ? stt.stop : stt.start}
            aria-label={stt.listening ? 'Stop listening' : 'Start listening'}
          >
            🎤
          </button>
        )}
        <button type="submit" disabled={!input.trim()}>
          Send
        </button>
      </form>

      {showSettings && (
        <Settings settings={settings} voices={tts.voices} onChange={saveSettings} onClose={() => setShowSettings(false)} />
      )}
    </div>
  );
}
