// Мультиязычность Narxoz Flow 2.0: RU / KZ / EN
const DICT = {
  ru: {
    'nav.today': 'Сегодня',
    'nav.learn': 'Курсы',
    'nav.teachers': 'Банк РК',
    'nav.tasks': 'ДЗ',
    'nav.focus': 'GPA и Фокус',
    'nav.focusShort': 'GPA',
    'greet.morning': 'Доброе утро',
    'greet.day': 'Добрый день',
    'greet.evening': 'Добрый вечер',
    'today.schedule': 'Расписание',
    'today.addLesson': 'Изменить пары',
    'today.upcoming': 'Ближайшие дедлайны',
    'today.allTasks': 'Все задачи',
    'today.noLessons': 'Пар нет — можно выдохнуть',
    'today.noLessonsSub': 'Отличное время закрыть пару карточек или проверить задания Canvas.',
    'today.sunday': 'Воскресенье · Выходной',
    'live.now': 'Сейчас идёт',
    'live.next': 'Следующая пара',
    'live.done': 'На сегодня всё',
    'live.doneTitle': 'Пары на сегодня закончились',
    'learn.eyebrow': 'Учебный хаб · Narxoz 3.0',
    'learn.title': 'Мои курсы',
    'learn.sub': 'Оценки DU + Canvas, задания, материалы, 55 конспектов, SRS-карточки и Gemini AI по каждому курсу.',
    'teachers.eyebrow': 'RateMyNarxoz · 100% анонимно',
    'teachers.title': 'Преподаватели и отзывы',
    'teachers.sub': 'Честные оценки от студентов: понятность, сложность экзамена и реальные советы.',
    'tasks.eyebrow': 'Домашка и Canvas',
    'tasks.title': 'Задачи и дедлайны',
    'focus.eyebrow': 'Успеваемость и продуктивность',
    'focus.title': 'GPA и фокус',
  },
  kz: {
    'nav.today': 'Бүгін',
    'nav.learn': 'Курстар',
    'nav.teachers': 'РК банкі',
    'nav.tasks': 'Тапсырма',
    'nav.focus': 'GPA & Фокус',
    'nav.focusShort': 'GPA',
    'greet.morning': 'Қайырлы таң',
    'greet.day': 'Қайырлы күн',
    'greet.evening': 'Қайырлы кеш',
    'today.schedule': 'Сабақ кестесі',
    'today.addLesson': 'Кестені баптау',
    'today.upcoming': 'Жақын дедлайндар',
    'today.allTasks': 'Барлық тапсырма',
    'today.noLessons': 'Бүгін сабақ жоқ — демал',
    'today.noLessonsSub': 'Карточкаларды қайталауға немесе Canvas тапсырмаларын тексеруге жақсы уақыт.',
    'today.sunday': 'Жексенбі · Демалыс',
    'live.now': 'Қазір өтіп жатыр',
    'live.next': 'Келесі сабақ',
    'live.done': 'Бүгінге бәрі бітті',
    'live.doneTitle': 'Бүгінгі сабақтар аяқталды',
    'learn.eyebrow': 'Оқу хабы · Narxoz 3.0',
    'learn.title': 'Менің курстарым',
    'learn.sub': 'DU + Canvas бағалары, тапсырмалар, материалдар, конспектілер, SRS және Gemini AI.',
    'teachers.eyebrow': 'RateMyNarxoz · 100% анонимді',
    'teachers.title': 'Оқытушылар рейтингі',
    'teachers.sub': 'Студенттердің шынайы пікірлері: түсіндіруі, емтихан қиындығы және лайфхактар.',
    'tasks.eyebrow': 'Үй жұмысы және Canvas',
    'tasks.title': 'Тапсырмалар мен дедлайндар',
    'focus.eyebrow': 'Үлгерім және фокус',
    'focus.title': 'GPA және фокус',
  },
  en: {
    'nav.today': 'Today',
    'nav.learn': 'Courses',
    'nav.teachers': 'Exam Bank',
    'nav.tasks': 'Tasks',
    'nav.focus': 'GPA & Focus',
    'nav.focusShort': 'GPA',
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
    'learn.eyebrow': 'Academic Hub · Narxoz 3.0',
    'learn.title': 'My Courses',
    'learn.sub': 'Unified DU + Canvas grades, assignments, materials, 55 study notes, SRS & Gemini AI.',
    'teachers.eyebrow': 'RateMyNarxoz · 100% Anonymous',
    'teachers.title': 'Professors & Reviews',
    'teachers.sub': 'Honest peer ratings: clarity, exam difficulty, fairness & real tips.',
    'tasks.eyebrow': 'Homework & Canvas',
    'tasks.title': 'Tasks & Deadlines',
    'focus.eyebrow': 'Academics & Focus',
    'focus.title': 'GPA & Focus',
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
