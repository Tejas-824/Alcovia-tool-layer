const listStudents = require('./listStudents');
const getRoadmap = require('./getRoadmap');
const listSessions = require('./listSessions');
const getProgress = require('./getProgress');
const searchFaqs = require('./searchFaqs');
const rescheduleSession = require('./rescheduleSession');
const escalateToCoach = require('./escalateToCoach');
const logFeedback = require('./logFeedback');

const list = [
  listStudents,
  getRoadmap,
  listSessions,
  getProgress,
  searchFaqs,
  rescheduleSession,
  escalateToCoach,
  logFeedback,
];

// Look up a tool by its name. A Map is safe against names like "constructor".
const byName = new Map(list.map((tool) => [tool.name, tool]));

// What GET /tools shows. The schema is given under two common key names.
const describeAll = () =>
  list.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    input_schema: t.inputSchema,
  }));

module.exports = { byName, describeAll };