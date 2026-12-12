// Базовый каталог дисциплин и преподавателей Narxoz University (полностью обезличенный — без личного расписания)

export const SUBJECTS = [
  {
    id: 'linalg',
    code: 'MATH1001',
    name: 'Линейная алгебра',
    short: 'Линал',
    icon: 'grid',
    color: '#D41333',
    credits: 5,
    maxAbsences: 6,
    isCode: false,
    teachers: [],
  },
  {
    id: 'calc1',
    code: 'MATH1002',
    name: 'Математический анализ I',
    short: 'Матан I',
    icon: 'sigma',
    color: '#EA580C',
    credits: 5,
    maxAbsences: 6,
    isCode: false,
    teachers: [],
  },
  {
    id: 'algo',
    code: 'CSS1001',
    name: 'Алгоритмизация и программирование',
    short: 'АиП',
    icon: 'code',
    color: '#2563EB',
    credits: 5,
    maxAbsences: 6,
    isCode: true,
    teachers: [],
  },
  {
    id: 'ethics',
    code: 'GED1111',
    name: 'Этические принципы и письмо',
    short: 'Этика',
    icon: 'feather',
    color: '#7C3AED',
    credits: 5,
    maxAbsences: 4,
    isCode: false,
    teachers: [],
  },
  {
    id: 'english',
    code: 'ENL1010',
    name: 'Иностранный язык',
    short: 'English',
    icon: 'globe',
    color: '#0D9488',
    credits: 5,
    maxAbsences: 8,
    isCode: false,
    teachers: [],
  },
];

// Преподаватели Narxoz (имя + предмет, без ролей «лектор/практик»)
export const CATALOG_TEACHERS = [
  // Математический анализ II (MATH1004)
  { id: 't-makulova', subjectId: 'math1004', subjectName: 'Математический анализ II', name: 'Макулова Айымжан Тулегеновна' },
  { id: 't-mukhametzhanova', subjectId: 'math1004', subjectName: 'Математический анализ II', name: 'Мухаметжанова Жадыра Сайлаубековна' },

  // Иностранный язык (ENL1010)
  { id: 't-morugova', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Моругова Елена Александровна' },
  { id: 't-zhumagulova', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Жумагулова Аида Ауезбековна' },
  { id: 't-murzakulova', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Мурзакулова Алтынай Нурланкызы' },
  { id: 't-nasyrova', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Насырова Раушан Медхатовна' },
  { id: 't-abzalbekkyzy', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Абзалбекқызы Айгерім' },
  { id: 't-zhorobekova', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Жоробекова Динара Замировна' },
  { id: 't-dzhunisbaeva', subjectId: 'english', subjectName: 'Иностранный язык', name: 'Джунисбаева Сымбат Айбаровна' },

  // Объектно-ориентированное программирование (CSS1002)
  { id: 't-bekarystankyzy', subjectId: 'css1002', subjectName: 'Объектно-ориентированное программирование', name: 'Бекарыстанқызы Ақбаян' },
  { id: 't-eslamgaliev', subjectId: 'css1002', subjectName: 'Объектно-ориентированное программирование', name: 'Есламгалиев Тимур Нурланулы' },
  { id: 't-ordabekov', subjectId: 'css1002', subjectName: 'Объектно-ориентированное программирование', name: 'Ордабеков Азамат Еркінұлы' },
  { id: 't-zhumazhanov', subjectId: 'css1002', subjectName: 'Объектно-ориентированное программирование', name: 'Жумажанов Багашар Жумажанулы' },
  { id: 't-medetov-oop', subjectId: 'css1002', subjectName: 'Объектно-ориентированное программирование', name: 'Медетов Ерсултан Есенбекович' },

  // Дискретная математика (MATH1003)
  { id: 't-sartaev', subjectId: 'math1003', subjectName: 'Дискретная математика', name: 'Сартаев Бауыржан Каирбекович' },
  { id: 't-uandykova', subjectId: 'math1003', subjectName: 'Дискретная математика', name: 'Уандыкова Мафура Кусмановна' },
  { id: 't-mananov-dm', subjectId: 'math1003', subjectName: 'Дискретная математика', name: 'Мананов Бекен Бактыбекович' },
  { id: 't-imataeva', subjectId: 'math1003', subjectName: 'Дискретная математика', name: 'Иматаева Әлия Ерсайынқызы' },
  { id: 't-meirmanova', subjectId: 'math1003', subjectName: 'Дискретная математика', name: 'Меирманова Улжан Бахытжановна' },
  { id: 't-mekebaeva-dm', subjectId: 'math1003', subjectName: 'Дискретная математика', name: 'Мекебаева Жанат Аблузқызы' },

  // ИКТ (ICT1214)
  { id: 't-mirkasimova', subjectId: 'ict1214', subjectName: 'Информационно-коммуникационные технологии', name: 'Миркасимова Толкын Шабденбековна' },
  { id: 't-akanova', subjectId: 'ict1214', subjectName: 'Информационно-коммуникационные технологии', name: 'Аканова Жадыра Жанабаевна' },
  { id: 't-zhiger', subjectId: 'ict1214', subjectName: 'Информационно-коммуникационные технологии', name: 'Жігер Алия Жігерқызы' },
  { id: 't-batyrkhan', subjectId: 'ict1214', subjectName: 'Информационно-коммуникационные технологии', name: 'Батырхан Серік Кермақынұлы' },

  // Базовые осенние дисциплины
  { id: 't-mekebaeva', subjectId: 'linalg', subjectName: 'Линейная алгебра', name: 'Мекебаева Жанат Аблузқызы' },
  { id: 't-mananov', subjectId: 'calc1', subjectName: 'Математический анализ I', name: 'Мананов Бекен Бактыбекович' },
  { id: 't-medetov', subjectId: 'algo', subjectName: 'Алгоритмизация и программирование', name: 'Медетов Ерсултан Есенбекович' },
  { id: 't-aitbaeva', subjectId: 'ethics', subjectName: 'Этические принципы и письмо', name: 'Айтбаева Айгулим Борангалиевна' },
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

// Полностью чистое начальное расписание и задачи — заполняются из DU/Canvas студента
export const DEFAULT_SCHEDULE = [];
export const DEFAULT_REVIEWS = [];
export const DEFAULT_TASKS = [];
