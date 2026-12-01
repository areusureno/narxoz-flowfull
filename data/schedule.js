// Предметы, преподаватели, расписание и стартовые данные Narxoz Flow 2.0 (специальность IT · Narxoz)

export const SUBJECTS = [
  {
    id: 'linalg',
    code: 'MATH1001-KAZ-4',
    name: 'Линейная алгебра',
    short: 'Линал',
    icon: 'grid',
    color: '#C8102E',
    credits: 5,
    maxAbsences: 6,
    isCode: false,
    teachers: [
      { id: 't-mekebaev', name: 'Мекебаев Н.О.', role: 'Лектор / Практик', room: 'Главный корпус, 104 / 324' },
      { id: 't-linalg-2', name: 'Ахметова А.К.', role: 'Практик', room: 'Главный корпус, 212' },
    ],
  },
  {
    id: 'calc1',
    code: 'MATH1002-KAZ-5',
    name: 'Математический анализ 1',
    short: 'Матан 1',
    icon: 'sigma',
    color: '#EA580C',
    credits: 5,
    maxAbsences: 6,
    isCode: false,
    teachers: [
      { id: 't-calc-1', name: 'Сериков Б.Т.', role: 'Лектор', room: 'Главный корпус, 215' },
      { id: 't-calc-2', name: 'Нурпеисова Г.М.', role: 'Практик', room: 'Главный корпус, 210 / 118' },
    ],
  },
  {
    id: 'algo',
    code: 'CSS1001-KAZ-3',
    name: 'Алгоритмизация и программирование',
    short: 'Java / Алго',
    icon: 'code',
    color: '#2563EB',
    credits: 5,
    maxAbsences: 6,
    isCode: true,
    teachers: [
      { id: 't-algo-1', name: 'Касымов Д.Е.', role: 'Лектор / Лабораторные', room: 'Главный корпус, 511' },
      { id: 't-algo-2', name: 'Исмаилов Р.А.', role: 'Ассистент', room: 'Главный корпус, 511' },
    ],
  },
  {
    id: 'ethics',
    code: 'GED1111-RUS-5',
    name: 'Этические принципы и письмо',
    short: 'Этика',
    icon: 'feather',
    color: '#7C3AED',
    credits: 5,
    maxAbsences: 4,
    isCode: false,
    teachers: [
      { id: 't-ethics-1', name: 'Смирнова Е.В.', role: 'Лектор / Семинары', room: 'Главный корпус, 311' },
      { id: 't-ethics-2', name: 'Тулегенова М.С.', role: 'Семинарист', room: 'Главный корпус, 314' },
    ],
  },
  {
    id: 'english',
    code: 'ENL1010-ENG-4',
    name: 'Иностранный язык',
    short: 'English',
    icon: 'globe',
    color: '#0D9488',
    credits: 5,
    maxAbsences: 8,
    isCode: false,
    teachers: [
      { id: 't-eng-1', name: 'Алимова Д.К.', role: 'Преподаватель', room: 'Главный корпус, 330 / 211' },
      { id: 't-eng-2', name: 'Байжанова А.Р.', role: 'Преподаватель', room: 'Главный корпус, 316' },
    ],
  },
];

export const DAYS = [
  { id: 1, short: 'Пн', name: 'Понедельник', kz: 'Дс', en: 'Mon' },
  { id: 2, short: 'Вт', name: 'Вторник', kz: 'Сс', en: 'Tue' },
  { id: 3, short: 'Ср', name: 'Среда', kz: 'Ср', en: 'Wed' },
  { id: 4, short: 'Чт', name: 'Четверг', kz: 'Бс', en: 'Thu' },
  { id: 5, short: 'Пт', name: 'Пятница', kz: 'Жм', en: 'Fri' },
  { id: 6, short: 'Сб', name: 'Суббота', kz: 'Сб', en: 'Sat' },
];

export const REVIEW_TAGS = [
  'Чётко объясняет',
  'Важна посещаемость',
  'Спрашивает по слайдам',
  'Щедрый на баллы',
  'Сложный финал',
  'Строгий к дедлайнам',
  'Даёт пересдать',
  'Классный вайб',
  'Много практики',
  'Нужно расписывать шаги',
];

// Базовое расписание (du.narxoz.kz, пары по 75 минут)
export const DEFAULT_SCHEDULE = [
  { id: 'l-mon-1', day: 1, start: '11:00', end: '12:15', subjectId: 'ethics', room: '311', building: 'Главный корпус', teacherId: 't-ethics-1', type: 'Лекция', canceled: false },
  { id: 'l-mon-2', day: 1, start: '14:00', end: '15:15', subjectId: 'english', room: '330', building: 'Главный корпус', teacherId: 't-eng-1', type: 'Практика', canceled: false },
  { id: 'l-mon-3', day: 1, start: '15:30', end: '16:45', subjectId: 'english', room: '330', building: 'Главный корпус', teacherId: 't-eng-1', type: 'Практика', canceled: false },

  { id: 'l-tue-1', day: 2, start: '08:00', end: '09:15', subjectId: 'calc1', room: '215', building: 'Главный корпус', teacherId: 't-calc-1', type: 'Лекция', canceled: false },
  { id: 'l-tue-2', day: 2, start: '09:30', end: '10:45', subjectId: 'calc1', room: '210', building: 'Главный корпус', teacherId: 't-calc-2', type: 'Практика', canceled: false },

  { id: 'l-wed-1', day: 3, start: '08:00', end: '09:15', subjectId: 'linalg', room: '104', building: 'Главный корпус', teacherId: 't-mekebaev', type: 'Лекция', canceled: false },
  { id: 'l-wed-2', day: 3, start: '09:30', end: '10:45', subjectId: 'linalg', room: '104', building: 'Главный корпус', teacherId: 't-mekebaev', type: 'Практика', canceled: false },

  { id: 'l-thu-1', day: 4, start: '11:00', end: '12:15', subjectId: 'algo', room: '511', building: 'Главный корпус', teacherId: 't-algo-1', type: 'Лекция', canceled: false },
  { id: 'l-thu-2', day: 4, start: '12:30', end: '13:45', subjectId: 'algo', room: '511', building: 'Главный корпус', teacherId: 't-algo-1', type: 'Практика', canceled: false },
  { id: 'l-thu-3', day: 4, start: '14:00', end: '15:15', subjectId: 'english', room: '211', building: 'Главный корпус', teacherId: 't-eng-1', type: 'Практика', canceled: false },
  { id: 'l-thu-4', day: 4, start: '15:30', end: '16:45', subjectId: 'english', room: '316', building: 'Главный корпус', teacherId: 't-eng-2', type: 'Практика', canceled: false },

  { id: 'l-fri-1', day: 5, start: '08:00', end: '09:15', subjectId: 'linalg', room: '324', building: 'Главный корпус', teacherId: 't-mekebaev', type: 'Практика', canceled: false },
  { id: 'l-fri-2', day: 5, start: '11:00', end: '12:15', subjectId: 'calc1', room: '118', building: 'Главный корпус', teacherId: 't-calc-2', type: 'Практика', canceled: false },

  { id: 'l-sat-1', day: 6, start: '09:30', end: '10:45', subjectId: 'algo', room: '511', building: 'Главный корпус', teacherId: 't-algo-1', type: 'Лабораторная', canceled: false },
];

// Стартовые анонимные отзывы (без привязки к логинам!)
export const DEFAULT_REVIEWS = [
  {
    id: 'rev-1',
    teacherId: 't-mekebaev',
    rating: 5,
    clarity: 5,
    difficulty: 3,
    fairness: 5,
    wouldTakeAgain: true,
    tags: ['Чётко объясняет', 'Нужно расписывать шаги'],
    text: 'Объясняет чётко и по делу, на квизах важно расписывать решение по шагам — только ответ не засчитает. На консультациях реально помогает.',
    helpfulCount: 14,
    createdAt: Date.now() - 86400000 * 6,
  },
  {
    id: 'rev-2',
    teacherId: 't-algo-1',
    rating: 5,
    clarity: 5,
    difficulty: 3,
    fairness: 5,
    wouldTakeAgain: true,
    tags: ['Много практики', 'Щедрый на баллы', 'Классный вайб'],
    text: 'Любит чистый код и понимание логики. Если сдаёшь лабу вовремя и можешь объяснить, как работает цикл, почти всегда ставит максимум.',
    helpfulCount: 11,
    createdAt: Date.now() - 86400000 * 4,
  },
  {
    id: 'rev-3',
    teacherId: 't-ethics-1',
    rating: 4,
    clarity: 4,
    difficulty: 3,
    fairness: 4,
    wouldTakeAgain: true,
    tags: ['Строгий к дедлайнам', 'Классный вайб'],
    text: 'Строго следит за структурой эссе и цитированием APA, но на семинарах реально интересно и спокойно обсуждать кейсы.',
    helpfulCount: 7,
    createdAt: Date.now() - 86400000 * 3,
  },
  {
    id: 'rev-4',
    teacherId: 't-calc-1',
    rating: 4,
    clarity: 4,
    difficulty: 4,
    fairness: 4,
    wouldTakeAgain: true,
    tags: ['Сложный финал', 'Важна посещаемость'],
    text: 'Лекции сильные, но темп быстрый. Обязательно прорешивай типовые задачи перед РК2 — на экзамене даёт похожие с подвохом на область определения.',
    helpfulCount: 9,
    createdAt: Date.now() - 86400000 * 2,
  },
  {
    id: 'rev-5',
    teacherId: 't-eng-1',
    rating: 5,
    clarity: 5,
    difficulty: 2,
    fairness: 5,
    wouldTakeAgain: true,
    tags: ['Классный вайб', 'Даёт пересдать'],
    text: 'Очень комфортная атмосфера, реально прокачивает speaking и грамматику B1 без лишней зубрёжки. Главный плюс — всегда даёт фидбэк по эссе.',
    helpfulCount: 6,
    createdAt: Date.now() - 86400000 * 1,
  },
];

export const DEFAULT_TASKS = [
  { id: 'hw-1', subjectId: 'linalg', title: 'Kuis 10–12: Координаты, прямая и плоскость', note: 'Повторить формулы поворота осей, обратную матрицу 2×2 и определитель 3×3', due: '2026-12-04', priority: 'high', shared: true },
  { id: 'hw-2', subjectId: 'algo', title: 'Лабораторная: массивы и сортировка (Java)', note: 'Реализовать сортировку пузырьком и вставками + подсчёт сравнений', due: '2026-12-05', priority: 'med', shared: true },
  { id: 'hw-3', subjectId: 'calc1', title: 'Практика: производные сложных функций', note: 'Решить 10 задач из методички, повторить таблицу производных', due: '2026-12-07', priority: 'med', shared: true },
];
