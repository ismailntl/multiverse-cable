import { SAFETY_SUFFIX } from './moderation.js';

// ---------------------------------------------------------------------------
// "Archival" prompts for the Real-or-AI game.
//
// The channel's normal genres ask for absurd comedy, which is the first thing
// a player spots. Game clips need the opposite: boring, ordinary scenes that
// look like they came out of the same collections as our real clips
// (lib/freefeed.js: Prelinger, home movies, educational films, public-affairs
// TV, Computer Chronicles). Each LOOK below copies one of those sources; the
// subjects are deliberately mundane.
//
// Rule for this file: fake archival footage must never be usable as fake
// history. So no real events, dates, places, landmarks, famous people, news
// or politics. Anonymous everyday scenes only, and every clip is revealed as
// AI in the game and labelled as AI wherever it is posted.
// ---------------------------------------------------------------------------

export const LOOKS = [
  {
    key: 'bw-educational',
    source: 'educationalfilms / prelinger',
    style:
      'Black-and-white 16mm educational film from the late 1940s. Soft focus, ' +
      'high-contrast grey tones, slight gate weave and flicker, dust specks. ' +
      'Locked-off tripod camera at eye level, plain institutional framing.',
    subjects: [
      'adults in suits and dresses sitting in rows in a plain lecture hall, listening and taking notes',
      'a man in a white shirt and tie demonstrating how to use a desk telephone',
      'a row of adult office workers typing at typewriters in a large bright office',
      'two men in overalls inspecting a machine on a factory floor',
      'a woman in an apron showing how to store vegetables in a kitchen cupboard',
      'a farmer leading a horse-drawn plough across a flat field',
    ],
  },
  {
    key: 'home-movie',
    source: 'home_movies',
    style:
      'Silent 8mm colour home movie from the early 1960s, faded warm Kodachrome ' +
      'colours, handheld and a little shaky, slightly overexposed sky, the ' +
      'camera pans too fast and refocuses. Shot by an amateur.',
    subjects: [
      'middle-aged adults at a backyard barbecue, one waves at the camera and looks away',
      'two adults in sun hats walking along a pebbly lake shore',
      'a couple in their forties standing beside a parked station wagon on a country road',
      'adults sitting on folding chairs on a lawn, chatting, one raises a glass',
      'a man in a cardigan mowing a suburban front lawn',
      'an older woman feeding ducks at a pond',
    ],
  },
  {
    key: 'industrial-70s',
    source: 'prelinger (industrial and training films)',
    style:
      '1970s 16mm industrial training film, muted brown and olive colour, ' +
      'flat fluorescent lighting, slightly soft lens, steady but unglamorous ' +
      'camera work, ordinary workplace.',
    subjects: [
      'a worker in a hard hat driving a forklift between warehouse shelves',
      'adult employees in a break room pouring coffee and talking',
      'a technician in a short-sleeved shirt adjusting dials on a control panel',
      'a road crew laying asphalt on an empty two-lane road',
      'a woman at a reception desk answering a phone and writing a note',
      'workers on a bottling line watching glass bottles move along a conveyor',
    ],
  },
  {
    key: 'computer-show-80s',
    source: 'computerchronicles',
    style:
      'Mid-1980s public television studio show recorded on videotape, flat ' +
      'even studio lighting, slightly bleeding colours, soft standard-definition ' +
      'image, plain set with a beige desk, static medium-wide camera.',
    subjects: [
      'two adult hosts in sport coats sitting at a desk with a beige personal computer, one types while the other watches',
      'a guest in glasses pointing at a green-text monitor while explaining something calmly',
      'a close shot of hands typing on a chunky beige keyboard next to a floppy disk drive',
      'a host standing beside a dot-matrix printer as paper feeds out',
    ],
  },
  {
    key: 'local-tv-80s',
    source: 'newsandpublicaffairs',
    style:
      'Late-1980s local television B-roll recorded on videotape, slightly ' +
      'washed-out colour, soft detail, natural daylight, steady shoulder-mounted ' +
      'camera, ordinary unremarkable location with no signs or text.',
    subjects: [
      'light traffic on a wet suburban street on an overcast day',
      'adults walking past the front of a plain brick municipal building',
      'a quiet parking lot with a few parked sedans and a man walking to his car',
      'rain falling on a small-town main street with no readable signs',
      'a slow pan across a calm river with trees on the far bank',
    ],
  },
  {
    key: 'public-meeting',
    source: 'newsandpublicaffairs (public-access meetings)',
    style:
      'Public-access cable recording of a local meeting from the 1990s, fixed ' +
      'wall-mounted camera high in the corner, flat overhead lighting, soft ' +
      'low-resolution video, slow mechanical zoom.',
    subjects: [
      'adults seated behind a long wooden dais with microphones, one reading from papers',
      'a woman at a podium speaking to a small seated audience in a plain hall',
      'a few adults in folding chairs in a community room, one raises a hand',
    ],
  },
  {
    key: 'nature-film',
    source: 'academic_films / educationalfilms (nature)',
    style:
      '1960s 16mm nature documentary footage, natural daylight, faded colour, ' +
      'telephoto lens on a tripod, patient observational camera, no people.',
    subjects: [
      'a grey heron standing still in shallow water then stepping forward',
      'wind moving through tall grass on a hillside',
      'a deer grazing at the edge of a forest clearing and lifting its head',
      'clouds drifting over a low mountain ridge',
      'a slow river flowing over smooth stones',
      'a beaver swimming across a still pond',
    ],
  },
  {
    key: 'camcorder-90s',
    source: 'home_movies (video era)',
    style:
      'Mid-1990s consumer camcorder video, soft detail, slightly oversaturated ' +
      'colour, auto-exposure pumping, handheld with small shakes, the casual ' +
      'framing of a family holiday tape.',
    subjects: [
      'adults sitting on a small pontoon boat on a lake, one looks at the camera and squints',
      'a slow walk around a rented cabin living room with wood panelling',
      'an adult man flipping burgers on a charcoal grill on a patio',
      'two adults playing cards at a kitchen table, one laughs quietly',
      'the view out of a car window driving past farmland',
    ],
  },
];

// What separates real archive footage from generated footage, written as
// direction. These are the tells seen when comparing the two side by side.
const PLAY_IT_STRAIGHT =
  ' Played completely straight: ordinary and unremarkable, nothing funny, ' +
  'surreal or impossible happens. The adults have plain everyday faces and ' +
  'ordinary bodies, not models or actors, and move naturally and a little ' +
  'awkwardly. Utilitarian camera work: subject slightly off-centre, deep ' +
  'focus, flat practical lighting. No cinematic shallow depth of field, no ' +
  'lens flares, no dramatic lighting, no slow motion. No text, captions, ' +
  'signs, logos or readable writing anywhere. No real events, real places, ' +
  'landmarks, news or politics. Natural ambient sound only, no music.';

function pick(arr, rand) {
  return arr[Math.floor(rand() * arr.length)];
}

/**
 * Build one archival prompt. Returns { look, subject, prompt }.
 * `lookKey` pins a look; otherwise one is chosen at random.
 */
export function archivalPrompt({ lookKey = null, rand = Math.random } = {}) {
  const look = (lookKey && LOOKS.find((l) => l.key === lookKey)) || pick(LOOKS, rand);
  const subject = pick(look.subjects, rand);
  const prompt = `${look.style} The shot shows ${subject}.${PLAY_IT_STRAIGHT}${SAFETY_SUFFIX}`;
  return { look: look.key, subject, prompt };
}

/**
 * A balanced batch: cycles through the looks so every source is covered,
 * with no subject repeated until a look runs out of them.
 */
export function archivalBatch(n, rand = Math.random) {
  const out = [];
  const used = new Map(LOOKS.map((l) => [l.key, new Set()]));
  for (let i = 0; i < n; i += 1) {
    const look = LOOKS[i % LOOKS.length];
    const seen = used.get(look.key);
    if (seen.size === look.subjects.length) seen.clear();
    const fresh = look.subjects.filter((s) => !seen.has(s));
    const subject = pick(fresh, rand);
    seen.add(subject);
    out.push({
      look: look.key,
      subject,
      prompt: `${look.style} The shot shows ${subject}.${PLAY_IT_STRAIGHT}${SAFETY_SUFFIX}`,
    });
  }
  return out;
}
