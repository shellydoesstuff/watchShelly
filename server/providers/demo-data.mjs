const adjectives = ['Amber', 'Autumn', 'Blue', 'Broken', 'Clever', 'Crimson', 'Distant', 'Electric', 'Forgotten', 'Golden', 'Hidden', 'Last', 'Little', 'Midnight', 'Painted', 'Quiet', 'Silver', 'Summer', 'Wild', 'Winter'];
const nouns = ['Archive', 'Bay', 'City', 'Garden', 'Harbor', 'Horizon', 'Island', 'Key', 'Lantern', 'Map', 'Meridian', 'Mountain', 'Museum', 'Orchard', 'Passage', 'Radio', 'Road', 'Signal', 'Station', 'Valley', 'Voyage', 'Window', 'Workshop', 'World'];
const genres = ['Action', 'Adventure', 'Animation', 'Comedy', 'Documentary', 'Drama', 'Family', 'Horror', 'Mystery', 'Romance', 'Sci-Fi'];

const makeEpisodes = (season) => Array.from({ length: 6 }, (_, i) => ({ number: i + 1, title: `${['First Light', 'The Long Way', 'Small Signals', 'Open Doors', 'A Different Map', 'After the Rain'][(i + season - 1) % 6]}` }));

/** Fictional fixtures for UI and adapter testing only; no media rights or streams are implied. */
export const demoTitles = Array.from({ length: 80 }, (_, i) => {
  const title = `${adjectives[i % adjectives.length]} ${nouns[Math.floor(i / adjectives.length)]}`;
  const kind = i % 2 === 0 ? 'movie' : 'series';
  const genre = genres[i % genres.length];
  const year = 2002 + (i * 7 % 25);
  return {
    id: `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${year}`,
    title,
    year,
    kind,
    description: kind === 'series'
      ? `A fictional ${genre.toLowerCase()} series about unexpected turns, unlikely allies, and a place with a story of its own.`
      : `A fictional ${genre.toLowerCase()} movie about a surprising journey and the choices that change everything.`,
    genres: [genre, genres[(i + 4) % genres.length]],
    runtimeMinutes: kind === 'movie' ? 84 + (i * 13 % 61) : null,
    seasons: kind === 'series' ? [1, 2, 3].map((number) => ({ number, episodes: makeEpisodes(number) })) : [],
    availability: { status: 'unknown', note: 'Fictional demo metadata only. No provider availability or playback is configured.' }
  };
});
