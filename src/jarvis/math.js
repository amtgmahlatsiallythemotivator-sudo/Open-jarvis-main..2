// Small, safe arithmetic evaluator (no eval). Supports + - * / % ^, parentheses,
// decimals, unary minus, and spoken words like "plus", "times", "divided by".

const WORDS = [
  [/\bdivided by\b/g, '/'],
  [/\bover\b/g, '/'],
  [/\bmultiplied by\b/g, '*'],
  [/\btimes\b/g, '*'],
  [/\bplus\b/g, '+'],
  [/\bminus\b/g, '-'],
  [/\bmod(ulo)?\b/g, '%'],
  [/\bto the power of\b/g, '^'],
  [/\bsquared\b/g, '^2'],
  [/\bcubed\b/g, '^3'],
  [/(\d)\s*x\s*(\d)/g, '$1*$2'],
  [/×/g, '*'],
  [/÷/g, '/'],
];

export function normalizeExpression(text) {
  let s = text.toLowerCase();
  for (const [re, rep] of WORDS) s = s.replace(re, rep);
  return s.replace(/,/g, '').replace(/\s+/g, '');
}

export function evaluate(text) {
  const src = normalizeExpression(text);
  if (!/^[\d.+\-*/%^()]+$/.test(src) || !/\d/.test(src)) {
    throw new Error('Not an arithmetic expression');
  }
  let i = 0;
  const peek = () => src[i];
  const eat = (ch) => {
    if (src[i] === ch) {
      i += 1;
      return true;
    }
    return false;
  };

  function number() {
    const start = i;
    while (/[\d.]/.test(peek() ?? '')) i += 1;
    const n = Number(src.slice(start, i));
    if (start === i || Number.isNaN(n)) throw new Error('Bad number');
    return n;
  }

  function factor() {
    if (eat('-')) return -factor();
    if (eat('+')) return factor();
    let value;
    if (eat('(')) {
      value = expr();
      if (!eat(')')) throw new Error('Missing )');
    } else {
      value = number();
    }
    if (eat('^')) value = value ** factor();
    return value;
  }

  function term() {
    let value = factor();
    for (;;) {
      if (eat('*')) value *= factor();
      else if (eat('/')) value /= factor();
      else if (eat('%')) value %= factor();
      else return value;
    }
  }

  function expr() {
    let value = term();
    for (;;) {
      if (eat('+')) value += term();
      else if (eat('-')) value -= term();
      else return value;
    }
  }

  const result = expr();
  if (i !== src.length) throw new Error('Unexpected input');
  if (!Number.isFinite(result)) throw new Error('Result is not finite');
  return Math.round(result * 1e10) / 1e10;
}
