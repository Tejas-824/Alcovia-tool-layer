const store = require('../data/store');
const v = require('../core/validate');
const { canSeeFaq } = require('../core/access');
const { needsClarification } = require('../core/errors');

// Words that carry no meaning for matching
const STOP_WORDS = new Set([
  'a', 'an', 'the', 'is', 'are', 'was', 'were', 'be', 'do', 'does', 'did', 'have', 'has',
  'i', 'my', 'me', 'we', 'our', 'you', 'your', 'it', 'this', 'that', 'there',
  'how', 'what', 'when', 'where', 'which', 'who', 'why', 'much', 'any', 'about',
  'can', 'could', 'should', 'would', 'will', 'get', 'if', 'to', 'of', 'in', 'on', 'for',
  'and', 'or', 'at', 'by', 'with', 'from',
]);

// Tiny list of words that mean the same thing in our FAQs
const SYNONYMS = { holiday: 'break', vacation: 'break' };

// Cut simple endings so "rescheduled" and "reschedule" match
function stem(word) {
  let w = word;
  if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return SYNONYMS[w] || w;
}

function words(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !STOP_WORDS.has(w))
    .map(stem);
}

// When two entries have the same question, only the newest one is true.
// (F002 vs F017 and F003 vs F018 disagree with each other.)
function newestOnly(faqs) {
  const byQuestion = new Map();
  for (const faq of faqs) {
    const key = faq.question.trim().toLowerCase();
    const current = byQuestion.get(key);
    if (!current || faq.updated_at > current.updated_at) byQuestion.set(key, faq);
  }
  return [...byQuestion.values()];
}

module.exports = {
  name: 'search_faqs',
  description:
    'Search the Alcovia programme FAQs. Use for general programme questions: reschedule rules, refunds, session length, workshops, payments, pausing, support hours. ' +
    'Do NOT use it for one student\'s own data (their sessions, roadmap or progress); use the other tools for that. ' +
    'Pass a short keyword query of 2 to 5 words, such as "refund policy" or "winter break". Long questions match worse. ' +
    'Results are best match first, and each has an updated_at date. Answer from the first result and mention the date if the rule could have changed. ' +
    'Only the newest version of a policy is returned, and results depend on who is calling. ' +
    'An empty results list means no FAQ covers the question. Say so, do not answer from memory, and offer escalate_to_coach for a human answer. ' +
    'Returns needs_clarification if the query has no searchable words; ask the user what they want to know.',
  inputSchema: {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: 'Short keywords describing what the user wants to know, such as "mentor session length".',
      },
    },
    required: ['query'],
    additionalProperties: false,
  },

  run(caller, args) {
    const query = v.text(args, 'query', { max: 300 });
    const queryWords = [...new Set(words(query))];
    if (queryWords.length === 0) {
      throw needsClarification('The query has no searchable words. Ask the user what they want to know.');
    }

    // Only entries this caller may see, and only the newest of any pair
    const visible = newestOnly(store.allFaqs().filter((f) => canSeeFaq(caller, f)));
    const index = visible.map((faq) => ({
      faq,
      q: new Set(words(faq.question)),
      a: new Set(words(faq.answer)),
    }));

    // Rare words count more than common ones
    const weight = {};
    for (const w of queryWords) {
      const df = index.filter((e) => e.q.has(w) || e.a.has(w)).length;
      weight[w] = Math.log(1 + index.length / Math.max(df, 1));
    }

    // Up to 2 words: all must match. More than 2: at least half.
    const needed = queryWords.length <= 2 ? queryWords.length : Math.ceil(queryWords.length / 2);

    const scored = [];
    for (const entry of index) {
      let matched = 0;
      let score = 0;
      for (const w of queryWords) {
        if (entry.q.has(w)) {
          matched += 1;
          score += 3 * weight[w]; // a match in the question counts triple
        } else if (entry.a.has(w)) {
          matched += 1;
          score += weight[w];
        }
      }
      if (matched >= needed) scored.push({ faq: entry.faq, score });
    }

    scored.sort(
      (x, y) =>
        y.score - x.score ||
        y.faq.updated_at.localeCompare(x.faq.updated_at) ||
        x.faq.faq_id.localeCompare(y.faq.faq_id)
    );

    const results = scored.slice(0, 5).map(({ faq }) => ({
      faq_id: faq.faq_id,
      question: faq.question,
      answer: faq.answer,
      updated_at: faq.updated_at,
    }));

    return { results };
  },
};