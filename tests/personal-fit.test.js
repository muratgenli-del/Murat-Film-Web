const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(
  path.join(__dirname, '..', 'index-test.html'),
  'utf8'
);
const script = html.match(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/i);

if (!script) {
  throw new Error('index-test.html does not contain an inline script');
}

function createElement() {
  return {
    textContent: '',
    className: '',
    value: '',
    checked: false,
    disabled: false,
    parentElement: { querySelectorAll: () => [] },
    replaceChildren() {},
    append() {},
    appendChild() {},
    addEventListener() {},
    setAttribute() {},
    remove() {}
  };
}

const elements = new Map();
const storage = {
  getItem: () => null,
  setItem() {},
  removeItem() {}
};
const context = vm.createContext({
  document: {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement());
      return elements.get(id);
    },
    createElement
  },
  localStorage: storage,
  sessionStorage: storage,
  fetch: async () => ({ ok: true, text: async () => '' }),
  console: { warn() {} }
});

new vm.Script(script[1], { filename: 'index-test.html' }).runInContext(context);

function calculate(movie, { favorites = [], profile = {} } = {}) {
  const profileSetup = Object.entries(profile)
    .map(([key, values]) => `${key}: new Map(${JSON.stringify([...values])})`)
    .join(',');
  vm.runInContext(
    `people = ${JSON.stringify(favorites)}; profile = {
      genres: new Map(),
      keywords: new Map(),
      cast: new Map(),
      directors: new Map(),
      liked: [],
      ${profileSetup}
    };`,
    context
  );

  return JSON.parse(
    JSON.stringify(vm.runInContext(`fit(${JSON.stringify(movie)})`, context))
  );
}

test('matches a favorite actor case-insensitively', () => {
  const result = calculate(
    { cast: [{ name: 'Sigourney Weaver' }], genres: [], rating: 7 },
    { favorites: [{ name: 'SIGOURNEY WEAVER', person_type: 'actor' }] }
  );

  assert.deepEqual(result.favoriteActors, ['SIGOURNEY WEAVER']);
  assert.deepEqual(result.favoriteDirectors, []);
});

test('matches a favorite director case-insensitively', () => {
  const result = calculate(
    { director: 'Greta Gerwig', genres: [], rating: 7 },
    { favorites: [{ name: 'greta gerwig', person_type: 'director' }] }
  );

  assert.deepEqual(result.favoriteDirectors, ['greta gerwig']);
  assert.deepEqual(result.favoriteActors, []);
});

test('calculates Personal Fit using the actor weight and quality score', () => {
  const result = calculate(
    { cast: ['Sigourney Weaver'], genres: [], rating: 9 },
    { favorites: [{ name: 'Sigourney Weaver', person_type: 'actor' }] }
  );

  assert.equal(result.value, 19);
});

test('excludes animation movies from Personal Fit', () => {
  assert.equal(calculate({ genres: [{ id: 16 }], rating: 10 }), null);
});

test('explains favorite actor and director matches', () => {
  const result = calculate(
    {
      cast: ['Sigourney Weaver'],
      director: 'Ridley Scott',
      genres: [],
      rating: 7
    },
    {
      favorites: [
        { name: 'Sigourney Weaver', person_type: 'actor' },
        { name: 'Ridley Scott', person_type: 'director' }
      ]
    }
  );

  assert.ok(result.reasons.includes('Favori oyuncu: Sigourney Weaver'));
  assert.ok(result.reasons.includes('Favori yönetmen: Ridley Scott'));
});
