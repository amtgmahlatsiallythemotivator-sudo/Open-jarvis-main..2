import { describe, expect, test, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import App from './App';
import { evaluate } from './jarvis/math';
import { runCommand } from './jarvis/commands';

beforeEach(() => localStorage.clear());

test('renders the Jarvis interface', () => {
  render(<App />);
  expect(screen.getByText('J.A.R.V.I.S.')).toBeDefined();
  expect(screen.getByLabelText('Command')).toBeDefined();
});

describe('math', () => {
  test.each([
    ['2 + 3 * 4', 14],
    ['(2 + 3) * 4', 20],
    ['12 times 7', 84],
    ['100 divided by 8', 12.5],
    ['2 ^ 10', 1024],
    ['5 squared', 25],
    ['-3 + 10', 7],
    ['6 x 7', 42],
  ])('%s = %s', (expr, want) => expect(evaluate(expr)).toBe(want));

  test('rejects non-maths', () => {
    expect(() => evaluate('the weather')).toThrow();
    expect(() => evaluate('alert(1)')).toThrow();
  });
});

describe('commands', () => {
  const now = new Date(2026, 11, 17, 9, 30);

  test('greeting', async () => {
    expect((await runCommand('Hey Jarvis', { now })).text).toMatch(/Good morning/);
  });
  test('maths', async () => {
    expect((await runCommand('what is 23 times 19', { now })).text).toBe("That's 437.");
  });
  test('open site', async () => {
    expect((await runCommand('open YouTube', { now })).url).toBe('https://www.youtube.com');
  });
  test('search', async () => {
    expect((await runCommand('search for react hooks', { now })).url).toContain('q=react%20hooks');
  });
  test('timer', async () => {
    const r = await runCommand('set a timer for 5 minutes', { now });
    expect(r.timerSeconds).toBe(300);
  });
  test('notes', async () => {
    await runCommand('remember to buy milk', { now });
    expect((await runCommand('read my notes', { now })).text).toContain('buy milk');
    await runCommand('clear my notes', { now });
    expect((await runCommand('read my notes', { now })).text).toMatch(/no notes/);
  });
  test('weather uses open-meteo', async () => {
    const fetchFn = async (url) => ({
      json: async () =>
        url.includes('geocoding')
          ? { results: [{ name: 'Pretoria', country: 'South Africa', latitude: 1, longitude: 2 }] }
          : {
              current: { temperature_2m: 24.4, weather_code: 1, wind_speed_10m: 10 },
              daily: { temperature_2m_min: [15], temperature_2m_max: [28] },
            },
    });
    const r = await runCommand("what's the weather in pretoria", { now, fetchFn });
    expect(r.text).toMatch(/Pretoria, South Africa it's 24°C, mainly clear/);
  });
  test('unknown falls through to AI', async () => {
    expect(await runCommand('explain quantum entanglement', { now })).toBeNull();
  });
});

describe('wake word and location weather', () => {
  const now = new Date(2026, 11, 17, 9, 30);
  const fetchFn = async (url) => ({
    json: async () =>
      url.includes('geocoding')
        ? { results: [{ name: 'Durban', country: 'South Africa', latitude: 1, longitude: 2 }] }
        : { current: { temperature_2m: 27, weather_code: 0, wind_speed_10m: 5 }, daily: { temperature_2m_min: [20], temperature_2m_max: [30] } },
  });

  test('"hi Jarvis what is the weather" uses the weather skill with the device location', async () => {
    const r = await runCommand('hi Jarvis what is the weather', { now, fetchFn, locate: async () => ({ latitude: 1, longitude: 2 }) });
    expect(r.text).toMatch(/^Where you are, it's 27°C, clear sky/);
  });
  test('trailing wake word', async () => {
    expect((await runCommand("what's the time, Jarvis?", { now })).text).toMatch(/^It's/);
  });
  test('greeting plus wake word alone is a greeting', async () => {
    expect((await runCommand('Hello Jarvis!', { now })).text).toMatch(/Good morning/);
  });
  test('home city still wins over location', async () => {
    const r = await runCommand('weather', { now, fetchFn, defaultCity: 'Durban', locate: async () => { throw new Error('no'); } });
    expect(r.text).toMatch(/In Durban, South Africa/);
  });
  test('asks for a city when location is refused', async () => {
    const r = await runCommand('weather', { now, fetchFn, locate: async () => { throw new Error('denied'); } });
    expect(r.text).toMatch(/Which city/);
  });
});
