// Мультиязычность Narxoz Flow 2.0: RU / KZ / EN
const DICT = {
  ru: {
    'nav.today': 'Сегодня',
    'nav.learn': 'Учёба',
    'nav.teachers': 'Преподы',
    'nav.tasks': 'ДЗ',
    'nav.focus': 'Фокус и GPA',
    'nav.focusShort': 'Фокус',
    'greet.morning': 'Доброе утро',
    'greet.day': 'Добрый день',
    'greet.evening': 'Добрый вечер',
    'today.schedule': 'Расписание',
    'today.addLesson': 'Изменить пары',
    'today.upcoming': 'Ближайшие дедлайны',
    'today.allTasks': 'Все задачи',
    'today.noLessons': 'Пар нет — можно выдохнуть',
    'today.noLessonsSub': 'Отличное время закрыть пару карточек или импортировать дедлайны из Canvas.',
    'today.sunday': 'Воскресенье · Выходной',
    'live.now': 'Сейчас идёт',
    'live.next': 'Следующая пара',
    'live.done': 'На сегодня всё',
    'live.doneTitle': 'Пары на сегодня закончились',
    'learn.eyebrow': 'База знаний Narxoz',
    'learn.title': 'Учёба и конспекты',
    'learn.sub': 'Конспекты с формулами, пошаговые задачи, умные карточки (SRS), квизы и AI-помощник.',
    'teachers.eyebrow': 'RateMyNarxoz · 100% анонимно',
    'teachers.title': 'Преподаватели и отзывы',
    'teachers.sub': 'Честные оценки от студентов: понятность, сложность экзамена и реальные советы.',
    'tasks.eyebrow': 'Домашка и Canvas',
    'tasks.title': 'Задачи и дедлайны',
    'focus.eyebrow': 'Продуктивность и оценки',
    'focus.title': 'Фокус, GPA и пропуски',
  },
  kz: {
    'nav.today': 'Бүгін',
    'nav.learn': 'Оқу',
    'nav.teachers': 'Оқытушылар',
    'nav.tasks': 'Тапсырма',
    'nav.focus': 'Фокус & GPA',
    'nav.focusShort': 'Фокус',
    'greet.morning': 'Қайырлы таң',
    'greet.day': 'Қайырлы күн',
    'greet.evening': 'Қайырлы кеш',
    'today.schedule': 'Сабақ кестесі',
    'today.addLesson': 'Кестені баптау',
    'today.upcoming': 'Жақын дедлайндар',
    'today.allTasks': 'Барлық тапсырма',
    'today.noLessons': 'Бүгін сабақ жоқ — демал',
    'today.noLessonsSub': 'Карточкаларды қайталауға немесе Canvas тапсырмаларын қосуға жақсы уақыт.',
    'today.sunday': 'Жексенбі · Демалыс',
    'live.now': 'Қазір өтіп жатыр',
    'live.next': 'Келесі сабақ',
    'live.done': 'Бүгінге бәрі бітті',
    'live.doneTitle': 'Бүгінгі сабақтар аяқталды',
    'learn.eyebrow': 'Narxoz білім базасы',
    'learn.title': 'Оқу және конспектілер',
    'learn.sub': 'Формулалар, қадамдық мысалдар, ақылды карточкалар, квиз және AI-көмекші.',
    'teachers.eyebrow': 'RateMyNarxoz · 100% анонимді',
    'teachers.title': 'Оқытушылар рейтингі',
    'teachers.sub': 'Студенттердің шынайы пікірлері: түсіндіруі, емтихан қиындығы және лайфхактар.',
    'tasks.eyebrow': 'Үй жұмысы және Canvas',
    'tasks.title': 'Тапсырмалар мен дедлайндар',
    'focus.eyebrow': 'Өнімділік және бағалар',
    'focus.title': 'Фокус, GPA және қатысу',
  },
  en: {
    'nav.today': 'Today',
    'nav.learn': 'Study',
    'nav.teachers': 'Profs',
    'nav.tasks': 'Tasks',
    'nav.focus': 'Focus & GPA',
    'nav.focusShort': 'Focus',
    'greet.morning': 'Good morning',
    'greet.day': 'Good afternoon',
    'greet.evening': 'Good evening',
    'today.schedule': 'Schedule',
    'today.addLesson': 'Edit classes',
    'today.upcoming': 'Upcoming deadlines',
    'today.allTasks': 'All tasks',
    'today.noLessons': 'No classes — enjoy your break',
    'today.noLessonsSub': 'Great moment to review SRS flashcards or sync Canvas deadlines.',
    'today.sunday': 'Sunday · Day off',
    'live.now': 'Live now',
    'live.next': 'Up next',
    'live.done': 'All done today',
    'live.doneTitle': 'Classes finished for today',
    'learn.eyebrow': 'Narxoz Knowledge Hub',
    'learn.title': 'Study & Notes',
    'learn.sub': 'Formulas, step-by-step examples, spaced-repetition flashcards, quizzes & AI Copilot.',
    'teachers.eyebrow': 'RateMyNarxoz · 100% Anonymous',
    'teachers.title': 'Professors & Reviews',
    'teachers.sub': 'Honest peer ratings: clarity, exam difficulty, fairness & real tips.',
    'tasks.eyebrow': 'Homework & Canvas',
    'tasks.title': 'Tasks & Deadlines',
    'focus.eyebrow': 'Focus & Academics',
    'focus.title': 'Focus, GPA & Attendance',
  },
};

const LANGS = ['ru', 'kz', 'en'];
let currentLang = (() => {
  try {
    const saved = localStorage.getItem('nf2_lang');
    return LANGS.includes(saved) ? saved : 'ru';
  } catch { return 'ru'; }
})();

export function getLang() { return currentLang; }

export function setLang(next) {
  currentLang = LANGS.includes(next) ? next : 'ru';
  try { localStorage.setItem('nf2_lang', currentLang); } catch {}
  document.documentElement.lang = currentLang === 'kz' ? 'kk' : currentLang;
  applyStaticTranslations();
}

export function cycleLang() {
  const idx = LANGS.indexOf(currentLang);
  setLang(LANGS[(idx + 1) % LANGS.length]);
  return currentLang;
}

export function t(key) {
  return DICT[currentLang]?.[key] || DICT.ru[key] || key;
}

export function applyStaticTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  const btn = document.getElementById('lang-btn');
  if (btn) btn.textContent = currentLang.toUpperCase();
}
