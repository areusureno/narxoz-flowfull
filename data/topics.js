// Сводный экспорт всех учебных тем по 5 предметам Narxoz
import linalg from './topics/linalg.js';
import calc1 from './topics/calc1.js';
import algo from './topics/algo.js';
import english from './topics/english.js';
import ethics from './topics/ethics.js';

export const DEFAULT_TOPICS = [
  ...linalg,
  ...calc1,
  ...algo,
  ...english,
  ...ethics,
];
