// Реальные 5 предметов, преподаватели и повторяющееся расписание из du.narxoz.kz

export const SUBJECTS = [
  {
    id: 'linalg',
    code: 'MATH1001-KAZ-4',
    name: 'Линейная алгебра',
    short: 'Линейная алгебра',
    emoji: '📐',
    color: '#C8102E',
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
    emoji: '∫',
    color: '#D9480F',
    teachers: [
      { id: 't-calc-1', name: 'Сериков Б.Т.', role: 'Лектор', room: 'Главный корпус, 215' },
      { id: 't-calc-2', name: 'Нурпеисова Г.М.', role: 'Практик', room: 'Главный корпус, 210 / 118' },
    ],
  },
  {
    id: 'algo',
    code: 'CSS1001-KAZ-3',
    name: 'Алгоритмизация и программирование',
    short: 'Алгоритмизация',
    emoji: '💻',
    color: '#1D4ED8',
    teachers: [
      { id: 't-algo-1', name: 'Касымов Д.Е.', role: 'Лектор / Лабораторные', room: 'Главный корпус, 511' },
      { id: 't-algo-2', name: 'Исмаилов Р.А.', role: 'Ассистент', room: 'Главный корпус, 511' },
    ],
  },
  {
    id: 'ethics',
    code: 'GED1111-RUS-5',
    name: 'Этические принципы и письмо',
    short: 'Этика и письмо',
    emoji: '✍️',
    color: '#7C3AED',
    teachers: [
      { id: 't-ethics-1', name: 'Смирнова Е.В.', role: 'Лектор / Семинары', room: 'Главный корпус, 311' },
      { id: 't-ethics-2', name: 'Тулегенова М.С.', role: 'Семинарист', room: 'Главный корпус, 314' },
    ],
  },
  {
    id: 'english',
    code: 'ENL1010-ENG-4',
    name: 'Иностранный язык',
    short: 'Иностранный язык',
    emoji: '🌍',
    color: '#0D9488',
    teachers: [
      { id: 't-eng-1', name: 'Алимова Д.К.', role: 'Преподаватель', room: 'Главный корпус, 330 / 211' },
      { id: 't-eng-2', name: 'Байжанова А.Р.', role: 'Преподаватель', room: 'Главный корпус, 316' },
    ],
  },
];

export const DAYS = [
  { id: 1, short: 'Пн', name: 'Понедельник' },
  { id: 2, short: 'Вт', name: 'Вторник' },
  { id: 3, short: 'Ср', name: 'Среда' },
  { id: 4, short: 'Чт', name: 'Четверг' },
  { id: 5, short: 'Пт', name: 'Пятница' },
  { id: 6, short: 'Сб', name: 'Суббота' },
];

// Точное расписание со скрина du.narxoz.kz (пары по 75 минут)
export const DEFAULT_SCHEDULE = [
  // Понедельник
  { id: 'l-mon-1', day: 1, start: '11:00', end: '12:15', subjectId: 'ethics', room: '311', building: 'Главный учебный корпус', teacherId: 't-ethics-1', type: 'Лекция', canceled: false },
  { id: 'l-mon-2', day: 1, start: '14:00', end: '15:15', subjectId: 'english', room: '330', building: 'Главный учебный корпус', teacherId: 't-eng-1', type: 'Практика', canceled: false },
  { id: 'l-mon-3', day: 1, start: '15:30', end: '16:45', subjectId: 'english', room: '330', building: 'Главный учебный корпус', teacherId: 't-eng-1', type: 'Практика', canceled: false },

  // Вторник
  { id: 'l-tue-1', day: 2, start: '08:00', end: '09:15', subjectId: 'calc1', room: '215', building: 'Главный учебный корпус', teacherId: 't-calc-1', type: 'Лекция', canceled: false },
  { id: 'l-tue-2', day: 2, start: '09:30', end: '10:45', subjectId: 'calc1', room: '210', building: 'Главный учебный корпус', teacherId: 't-calc-2', type: 'Практика', canceled: false },

  // Среда
  { id: 'l-wed-1', day: 3, start: '08:00', end: '09:15', subjectId: 'linalg', room: '104', building: 'Главный учебный корпус', teacherId: 't-mekebaev', type: 'Лекция', canceled: false },
  { id: 'l-wed-2', day: 3, start: '09:30', end: '10:45', subjectId: 'linalg', room: '104', building: 'Главный учебный корпус', teacherId: 't-mekebaev', type: 'Практика', canceled: false },

  // Четверг
  { id: 'l-thu-1', day: 4, start: '11:00', end: '12:15', subjectId: 'algo', room: '511', building: 'Главный учебный корпус', teacherId: 't-algo-1', type: 'Лекция', canceled: false },
  { id: 'l-thu-2', day: 4, start: '12:30', end: '13:45', subjectId: 'algo', room: '511', building: 'Главный учебный корпус', teacherId: 't-algo-1', type: 'Практика', canceled: false },
  { id: 'l-thu-3', day: 4, start: '14:00', end: '15:15', subjectId: 'english', room: '211', building: 'Главный учебный корпус', teacherId: 't-eng-1', type: 'Практика', canceled: false },
  { id: 'l-thu-4', day: 4, start: '15:30', end: '16:45', subjectId: 'english', room: '316', building: 'Главный учебный корпус', teacherId: 't-eng-2', type: 'Практика', canceled: false },

  // Пятница
  { id: 'l-fri-1', day: 5, start: '08:00', end: '09:15', subjectId: 'linalg', room: '324', building: 'Главный учебный корпус', teacherId: 't-mekebaev', type: 'Практика', canceled: false },
  { id: 'l-fri-2', day: 5, start: '11:00', end: '12:15', subjectId: 'calc1', room: '118', building: 'Главный учебный корпус', teacherId: 't-calc-2', type: 'Практика', canceled: false },

  // Суббота
  { id: 'l-sat-1', day: 6, start: '09:30', end: '10:45', subjectId: 'algo', room: '511', building: 'Главный учебный корпус', teacherId: 't-algo-1', type: 'Лабораторная', canceled: false },
];

export const DEFAULT_REVIEWS = [
  { id: 'rev-1', teacherId: 't-mekebaev', rating: 5, text: 'Объясняет чётко и по делу, на квизах важно расписывать решение по шагам — только ответ не засчитает.', authorLogin: 'aigerim', createdAt: Date.now() - 86400000 * 5 },
  { id: 'rev-2', teacherId: 't-algo-1', rating: 5, text: 'Любит чистый код и понимание логики. Если сдаёшь лабу вовремя, почти всегда ставит максимум.', authorLogin: 'daniyar', createdAt: Date.now() - 86400000 * 3 },
  { id: 'rev-3', teacherId: 't-ethics-1', rating: 4, text: 'Строго следит за структурой эссе и цитированием, но на семинарах интересно и спокойно.', authorLogin: 'amina', createdAt: Date.now() - 86400000 * 2 },
];

export const DEFAULT_TASKS = [
  { id: 'hw-1', subjectId: 'linalg', title: 'Kuis 10–12: Координаты, прямая и плоскость', note: 'Повторить формулы поворота осей, обратную матрицу 2×2 и определитель 3×3', due: '2026-11-27', shared: true, author: 'erasyl' },
  { id: 'hw-2', subjectId: 'algo', title: 'Лабораторная: массивы и сортировка', note: 'Реализовать сортировку пузырьком и вставками + подсчёт сравнений', due: '2026-11-28', shared: true, author: 'erasyl' },
  { id: 'hw-3', subjectId: 'calc1', title: 'Практика: производные сложных функций', note: 'Решить 10 задач из методички, выучить таблицу производных', due: '2026-11-30', shared: true, author: 'erasyl' },
];
