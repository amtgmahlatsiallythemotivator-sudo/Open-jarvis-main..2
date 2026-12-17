import { evaluate } from './math';

// Built-in skills that work offline (weather needs the internet but no key).
// Each handler returns { text, url?, timerSeconds?, clear?, silence? } or null.

const SITES = {
  youtube: 'https://www.youtube.com',
  google: 'https://www.google.com',
  github: 'https://github.com',
  gmail: 'https://mail.google.com',
  maps: 'https://maps.google.com',
  wikipedia: 'https://www.wikipedia.org',
  whatsapp: 'https://web.whatsapp.com',
  twitter: 'https://x.com',
  x: 'https://x.com',
  facebook: 'https://www.facebook.com',
  instagram: 'https://www.instagram.com',
  spotify: 'https://open.spotify.com',
  netflix: 'https://www.netflix.com',
  reddit: 'https://www.reddit.com',
  chatgpt: 'https://chatgpt.com',
  claude: 'https://claude.ai',
};

const JOKES = [
  'Why do programmers prefer dark mode? Because light attracts bugs.',
  'I told my computer I needed a break. It said: no problem, I will go to sleep.',
  'There are 10 kinds of people: those who understand binary and those who do not.',
  'Why did the developer go broke? Because he used up all his cache.',
  'I would tell you a UDP joke, but you might not get it.',
];

const NOTES_KEY = 'jarvis.notes';

export const storage = {
  getNotes() {
    try {
      return JSON.parse(localStorage.getItem(NOTES_KEY)) ?? [];
    } catch {
      return [];
    }
  },
  setNotes(notes) {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  },
};

export const HELP_TEXT =
  'I can tell the time and date, do maths ("what is 12 times 7"), check the weather ' +
  '("weather in Johannesburg"), open sites ("open YouTube"), search Google or YouTube, ' +
  'set timers ("timer 5 minutes"), keep notes ("remember to call mom", "read my notes"), ' +
  'tell jokes, and clear the chat. With a free Gemini API key (or a Claude key) in settings, I can answer anything else.';

function clean(text) {
  return text
    .toLowerCase()
    // Drop a leading wake word, with or without a greeting: "hi Jarvis, what's the time?"
    .replace(/^((hi|hello|hey|ok|okay|yo|howzit)[\s,]+)?jarvis\b[,!.]?\s*/, '')
    .replace(/[?!.]+$/, '')
    // ...and a trailing one: "what's the time, Jarvis?"
    .replace(/[\s,]+jarvis$/, '')
    .trim();
}

function timeOfDay(date) {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function parseDuration(text) {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2][0];
  const seconds = unit === 'h' ? n * 3600 : unit === 'm' ? n * 60 : n;
  return { seconds: Math.round(seconds), label: `${m[1]} ${m[2]}` };
}

const WEATHER_CODES = {
  0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast',
  45: 'fog', 48: 'freezing fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle',
  61: 'light rain', 63: 'rain', 65: 'heavy rain', 71: 'light snow', 73: 'snow',
  75: 'heavy snow', 80: 'rain showers', 81: 'rain showers', 82: 'violent rain showers',
  95: 'thunderstorms', 96: 'thunderstorms with hail', 99: 'thunderstorms with hail',
};

/** Ask the browser for the device's location (the user is prompted the first time). */
export function locateDevice() {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Geolocation unavailable'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      reject,
      { timeout: 10000, maximumAge: 30 * 60 * 1000 },
    );
  });
}

async function weather(cityOrPlace, fetchFn) {
  let place = cityOrPlace;
  if (typeof cityOrPlace === 'string') {
    const geo = await fetchFn(
      `https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(cityOrPlace)}`,
    ).then((r) => r.json());
    place = geo.results?.[0];
    if (!place) return { text: `I couldn't find a place called ${cityOrPlace}.` };
  }
  const data = await fetchFn(
    `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}` +
      '&current=temperature_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1',
  ).then((r) => r.json());
  const c = data.current;
  const desc = WEATHER_CODES[c.weather_code] ?? 'mixed conditions';
  return {
    text:
      `${place.name ? `In ${place.name}${place.country ? `, ${place.country}` : ''}` : 'Where you are,'} it's ${Math.round(c.temperature_2m)}°C, ` +
      `${desc}. Today ranges from ${Math.round(data.daily.temperature_2m_min[0])}° ` +
      `to ${Math.round(data.daily.temperature_2m_max[0])}°, wind ${Math.round(c.wind_speed_10m)} km/h.`,
  };
}

/**
 * Try the built-in skills. Returns a result object, or null when no skill matched
 * (the caller can then ask Claude).
 */
export async function runCommand(input, { now = new Date(), fetchFn = fetch, defaultCity = '', locate = locateDevice } = {}) {
  const t = clean(input);
  if (!t) {
    // Just the wake word ("Hey Jarvis") counts as a greeting.
    return /jarvis/i.test(input) ? { text: `${timeOfDay(now)}. Jarvis online and at your service.` } : null;
  }

  if (/^(hi|hello|hey|yo|howzit|sawubona|good (morning|afternoon|evening))\b/.test(t) && t.split(' ').length <= 4) {
    return { text: `${timeOfDay(now)}. Jarvis online and at your service.` };
  }
  if (/^(help|what can you do|commands)\b/.test(t)) return { text: HELP_TEXT };
  if (/^(stop|quiet|shut up|silence|be quiet)$/.test(t)) return { text: 'Standing by.', silence: true };
  if (/^(clear|reset) (the )?(chat|screen|conversation)$/.test(t)) return { text: 'Chat cleared.', clear: true };
  if (/\b(who|what) are you\b|your name/.test(t)) {
    return { text: 'I am Jarvis, your open-source personal assistant.' };
  }
  if (/\bhow are you\b/.test(t)) return { text: 'All systems nominal. How can I help?' };
  if (/\b(thank you|thanks)\b/.test(t)) return { text: 'Always a pleasure.' };

  if (/\bwhat('?s| is)? (the )?time\b|^time$|\btime is it\b/.test(t)) {
    return { text: `It's ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.` };
  }
  if (/\b(what('?s| is)? (the |today'?s )?date|what day is it|today'?s date)\b|^date$/.test(t)) {
    return {
      text: `Today is ${now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`,
    };
  }

  if (/\bjoke\b/.test(t)) return { text: JOKES[Math.floor(Math.random() * JOKES.length)] };

  let m = t.match(/^(?:set (?:a )?)?timer(?: for)? (.+)$|^remind me in (.+)$/);
  if (m) {
    const d = parseDuration(m[1] ?? m[2]);
    if (d && d.seconds > 0) return { text: `Timer set for ${d.label}.`, timerSeconds: d.seconds, timerLabel: d.label };
  }

  m = t.match(/^(?:remember|note|take a note|add a note)(?: that| to)?[:,]? (.+)$/);
  if (m) {
    const notes = storage.getNotes();
    notes.push({ text: m[1], at: now.toISOString() });
    storage.setNotes(notes);
    return { text: `Noted: ${m[1]}.` };
  }
  if (/\b(read|show|list|what are) (me )?my notes\b|^notes$/.test(t)) {
    const notes = storage.getNotes();
    if (!notes.length) return { text: 'You have no notes yet.' };
    return { text: `You have ${notes.length} note${notes.length > 1 ? 's' : ''}: ${notes.map((n, i) => `${i + 1}. ${n.text}`).join('; ')}.` };
  }
  if (/^(clear|delete|erase) (all )?(my )?notes$/.test(t)) {
    storage.setNotes([]);
    return { text: 'All notes deleted.' };
  }

  m = t.match(/^(?:what(?:'s| is)?|calculate|compute|solve)\s+(.+)$/) ?? t.match(/^([\d(][\d\s.+\-*/%^()x×÷]*)$/);
  if (m) {
    try {
      return { text: `That's ${evaluate(m[1]).toLocaleString()}.` };
    } catch {
      // not maths; fall through
    }
  }

  m = t.match(/^(?:what(?:'s| is) the )?weather(?: like)?(?: (?:in|for|at) (.+?))?(?: today| now)?$/);
  if (m) {
    let target = m[1] ?? defaultCity;
    if (!target) {
      try {
        target = await locate();
      } catch {
        return { text: 'Which city? Try "weather in Cape Town", or set a home city in settings.' };
      }
    }
    try {
      return await weather(target, fetchFn);
    } catch {
      return { text: "I couldn't reach the weather service right now." };
    }
  }

  m = t.match(/^play (.+?)(?: on youtube)?$/);
  if (m) {
    return {
      text: `Searching YouTube for ${m[1]}.`,
      url: `https://www.youtube.com/results?search_query=${encodeURIComponent(m[1])}`,
    };
  }
  m = t.match(/^(?:search(?: google)?(?: for)?|google|look up) (.+)$/);
  if (m) {
    return { text: `Searching for ${m[1]}.`, url: `https://www.google.com/search?q=${encodeURIComponent(m[1])}` };
  }
  m = t.match(/^(?:open|launch|go to) (.+)$/);
  if (m) {
    const name = m[1].replace(/\.com$/, '').replace(/\s+/g, '');
    if (SITES[name]) return { text: `Opening ${m[1]}.`, url: SITES[name] };
    if (/^[\w-]+(\.[\w-]+)+$/.test(m[1])) return { text: `Opening ${m[1]}.`, url: `https://${m[1]}` };
  }

  return null;
}
