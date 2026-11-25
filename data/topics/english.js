export default [
  // =========================================================================
  // ВРЕМЕНА (1–7)
  // =========================================================================
  {
    id: 'en-pres-simp-cont',
    subjectId: 'english',
    title: 'Present Simple vs Present Continuous',
    subtitle: 'Рутина и факты против действия прямо сейчас и временных ситуаций',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы Present Simple (+ / − / ?)',
        formula: '+  I/You/We/They + V1 | He/She/It + V1-s(es)\n−  don\'t / doesn\'t + V1\n?  Do / Does + S + V1?',
        note: 'Окончание -s/-es добавляется только в утверждении с he/she/it. Как только появляется does или doesn\'t, -s с глагола исчезает: Does he work? (НЕ works!).',
      },
      {
        title: 'Формулы Present Continuous (+ / − / ?)',
        formula: '+  S + am / is / are + V-ing\n−  S + am not / isn\'t / aren\'t + V-ing\n?  Am / Is / Are + S + V-ing?',
        note: 'Вспомогательный глагол be (am/is/are) обязателен всегда. Без него предложение с V-ing грамматически сломано: I studying — ошибка, нужно I am studying.',
      },
      {
        title: 'Когда что выбирать и слова-маркеры',
        formula: 'Simple: always, usually, often, sometimes, rarely, never, every day, on Mondays\nContinuous: now, right now, at the moment, today, this week, currently, Look! / Listen!',
        note: 'Simple — это привычки, расписание (The lecture starts at 9:00) и факты. Continuous — действие прямо в секунду речи, временная ситуация (this semester) или уже спланированная встреча.',
      },
      {
        title: 'Главная ловушка: Stative Verbs (глаголы состояния)',
        formula: 'НЕ ставим в -ing: know, understand, believe, remember, want, need, like, love, hate, prefer, own, seem, belong\nИсключения со сменой смысла: think (мнение vs обдумывание), have (владеть vs обедать/принимать душ)',
        note: 'Даже если перед тобой слово now, глаголы чувств, мыслей и владения остаются в Simple: I know the answer now (НЕ I am knowing). Но: I\'m having lunch (процесс еды) и I\'m thinking about the project (обдумываю сейчас).',
      },
    ],
    examples: [
      {
        title: 'Выбор времени с маркером временного периода',
        task: 'Раскрой скобки: "Usually Alina ___ (drink) coffee, but this week she ___ (drink) green tea."',
        steps: [
          'Смотрим на первую часть: маркер usually указывает на регулярную привычку -> Present Simple.',
          'Подлежащее Alina (she), поэтому к глаголу добавляем -s -> drinks.',
          'Во второй части маркер this week обозначает временный период, отличающийся от обычного -> Present Continuous.',
          'Для she берём форму is + V-ing -> is drinking.',
        ],
        answer: 'Usually Alina drinks coffee, but this week she is drinking green tea.',
      },
      {
        title: 'Ловушка с глаголом состояния (Stative Verb)',
        task: 'Выбери верный вариант: "Quiet please! I ___ (try) to focus because I ___ (not / understand) this formula right now."',
        steps: [
          'Первая часть: восклицание Quiet please! показывает действие в момент речи -> Present Continuous: am trying.',
          'Во второй части есть right now, но глагол understand описывает умственное состояние, а не физический процесс.',
          'Глаголы состояния не употребляются в Continuous, поэтому ставим Present Simple с отрицанием для I -> don\'t understand.',
        ],
        answer: 'Quiet please! I am trying to focus because I don\'t understand this formula right now.',
      },
    ],
    flash: [
      {
        q: 'Look! Our professor ___ (walk) into the auditorium right now.',
        a: 'is walking',
      },
      {
        q: 'The library ___ (close) at 8 p.m. every weekday.',
        a: 'closes',
      },
      {
        q: 'I ___ (not / believe) his excuse at the moment.',
        a: 'don\'t believe (stative verb)',
      },
      {
        q: '___ your groupmates ___ (prepare) for the midterm this week?',
        a: 'Are ... preparing',
      },
    ],
  },
  {
    id: 'en-past-simp-cont',
    subjectId: 'english',
    title: 'Past Simple vs Past Continuous',
    subtitle: 'Завершённые факты в прошлом против процесса в моменте и прерванного действия',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы Past Simple (+ / − / ?)',
        formula: '+  S + V2 (V-ed или 2-я форма)\n−  S + didn\'t + V1\n?  Did + S + V1?',
        note: 'Для глагола be правило особое: was/were без did (I wasn\'t late; Were you at Narxoz?). В обычных глаголах после did/didn\'t всегда возвращается V1: Did you go? (НЕ Did you went?).',
      },
      {
        title: 'Формулы Past Continuous (+ / − / ?)',
        formula: '+  I/He/She/It + was + V-ing | You/We/They + were + V-ing\n−  wasn\'t / weren\'t + V-ing\n?  Was / Were + S + V-ing?',
        note: 'Past Continuous рисует "фон" или процесс, который длился в конкретную минуту прошлого: At 7 p.m. yesterday I was writing an essay.',
      },
      {
        title: 'Слова-маркеры и схема "фон + удар"',
        formula: 'Simple: yesterday, ... ago, last week/year, in 2023, then\nContinuous: at 5 o\'clock yesterday, all evening, from 3 to 5, while\nСтыковка: Past Continuous (when) + Past Simple | Past Simple (while) + Past Continuous',
        note: 'Длинное фоновое действие (was walking) прерывается коротким событием (started raining). Два параллельных длинных процесса оба стоят в Continuous: While I was reading, my roommate was cooking.',
      },
      {
        title: 'Главные ловушки Past Simple / Continuous',
        formula: '1) Stative verbs (know, want, see) в фоне всё равно в Past Simple\n2) Последовательность действий (одно за другим) = только Past Simple\n3) when + короткое или длинное, while + только длинное',
        note: 'Если действия идут цепочкой ("пришёл, открыл ноутбук, сдал тест"), это всегда Past Simple: I came, opened my laptop and submitted the quiz. Не ставь тут Continuous!',
      },
    ],
    examples: [
      {
        title: 'Прерванное действие в прошлом',
        task: 'Раскрой скобки: "While Daniyar ___ (prepare) his slides, the Wi-Fi suddenly ___ (drop)."',
        steps: [
          'После while стоит длительный фоновый процесс подготовки слайдов -> Past Continuous.',
          'Для Daniyar (he) берём was + V-ing -> was preparing.',
          'Внезапное отключение Wi-Fi (suddenly) прерывает процесс -> короткое действие в Past Simple -> dropped (удваиваем p).',
        ],
        answer: 'While Daniyar was preparing his slides, the Wi-Fi suddenly dropped.',
      },
      {
        title: 'Цепочка действий vs конкретный момент',
        task: 'Исправь ошибку или раскрой скобки: "At 9 p.m. last night I ___ (watch) a lecture, and then I ___ (go) to sleep."',
        steps: [
          'Первая часть привязана к точному моменту в прошлом (at 9 p.m.) -> процесс -> was watching.',
          'Вторая часть вводится связкой and then — это следующее завершённое действие в цепочке -> Past Simple.',
          'Глагол go неправильный (go – went – gone) -> went.',
        ],
        answer: 'At 9 p.m. last night I was watching a lecture, and then I went to sleep.',
      },
    ],
    flash: [
      {
        q: 'I ___ (not / see) you at the seminar yesterday morning.',
        a: 'didn\'t see',
      },
      {
        q: 'What ___ you ___ (do) when the fire alarm went off?',
        a: 'were ... doing',
      },
      {
        q: 'While we ___ (wait) for the bus, it started snowing.',
        a: 'were waiting',
      },
      {
        q: 'She opened the file, checked the numbers and ___ (send) the report.',
        a: 'sent',
      },
    ],
  },
  {
    id: 'en-pres-perf',
    subjectId: 'english',
    title: 'Present Perfect (vs Past Simple)',
    subtitle: 'Опыт и результат в настоящем против закрытого времени в прошлом',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы Present Perfect (+ / − / ?)',
        formula: '+  I/You/We/They + have + V3 | He/She/It + has + V3\n−  haven\'t / hasn\'t + V3\n?  Have / Has + S + V3?',
        note: 'V3 — это третья форма неправильных глаголов (done, seen, written) или V-ed для правильных. Present Perfect всегда привязан к настоящему: важен результат сейчас, а не дата в прошлом.',
      },
      {
        title: 'Слова-маркеры Present Perfect',
        formula: 'just (только что), already (уже, в +), yet (ещё не / уже, в − и ?),\never (когда-либо), never (никогда), recently / lately, so far, today / this month (если период не закончился),\nsince + точка старта | for + длительность',
        note: 'Just и already обычно стоят между have/has и V3: I have already finished. Yet ставится в самый конец отрицания или вопроса: Have you paid yet?',
      },
      {
        title: 'Present Perfect vs Past Simple: главный тест',
        formula: 'Время закрыто (yesterday, in 2022, 2 days ago, when I was a kid) -> Past Simple\nВремя НЕ указано (есть результат) или период ещё идёт (today, this week) -> Present Perfect',
        note: 'Диалог почти всегда начинается в Present Perfect ("Have you ever been to Astana?"), а детали уточняются в Past Simple ("Yes, I went there last summer").',
      },
      {
        title: 'Главные ловушки: since vs for и gone vs been',
        formula: 'since + момент начала (since 2024, since Monday, since I entered uni)\nfor + отрезок времени (for 3 years, for two hours, for ages)\nhas been to = съездил и вернулся | has gone to = ушёл/уехал и ещё там',
        note: 'Не путай: since 2 hours — грубая ошибка! Для количества часов/дней/лет всегда for. А если друг ушёл в столовую и ещё не вернулся, он has gone to the canteen.',
      },
    ],
    examples: [
      {
        title: 'Разделение закрытого прошлого и опыта',
        task: 'Выбери время: "I ___ (never / visit) Almaty before, though my sister ___ (go) there two years ago."',
        steps: [
          'В первой части маркер never и речь о жизненном опыте до настоящего момента -> Present Perfect: have never visited.',
          'Во второй части есть чёткое закрытое время two years ago -> только Past Simple.',
          'Вторая форма от go -> went.',
        ],
        answer: 'I have never visited Almaty before, though my sister went there two years ago.',
      },
      {
        title: 'Выбор since или for и позиция yet',
        task: 'Собери предложение: "We / not / receive / the grades / yet, and we / wait / since / Monday."',
        steps: [
          'Маркер yet в отрицании требует Present Perfect: We haven\'t received the grades yet.',
          'Во второй части точка отсчёта Monday — используем since (с понедельника).',
          'В этом же времени (или Perfect Continuous, если глагол динамичный) для результата/периода со stative или простым фактом: have waited / have been waiting since Monday.',
        ],
        answer: 'We haven\'t received the grades yet, and we have waited (have been waiting) since Monday.',
      },
    ],
    flash: [
      {
        q: 'Have you submitted your coursework ___? (ещё / уже в вопросе)',
        a: 'yet',
      },
      {
        q: 'Timur has studied Finance at Narxoz ___ two years.',
        a: 'for',
      },
      {
        q: 'My phone isn\'t working — I think I ___ (break) the screen.',
        a: 'have broken',
      },
      {
        q: 'Aigerim isn\'t at home right now; she ___ (go) to the gym.',
        a: 'has gone',
      },
    ],
  },
  {
    id: 'en-pres-perf-cont',
    subjectId: 'english',
    title: 'Present Perfect Continuous',
    subtitle: 'Длительный процесс, который начался в прошлом и всё ещё идёт или только что оставил след',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы Present Perfect Continuous (+ / − / ?)',
        formula: '+  S + have / has + been + V-ing\n−  S + haven\'t / hasn\'t + been + V-ing\n?  Have / Has + S + been + V-ing?',
        note: 'Обрати внимание: been здесь обязательно для всех лиц, и после него идёт глагол с -ing. Если пропустить been, получится ошибка.',
      },
      {
        title: 'Когда используем и слова-маркеры',
        formula: 'Маркеры: for, since, all morning/day, How long...?, lately, recently\n1) Началось раньше и длится до сих пор (акцент на процессе)\n2) Только что остановилось, но виден физический след (мокрые волосы, уставшие глаза)',
        note: 'Если ты говоришь "Look at your hands! Have you been painting?", тебе важен не сам факт картины, а то, чем человек занимался всё это время.',
      },
      {
        title: 'Present Perfect vs Present Perfect Continuous',
        formula: 'Сколько / результат (How many? / 3 emails / already) -> Present Perfect Simple\nКак долго / сам процесс (How long? / for 2 hours / all day) -> Present Perfect Continuous',
        note: 'Сравни: I\'ve written 5 pages (готовый результат = Simple) vs I\'ve been writing this essay for 3 hours (изматывающий процесс = Continuous).',
      },
      {
        title: 'Главные ловушки',
        formula: '1) НЕ пишем I am living here for 3 years -> нужно have been living!\n2) Stative verbs (know, like, have = владеть) НЕ идут в -ing -> только have known / have had',
        note: 'Очень частая ошибка на B1 — ставить Present Continuous вместо Present Perfect Continuous, когда есть for или since. Запомни: как только действие тянется ИЗ ПРОШЛОГО В СЕЙЧАС, нужен have/has been.',
      },
    ],
    examples: [
      {
        title: 'Процесс vs результат в одной ситуации',
        task: 'Раскрой скобки: "Madina ___ (learn) English since 2021, and she ___ (already / pass) two B1 mock tests."',
        steps: [
          'Первая часть: действие началось в 2021 и продолжается сейчас с маркером since -> акцент на длительности процесса -> has been learning.',
          'Вторая часть: маркер already и конкретное количество (two mock tests) -> важен завершённый результат -> Present Perfect Simple.',
          'Ставим has already passed.',
        ],
        answer: 'Madina has been learning English since 2021, and she has already passed two B1 mock tests.',
      },
      {
        title: 'Ловушка с глаголом состояния и How long',
        task: 'Исправь или выбери: "How long ___ you ___ (know) your team partner?"',
        steps: [
          'Вопрос How long про связь прошлого с настоящим обычно просит Present Perfect Continuous.',
          'Но глагол know — глагол состояния (stative verb), он не принимает -ing.',
          'Поэтому делаем шаг назад в Present Perfect Simple -> Have you known.',
        ],
        answer: 'How long have you known your team partner?',
      },
    ],
    flash: [
      {
        q: 'Sorry I\'m late! How long ___ you ___ (wait) for me?',
        a: 'have ... been waiting',
      },
      {
        q: 'His eyes are red because he ___ (work) on the code all night.',
        a: 'has been working',
      },
      {
        q: 'We ___ (have) this university account since September. (have = владеть)',
        a: 'have had (stative verb)',
      },
      {
        q: 'She ___ (write) four pages of her report so far.',
        a: 'has written (количество/результат)',
      },
    ],
  },
  {
    id: 'en-past-perf',
    subjectId: 'english',
    title: 'Past Perfect',
    subtitle: 'Предпрошедшее время: что случилось ДО другого события в прошлом',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы Past Perfect (+ / − / ?)',
        formula: '+  S + had + V3\n−  S + hadn\'t + V3\n?  Had + S + V3?',
        note: 'Суперпростая форма: had одинаков для всех местоимений (I, he, they). Сокращение \'d может означать и had (I\'d done), и would (I\'d do) — смотри на форму глагола после него.',
      },
      {
        title: 'Когда нужен Past Perfect и слова-маркеры',
        formula: 'Маркеры: before, after, by the time (к тому моменту как), already, just, never, until\nТаймлайн: [Действие 1: had + V3] ---> [Действие 2: V2]',
        note: 'Past Perfect — это "прошлое в квадрате". Когда ты уже рассказываешь историю в Past Simple и хочешь прыгнуть ещё глубже назад (объяснить причину или что было заранее), включай had + V3.',
      },
      {
        title: 'Past Perfect vs Past Simple',
        formula: 'По порядку: I arrived, then the bus left -> Past Simple + Past Simple\nНарушен порядок (оглядка назад): When I arrived, the bus had already left -> Past Simple + Past Perfect',
        note: 'Если события идут строго по очереди с then/after that, Past Perfect не нужен. Но как только ты приходишь на остановку, а автобуса УЖЕ нет — это had left.',
      },
      {
        title: 'Главные ловушки',
        formula: '1) Одинокое предложение без второй точки в прошлом НЕ бывает в Past Perfect\n2) By + время в прошлом (by 2020, by 5 p.m. yesterday) -> had + V3\n3) Обрати внимание: before + Past Simple, а до этого — Past Perfect',
        note: 'Нельзя сказать просто "Yesterday I had eaten pizza". Нужна вторая точка отсчёта: "By the time my friends arrived, I had already eaten the pizza".',
      },
    ],
    examples: [
      {
        title: 'Стыковка двух событий на таймлайне',
        task: 'Раскрой скобки: "When Arman ___ (get) to the classroom, the midterm ___ (already / start)."',
        steps: [
          'Определяем, что произошло раньше: экзамен начался ДО прихода Армана.',
          'Более раннее событие (причина стресса) -> Past Perfect: had already started.',
          'Момент прихода в прошлом -> точка отсчёта в Past Simple: got.',
        ],
        answer: 'When Arman got to the classroom, the midterm had already started.',
      },
      {
        title: 'Причина в прошлом через because',
        task: 'Раскрой скобки: "She failed the test because she ___ (not / revise) the vocabulary."',
        steps: [
          'Провал теста (failed) — событие в Past Simple.',
          'Причина (не повторила слова) случилась ДО теста.',
          'Ставим отрицание Past Perfect -> hadn\'t revised.',
        ],
        answer: 'She failed the test because she hadn\'t revised the vocabulary.',
      },
    ],
    flash: [
      {
        q: 'By the time we reached the cinema, the movie ___ (already / begin).',
        a: 'had already begun',
      },
      {
        q: 'I couldn\'t open my locker because I ___ (leave) the key at home.',
        a: 'had left',
      },
      {
        q: '___ you ever ___ (hear) about this theorem before yesterday\'s class?',
        a: 'Had ... heard',
      },
      {
        q: 'After she ___ (finish) the presentation, everyone clapped.',
        a: 'had finished (или finished)',
      },
    ],
  },
  {
    id: 'en-past-perf-cont',
    subjectId: 'english',
    title: 'Past Perfect Continuous',
    subtitle: 'Сколько длился процесс до определённого момента в прошлом',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы Past Perfect Continuous (+ / − / ?)',
        formula: '+  S + had + been + V-ing\n−  S + hadn\'t + been + V-ing\n?  Had + S + been + V-ing?',
        note: 'Это прошлый брат Present Perfect Continuous: меняем have/has на had, и вся конструкция сдвигается в прошлое.',
      },
      {
        title: 'Когда используем и слова-маркеры',
        formula: 'Маркеры: for, since, before, how long, all day/night (в связке с Past Simple)\nСхема: [процесс длился X часов: had been V-ing] ---> [момент в прошлом: V2]',
        note: 'Показывает длительность процесса ДО того, как что-то произошло в прошлом, или объясняет состояние героя в прошлом: He was tired because he had been running.',
      },
      {
        title: 'Past Continuous vs Past Perfect Continuous',
        formula: 'Was V-ing: процесс просто шёл в момент X (At 8 p.m. I was studying)\nHad been V-ing: процесс шёл УЖЕ какое-то время к моменту X (At 8 p.m. I had been studying for 3 hours)',
        note: 'Как только в прошлом появляется длительность (for two hours, since morning) до другой точки в прошлом — was V-ing превращается в had been V-ing.',
      },
      {
        title: 'Главные ловушки',
        formula: '1) Stative verbs (know, own, be) -> вместо had been V-ing ставь Past Perfect Simple (had known)\n2) Если указано количество/результат (3 cups of coffee, 5 tasks) -> had drunk / had done',
        note: 'Не говори "I had been knowing him for a year before we worked together" — правильно "I had known him".',
      },
    ],
    examples: [
      {
        title: 'Длительность ожидания до момента в прошлом',
        task: 'Раскрой скобки: "We ___ (wait) for 40 minutes when the dean finally ___ (appear)."',
        steps: [
          'Есть точка в прошлом (появление декана) -> Past Simple: appeared.',
          'До этого момента процесс ожидания тянулся 40 минут (маркер длительности for 40 minutes).',
          'Выбираем Past Perfect Continuous -> had been waiting.',
        ],
        answer: 'We had been waiting for 40 minutes when the dean finally appeared.',
      },
      {
        title: 'Видимый результат процесса в прошлом',
        task: 'Раскрой скобки: "The streets were wet because it ___ (rain) all night."',
        steps: [
          'Последствие в прошлом (were wet) стоит в Past Simple.',
          'Причина — длительный процесс до этого момента с маркером all night.',
          'Ставим Past Perfect Continuous -> had been raining.',
        ],
        answer: 'The streets were wet because it had been raining all night.',
      },
    ],
    flash: [
      {
        q: 'Dana was exhausted because she ___ (study) for the exam since 8 a.m.',
        a: 'had been studying',
      },
      {
        q: 'How long ___ they ___ (drive) before the car broke down?',
        a: 'had ... been driving',
      },
      {
        q: 'By 2025, I ___ (own) that laptop for four years. (own — stative)',
        a: 'had owned',
      },
      {
        q: 'The lab smelled of coffee because someone ___ (make) espresso all morning.',
        a: 'had been making',
      },
    ],
  },
  {
    id: 'en-future',
    subjectId: 'english',
    title: 'Future Forms (will, be going to, Present Continuous)',
    subtitle: 'Как не путать спонтанное решение, план на будущее и точную договорённость',
    level: 'Времена',
    cards: [
      {
        title: 'Формулы трёх будущих форм',
        formula: 'will: S + will + V1 | won\'t + V1 | Will + S + V1?\nbe going to: S + am/is/are + going to + V1\nPresent Cont: S + am/is/are + V-ing (+ маркер будущего времени)',
        note: 'После will и going to всегда стоит чистый глагол V1 без -s и без -ing. В разговорной речи will сокращается до \'ll (I\'ll help you).',
      },
      {
        title: 'Матрица выбора: что когда брать',
        formula: 'will -> спонтанное решение в момент речи, обещание, просьба, предсказание без фактов (I think...)\nbe going to -> заранее принятое намерение/план и прогноз по очевидным уликам (тучи -> rain)\nPresent Continuous -> твёрдая договорённость с датой/местом/билетом',
        note: 'Сравни: "It\'s cold, I\'ll close the window" (только что решил) vs "I\'m going to buy a new coat this autumn" (уже задумал) vs "I\'m meeting my advisor at 3 p.m. tomorrow" (записано в календарь).',
      },
      {
        title: 'Слова-маркеры и расписание (Present Simple)',
        formula: 'Маркеры для will: I think, probably, maybe, I promise, I\'m sure, perhaps\nМаркеры плана/встречи: tomorrow, next week, tonight, at 5 p.m.\nБонус: расписание транспорта/занятий -> Present Simple (The train leaves at 6:30)',
        note: 'Если речь про официальное расписание (поезд, самолёт, пара в университете), носители используют Present Simple, а не will.',
      },
      {
        title: 'Главная ловушка: никаких will после when / if / until / as soon as!',
        formula: 'НЕВЕРНО: When I will finish, I will call you.\nВЕРНО: When I finish (Present Simple), I will call you.',
        note: 'В придаточных времени и условия (после if, when, as soon as, before, after, until) будущее время запрещено — там всегда ставится Present Simple!',
      },
    ],
    examples: [
      {
        title: 'Спонтанная реакция vs прогноз по факту',
        task: 'Выбери форму: "1) Look at those dark clouds! It ___ (rain). 2) Oh, you dropped your books — I ___ (help) you pick them up."',
        steps: [
          'В предложении 1 есть прямое доказательство прямо перед глазами (тёмные тучи) -> прогноз по уликам -> be going to: is going to rain.',
          'В предложении 2 говорящий реагирует на ситуацию спонтанно, в ту же секунду -> will: \'ll help (will help).',
        ],
        answer: '1) is going to rain; 2) will help (\'ll help).',
      },
      {
        title: 'Ловушка времени после as soon as',
        task: 'Раскрой скобки: "As soon as the professor ___ (upload) the grades, I ___ (text) you."',
        steps: [
          'Первая часть начинается с союза времени as soon as — здесь нельзя ставить will.',
          'Ставим Present Simple для the professor (he/she) -> uploads.',
          'В главной части (обещание) ставим Future Simple -> will text.',
        ],
        answer: 'As soon as the professor uploads the grades, I will text you.',
      },
    ],
    flash: [
      {
        q: 'The coffee shop is packed. Wait here, I ___ (order) for both of us.',
        a: 'will order (\'ll order — спонтанное решение)',
      },
      {
        q: 'We have already booked the room: we ___ (hold) a club meeting at 4 p.m. tomorrow.',
        a: 'are holding (договорённость)',
      },
      {
        q: 'Call me when you ___ (arrive) at the campus.',
        a: 'arrive (Present Simple после when)',
      },
      {
        q: 'Watch out! That stack of papers ___ (fall)!',
        a: 'is going to fall (очевидный признак)',
      },
    ],
  },

  // =========================================================================
  // ГРАММАТИКА B1 (8–15)
  // =========================================================================
  {
    id: 'en-conditionals',
    subjectId: 'english',
    title: 'Conditionals (Zero, 1st, 2nd, 3rd)',
    subtitle: 'Все четыре типа условных предложений: факты, реальность, мечты и сожаления',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Шпаргалка всех 4 типов (If-часть + Главная часть)',
        formula: '0 (факты всегда):       If + Present Simple, Present Simple\n1st (реально сейчас):  If + Present Simple, will + V1\n2nd (воображаем сейчас): If + Past Simple, would + V1\n3rd (жалеем о прошлом): If + Past Perfect (had V3), would have + V3',
        note: 'Запятая ставится ТОЛЬКО если предложение начинается с If. Если If в середине ("I will pass if I study"), запятая не нужна.',
      },
      {
        title: 'Как отличить 1st от 2nd и 3rd по смыслу',
        formula: '1st: реальный шанс в будущем ("If it rains tomorrow, we\'ll stay home")\n2nd: нереально/маловероятно сейчас ("If I won $1M, I would travel")\n3rd: поезд ушёл, менять поздно ("If I had studied, I would have passed")',
        note: 'Лайфхак для теста: видишь в одной части would + V1 — в if-части ищи Past Simple (2nd). Видишь would have + V3 — ищи had + V3 (3rd).',
      },
      {
        title: 'Слова-маркеры и замена if на unless',
        formula: 'unless = if ... not (если не): Unless you hurry, you\'ll miss the bus = If you don\'t hurry...\nas long as / provided that = при условии что\nВ 2nd Conditional: If I were you, I would... (were для всех лиц)',
        note: 'После unless НИКОГДА не ставится отрицание (not/don\'t), потому что частица "не" уже зашита внутри самого слова unless!',
      },
      {
        title: 'Главные ловушки Conditionals',
        formula: '1) НИКОГДА не ставь will или would внутри If-части!\n   If I will have time -> ОШИБКА! Нужно If I have time.\n   If I would know -> ОШИБКА! Нужно If I knew.\n2) В 3rd Conditional не путай had (Past Perfect) и would (в \'d)',
        note: 'Самая частая потеря баллов на Midterm: студенты ставят will после if по русской привычке ("Если я сдам..."). Запомни железно: в части с if — никаких will и would.',
      },
    ],
    examples: [
      {
        title: '2nd Conditional: нереальная ситуация и совет',
        task: 'Раскрой скобки: "If I ___ (be) you, I ___ (not / skip) tomorrow\'s economics lecture."',
        steps: [
          'Даём воображаемый совет ("на твоём месте") -> это 2nd Conditional.',
          'В условии со значением "если бы я был тобой" в английском используется форма were -> If I were you.',
          'В главной части ставим wouldn\'t + V1 -> wouldn\'t skip.',
        ],
        answer: 'If I were you, I wouldn\'t skip tomorrow\'s economics lecture.',
      },
      {
        title: '3rd Conditional: сожаление о прошлом',
        task: 'Раскрой скобки: "If Timur ___ (check) the deadline earlier, he ___ (not / lose) 10 points."',
        steps: [
          'Дедлайн уже прошёл и баллы уже потеряны — это нереальное прошлое -> 3rd Conditional.',
          'В условии ставим Past Perfect (had + V3) -> had checked.',
          'В результате ставим wouldn\'t have + V3 -> wouldn\'t have lost.',
        ],
        answer: 'If Timur had checked the deadline earlier, he wouldn\'t have lost 10 points.',
      },
    ],
    flash: [
      {
        q: 'If you heat ice to 0°C, it ___ (melt). (Zero Conditional)',
        a: 'melts',
      },
      {
        q: 'If she ___ (ask) me for help tomorrow, I will explain the task.',
        a: 'asks (1st Conditional, без will)',
      },
      {
        q: 'We won\'t finish on time ___ everyone helps. (если не)',
        a: 'unless',
      },
      {
        q: 'If I had woken up earlier, I ___ (catch) the 8 a.m. train.',
        a: 'would have caught',
      },
    ],
  },
  {
    id: 'en-passive',
    subjectId: 'english',
    title: 'Passive Voice (все времена B1)',
    subtitle: 'Когда важно само действие или объект, а не кто его сделал',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Универсальная формула Passive Voice',
        formula: 'Passive = нужная форма глагола BE + V3\n+  S + be + V3\n−  S + be + not + V3\n?  Be + S + V3?',
        note: 'Секрет пассива: основной глагол ВСЕГДА замирает в V3 (written, built, checked), а по временам скачет только вспомогательный глагол be.',
      },
      {
        title: 'Таблица времён B1 в Passive',
        formula: 'Present Simple:      am / is / are + V3\nPresent Continuous:  am / is / are + being + V3\nPast Simple:         was / were + V3\nPast Continuous:     was / were + being + V3\nPresent Perfect:     have / has + been + V3\nFuture / Modals:     will / can / must / should + be + V3',
        note: 'Смотри на маркеры: в Continuous добавляется being, в Perfect — been, а после модальных и will — просто be.',
      },
      {
        title: 'Предлоги by vs with и маркеры',
        formula: 'by + человек / организация (исполнитель): written by Abai\nwith + инструмент / материал: written with a pen / filled with water',
        note: 'Если исполнитель неизвестен или очевиден ("My bike was stolen" — ясно, что вором), связку с by вообще опускают.',
      },
      {
        title: 'Главные ловушки Passive Voice',
        formula: '1) Глаголы без дополнения (arrive, happen, sleep, die, fall) НЕ имеют пассива!\n   The accident was happened -> ОШИБКА! Верно: The accident happened.\n2) Не забывай согласовывать число: The data is/are vs The results were',
        note: 'Перед тем как ставить пассив, задай вопрос "подлежащее делает действие само или над ним?". Если "эссе проверяется преподавателем", значит нужен пассив (is checked).',
      },
    ],
    examples: [
      {
        title: 'Перевод из Active в Passive (Past Simple)',
        task: 'Переделай в Passive: "The university opened a new IT hub in 2024."',
        steps: [
          'Находим дополнение (a new IT hub) и ставим его на место подлежащего.',
          'Определяем время оригинала: opened = Past Simple, значит берём was/were.',
          'Для единственного числа a new IT hub берём was + V3 (opened), в конце добавляем by the university.',
        ],
        answer: 'A new IT hub was opened by the university in 2024.',
      },
      {
        title: 'Пассив с Present Perfect и предлогом инструмента',
        task: 'Раскрой скобки: "All the forms ___ (already / sign) ___ a blue pen."',
        steps: [
          'Маркер already + формы (не сами себя подписывают) -> Present Perfect Passive.',
          'All the forms — множественное число -> have already been signed.',
          'Синяя ручка — это инструмент, поэтому предлог with.',
        ],
        answer: 'All the forms have already been signed with a blue pen.',
      },
    ],
    flash: [
      {
        q: 'English ___ (speak) in many international companies.',
        a: 'is spoken',
      },
      {
        q: 'Right now, the auditorium ___ (clean) before the conference.',
        a: 'is being cleaned',
      },
      {
        q: 'The homework must ___ (submit) before midnight.',
        a: 'be submitted',
      },
      {
        q: 'The glass was broken ___ a stone. (инструмент)',
        a: 'with',
      },
    ],
  },
  {
    id: 'en-modals',
    subjectId: 'english',
    title: 'Modal Verbs (must, have to, should, might, can\'t)',
    subtitle: 'Обязанности, советы, запреты и догадки о настоящем на уровне B1',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Формулы модальных глаголов',
        formula: 'Классические (must, should, might, can, could):\n+  S + modal + V1 (БЕЗ to и БЕЗ -s!)\n−  S + modal + not + V1 (mustn\'t, shouldn\'t, can\'t)\n?  Modal + S + V1?\nИсключение have to: has/have to + V1 | don\'t/doesn\'t have to + V1 | Do/Does + S + have to + V1?',
        note: 'Модальные глаголы не меняются по лицам (He must, НЕ He musts) и после них нет частицы to (кроме have to и ought to).',
      },
      {
        title: 'Обязанность vs отсутствие необходимости (главное отличие!)',
        formula: 'must = внутренний долг или строгое правило ("I must call my mom")\nhave to = внешнее правило, закон, расписание ("We have to wear ID cards")\nmustn\'t = СТРОГО ЗАПРЕЩЕНО ("You mustn\'t cheat")\ndon\'t have to = НЕ ОБЯЗАТЕЛЬНО ("You don\'t have to print it")',
        note: 'Гигантская ловушка! Must и have to в плюсе почти одинаковы, но в минусе они полностью расходятся: mustn\'t = нельзя, а don\'t have to = можно не делать (нет нужды).',
      },
      {
        title: 'Шкала уверенности (догадки о настоящем)',
        formula: '100% правда: must + V1 ("He\'s yawning -> He must be tired")\n50% шанс:   may / might / could + V1 ("She might be at the library")\n0% точно нет: can\'t + V1 ("That can\'t be true — the door is locked!")',
        note: 'Для уверенного отрицания "не может быть, чтобы..." используется can\'t, а НЕ mustn\'t! "He mustn\'t be at home" для догадки — ошибка, правильно "He can\'t be at home".',
      },
      {
        title: 'Советы и прошедшее время',
        formula: 'Совет: should / shouldn\'t + V1 (мягче, чем must)\nПрошедшее время для must / have to -> had to + V1 (didn\'t have to + V1)\nСпособность в прошлом -> could + V1',
        note: 'У must нет формы прошедшего времени для обязанностей. "Мне пришлось остаться" = I had to stay (НЕ I musted stay).',
      },
    ],
    examples: [
      {
        title: 'Запрет (mustn\'t) vs отсутствие нужды (don\'t have to)',
        task: 'Вставь mustn\'t или don\'t/doesn\'t have to: "1) Entry is free, so students ___ pay. 2) You ___ use your phone during the exam."',
        steps: [
          'В первом случае вход бесплатный — платить не обязательно (но если хочется, можно оставить чаевые) -> don\'t have to.',
          'Во втором случае это строгий запрет на экзамене -> mustn\'t.',
        ],
        answer: '1) don\'t have to; 2) mustn\'t.',
      },
      {
        title: 'Логический вывод (Deduction)',
        task: 'Выбери must, might или can\'t: "Alibek bought a new Ferrari? No, that ___ be true — he\'s a first-year student!"',
        steps: [
          'Говорящий уверен на 99%, что это невозможно.',
          'Для уверенной отрицательной догадки ("не может быть") в английском берётся только can\'t.',
        ],
        answer: 'can\'t',
      },
    ],
    flash: [
      {
        q: 'You ___ (not) bring a dictionary; the teacher will provide one. (нет необходимости)',
        a: 'don\'t have to',
      },
      {
        q: 'Passengers ___ smoke on the plane — it\'s strictly forbidden.',
        a: 'mustn\'t',
      },
      {
        q: 'Look at all the lights on in her room — she ___ be awake.',
        a: 'must',
      },
      {
        q: 'Yesterday our bus broke down, so we ___ walk two kilometres.',
        a: 'had to',
      },
    ],
  },
  {
    id: 'en-reported',
    subjectId: 'english',
    title: 'Reported Speech (Косвенная речь и сдвиг времён)',
    subtitle: 'Как пересказать чужие слова с правильным сдвигом времени и местоимений',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Сдвиг времён (Backshift) после said / told',
        formula: 'Present Simple   -> Past Simple (am/is -> was, do -> did)\nPresent Cont     -> Past Continuous (is doing -> was doing)\nPast Simple      -> Past Perfect (did -> had done)\nPresent Perfect  -> Past Perfect (have done -> had done)\nwill / can / may -> would / could / might',
        note: 'Когда вводный глагол стоит в прошлом (He said / She told me), всё предложение делает "шаг назад" во времени. Но если факт верен до сих пор или вводный глагол в настоящем (He says), сдвигать не обязательно.',
      },
      {
        title: 'Сдвиг указателей времени и места',
        formula: 'now -> then | today -> that day | tonight -> that night\nyesterday -> the day before | tomorrow -> the next day\nnext week -> the following week | here -> there | this -> that',
        note: 'Не забудь поменять и местоимения (I -> he/she, my -> his/her, we -> they) с точки зрения того, кто пересказывает.',
      },
      {
        title: 'Косвенные вопросы и приказы',
        formula: 'Да/Нет вопрос: asked + if / whether + S + V (прямой порядок, БЕЗ do/did!)\nWh-вопрос:     asked + where/what/when + S + V\nПросьба/приказ: told / asked + объект + (not) to + V1',
        note: 'В косвенном вопросе порядок слов как в обычном утверждении: She asked where I lived (НЕ where did I live!). А для просьб ("Open the door") работает инфинитив: She asked me to open the door.',
      },
      {
        title: 'Главные ловушки: say vs tell и порядок слов',
        formula: 'say (+ that) или say TO someone: He said (that)... / He said to me...\ntell + ОБЪЕКТ (кому?): He told ME (that)...\nНЕВЕРНО: He told that... / He said me...',
        note: 'Запомни пару: say — можно без адресата, tell — ВСЕГДА требует человека сразу после себя (told me, told the class). И не забудь убрать вопросительный знак в конце косвенного вопроса!',
      },
    ],
    examples: [
      {
        title: 'Перевод утверждения с маркером времени',
        task: 'Переведи в косвенную речь: Amina said to me, "I will send you the notes tomorrow."',
        steps: [
          'Меняем said to me на told me (или оставляем said to me).',
          'Местоимения: I -> she, you -> me.',
          'Сдвигаем модальный глагол: will -> would.',
          'Меняем маркер времени: tomorrow -> the next day (the following day).',
        ],
        answer: 'Amina told me (that) she would send me the notes the next day.',
      },
      {
        title: 'Перевод вопроса в косвенную речь',
        task: 'Переведи: The tutor asked, "Did you finish the task?"',
        steps: [
          'Это общий вопрос (без what/where) -> добавляем if или whether.',
          'Убираем вспомогательный глагол did и делаем прямой порядок слов: you -> I (или we).',
          'Сдвигаем Past Simple (finish) на шаг назад в Past Perfect -> had finished.',
        ],
        answer: 'The tutor asked if I had finished the task.',
      },
    ],
    flash: [
      {
        q: 'He ___ me that the deadline had been moved to Friday. (said / told)',
        a: 'told',
      },
      {
        q: '"I am working on the project." -> She said she ___ on the project.',
        a: 'was working',
      },
      {
        q: '"Where does he live?" -> She asked me where ___.',
        a: 'he lived',
      },
      {
        q: '"Don\'t be late!" -> The coach told us ___ late.',
        a: 'not to be',
      },
    ],
  },
  {
    id: 'en-gerund-inf',
    subjectId: 'english',
    title: 'Gerund vs Infinitive (-ing / to + V1)',
    subtitle: 'Когда после глагола ставить V-ing, когда to + V1, а когда оба меняют смысл',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Когда точно Gerund (V-ing)',
        formula: '1) Как подлежащее: Swimming is healthy.\n2) После ЛЮБОГО предлога (in, on, at, for, about, of, without): good AT coding, tired OF waiting\n3) После глаголов: enjoy, avoid, mind, finish, suggest, keep, admit, fancy, give up, look forward to',
        note: 'Суперловушка: в фразах look forward to и be used to слово "to" — это ПРЕДЛОГ, а не частица инфинитива! Поэтому после них всегда V-ing: I look forward to seeing you.',
      },
      {
        title: 'Когда точно Infinitive (to + V1)',
        formula: '1) Выразить цель ("чтобы"): I came here to study.\n2) После прилагательных: easy to understand, happy to help\n3) После глаголов: want, decide, hope, plan, promise, agree, refuse, manage, learn, offer, seem',
        note: 'А ещё после make / let + кто-то ставится голый инфинитив БЕЗ to: My mentor made me rewrite the intro (НЕ to rewrite).',
      },
      {
        title: 'Глаголы со сменой смысла (Stop / Remember / Forget / Try)',
        formula: 'stop + V-ing = бросить привычку | stop + to V1 = остановиться, чтобы сделать\nremember/forget + V-ing = помнить факт из прошлого | + to V1 = не забыть сделать дело\ntry + V-ing = поэкспериментировать | try + to V1 = приложить усилие',
        note: 'Пример на миллион: "I forgot to lock the door" (забыл закрыть — дверь открыта) vs "I\'ll never forget meeting you" (воспоминание о прошлом событии).',
      },
      {
        title: 'Главная ловушка: like/love vs would like',
        formula: 'like / love / hate + V-ing (вообще нравится): I love reading.\nwould like / would love + to V1 (хочу сейчас/вежливо): I\'d like to order.',
        note: 'Не перепутай suggest! После suggest НИКОГДА не ставится человек + to: "He suggested me to go" — ошибка. Нужно "He suggested going" или "He suggested that I go".',
      },
    ],
    examples: [
      {
        title: 'Предлог + глагол процесса',
        task: 'Раскрой скобки: "We are thinking of ___ (launch) a startup, and we hope ___ (find) investors soon."',
        steps: [
          'Первая часть: после предлога of всегда ставится герундий -> launching.',
          'Вторая часть: глагол hope выражает план/надежду на будущее -> инфинитив с to -> to find.',
        ],
        answer: 'We are thinking of launching a startup, and we hope to find investors soon.',
      },
      {
        title: 'Разница смысла в паре stop',
        task: 'Выбери форму: "He was tired of coding, so he stopped ___ (take) a short break."',
        steps: [
          'Он прекратил писать код ДЛЯ ТОГО, ЧТОБЫ сделать перерыв (цель).',
          'Когда действие — цель остановки, используем to + V1 -> to take.',
          'Если бы он бросил делать перерывы совсем, было бы stopped taking.',
        ],
        answer: 'to take',
      },
    ],
    flash: [
      {
        q: 'I look forward to ___ (hear) from you soon.',
        a: 'hearing (to здесь предлог)',
      },
      {
        q: 'Would you mind ___ (open) the window? It\'s hot in here.',
        a: 'opening (после mind всегда -ing)',
      },
      {
        q: 'They managed ___ (solve) the case before the deadline.',
        a: 'to solve',
      },
      {
        q: 'Please remember ___ (send) the email before you leave.',
        a: 'to send (будущее задание)',
      },
    ],
  },
  {
    id: 'en-relative',
    subjectId: 'english',
    title: 'Relative Clauses (who, which, that, whose, where)',
    subtitle: 'Как соединять два предложения через относительные местоимения без ошибок в запятых',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Выбор союзного слова',
        formula: 'who / that   -> люди (The student who/that won)\nwhich / that -> вещи и животные (The laptop which/that broke)\nwhose        -> чей / чья (The girl whose laptop crashed)\nwhere        -> место, где ("там"): The café where we study\nwhen         -> время: The day when we met',
        note: 'Whose заменяет his/her/their и всегда стоит перед существительным. Не путай whose (чей) и who\'s (who is / who has)!',
      },
      {
        title: 'Defining vs Non-defining (запятые решают всё!)',
        formula: 'Defining (без запятых): уточняет, КАКОЙ именно объект (нельзя выбросить)\n  "The guy who sits next to me is from Aktau."\nNon-defining (В ЗАПЯТЫХ): доп. факт к уже понятному объекту (можно выбросить)\n  "Narxoz University, which was founded in 1963, is in Almaty."',
        note: 'В Defining можно выкинуть who/which/that, если это объект (the book [that] I bought). В Non-defining слово that ЗАПРЕЩЕНО, и союз опускать нельзя!',
      },
      {
        title: 'Ловушка: which vs where (место как предмет или как локация)',
        formula: 'where = "в котором / там" (далее идёт S + V): The city where I grew up.\nwhich / that = "который" (как объект/подлежащее): The city which has 2M people.',
        note: 'Быстрая проверка: если можно подставить "in it / there", ставь where ("I live in it" -> where I live). Если само место является подлежащим или объектом глагола ("I visited it" -> which I visited), бери which!',
      },
      {
        title: 'Главная ловушка: лишнее местоимение',
        formula: 'НЕВЕРНО: The book which I bought IT is great.\nВЕРНО:   The book which I bought is great.',
        note: 'Русскоязычные студенты часто дублируют объект словом it/him/them в конце придаточного. Слово which/who уже играет роль этого объекта — второе слово лишнее!',
      },
    ],
    examples: [
      {
        title: 'Ловушка which vs where',
        task: 'Вставь which или where: "1) This is the library ___ I usually study. 2) This is the library ___ has free Wi-Fi."',
        steps: [
          'В первом случае: я учусь ТАМ (в ней) — дальше есть подлежащее I и нет предлога in -> where.',
          'Во втором случае: библиотека САМА имеет Wi-Fi (она подлежащее) -> which (или that).',
        ],
        answer: '1) where; 2) which (that).',
      },
      {
        title: 'Non-defining clause: запятые и запрет на that',
        task: 'Выбери верный вариант: "My laptop, ___ (that / which) I bought last month, already needs repair."',
        steps: [
          'Перед пропуском стоит запятая и конкретный предмет (My laptop) — это Non-defining relative clause.',
          'В конструкциях с запятыми слово that использовать нельзя.',
          'Выбираем which.',
        ],
        answer: 'which',
      },
    ],
    flash: [
      {
        q: 'That\'s the professor ___ lectures are always full of real cases. (чьи)',
        a: 'whose',
      },
      {
        q: 'Almaty, ___ is surrounded by mountains, is beautiful in autumn.',
        a: 'which (после запятой нельзя that)',
      },
      {
        q: 'This is the coworking space ___ our team met for the first time.',
        a: 'where',
      },
      {
        q: 'The spreadsheet ___ you sent me yesterday won\'t open.',
        a: 'which / that (или пропуск)',
      },
    ],
  },
  {
    id: 'en-used-to',
    subjectId: 'english',
    title: 'Used to / Be used to / Get used to',
    subtitle: 'Привычки в прошлом против состояния привычности сейчас и процесса привыкания',
    level: 'Грамматика B1',
    cards: [
      {
        title: '1. used to + V1 (раньше было, а сейчас нет)',
        formula: '+  S + used to + V1\n−  S + didn\'t use to + V1 (БЕЗ d!)\n?  Did + S + use to + V1?',
        note: 'Описывает прошлые привычки и состояния, которые уже закончились ("I used to live in a dorm" = раньше жил, а сейчас живу в квартире). Внимание: в настоящем времени "I use to" НЕ существует — для текущих привычек бери usually + Present Simple!',
      },
      {
        title: '2. be used to + V-ing / Noun (мне уже привычно)',
        formula: '+  S + am/is/are (was/were) + used to + V-ing / сущ.\n−  S + am not/isn\'t/aren\'t + used to + V-ing / сущ.\n?  Am/Is/Are + S + used to + V-ing / сущ.?',
        note: 'Здесь used — это прилагательное ("привыкший"), а to — предлог! Поэтому после него идёт существительное или V-ing: I\'m used to waking up at 7 a.m.',
      },
      {
        title: '3. get used to + V-ing / Noun (я в процессе привыкания)',
        formula: 'S + (am getting / will get / got) + used to + V-ing / сущ.',
        note: 'Get used to показывает сам переход от "тяжело/странно" к "привык": Don\'t worry, you\'ll get used to studying in English.',
      },
      {
        title: 'Главные ловушки: would vs used to и -ing',
        formula: '1) After used to (прошлое) -> V1 | After be/get used to -> V-ing!\n2) Отрицание прошлого: didn\'t use to (НЕ didn\'t used to)\n3) would + V1 (в значении "бывало") подходит ТОЛЬКО для действий, но НЕ для состояний (have, live, love, be)',
        note: 'Можно сказать "I used to have long hair", но НЕЛЬЗЯ "I would have long hair" — владение волосами это состояние, а не повторяющееся действие.',
      },
    ],
    examples: [
      {
        title: 'Различаем прошлое (V1) и привычку сейчас (V-ing)',
        task: 'Раскрой скобки: "1) Aset used to ___ (drink) 4 coffees a day. 2) Now he is used to ___ (drink) water instead."',
        steps: [
          'В первом предложении нет глагола be/get перед used to — речь о прошлой привычке -> ставим чистый глагол V1 -> drink.',
          'Во втором предложении стоит is used to (привык сейчас) — после предлога to нужен герундий -> drinking.',
        ],
        answer: '1) drink; 2) drinking.',
      },
      {
        title: 'Вопрос о прошлой привычке',
        task: 'Исправь ошибку: "Did you used to play basketball at school?"',
        steps: [
          'Вспомогательный глагол Did уже забрал на себя прошедшее время.',
          'Поэтому окончание -d у used убираем.',
        ],
        answer: 'Did you use to play basketball at school?',
      },
    ],
    flash: [
      {
        q: 'I\'m gradually getting used to ___ (speak) in front of the class.',
        a: 'speaking',
      },
      {
        q: 'She ___ (not / use) to like statistics, but now it\'s her favourite subject.',
        a: 'didn\'t use',
      },
      {
        q: 'It\'s noisy outside, but we ___ (be) used to the city traffic.',
        a: 'are',
      },
      {
        q: 'There ___ (used to / would) be an old bookstore on this corner.',
        a: 'used to (состояние, нельзя would)',
      },
    ],
  },
  {
    id: 'en-linking',
    subjectId: 'english',
    title: 'B1 Linking Words & Essay Phrases',
    subtitle: 'Слова-связки для контраста, причины и результата в эссе и устных ответах',
    level: 'Грамматика B1',
    cards: [
      {
        title: 'Контраст: Although / Even though vs Despite / In spite of',
        formula: 'Although / Even though / Though + S + V (полная основа)\nDespite / In spite of + Noun / V-ing / the fact that...\nHowever, / Nevertheless, (в начале нового предложения + запятая)',
        note: 'Главная грамматическая граница B1: после although нужно целое предложение с подлежащим и глаголом ("Although it rained..."), а после despite — просто слово или -ing ("Despite the rain...").',
      },
      {
        title: 'Причина: Because / Since / As vs Because of / Due to',
        formula: 'Because / Since / As + S + V ("Because the server crashed...")\nBecause of / Due to / Owing to + Noun / V-ing ("Because of the crash...")',
        note: 'Due to и because of работают точно так же, как despite: после них нельзя сразу писать "he was late", нужно "because of his lateness" или "because he was late".',
      },
      {
        title: 'Результат и добавление (для структуры эссе)',
        formula: 'Результат: Therefore, / Consequently, / As a result, (+ запятая) | ..., so ...\nДобавление: In addition, / Furthermore, / Moreover, (+ запятая)\nПример: For example, / For instance, / such as',
        note: 'В академическом письме (Academic Writing) в начале предложения используй Therefore, или As a result, вместо разговорного So, а для примеров в середине фразы отлично работает such as (без запятой перед списком).',
      },
      {
        title: 'Главные ловушки Linking Words',
        formula: '1) ОШИБКА: Although it was hard, BUT I passed -> НЕЛЬЗЯ и although, и but вместе!\n2) ОШИБКА: Despite OF the rain -> слово OF есть только в "in spite OF", у despite нет OF!\n3) Пунктуация: However, ... (после However всегда запятая)',
        note: 'Запомни два запрета на всю жизнь: никакого "despite of" и никакого "although ... but" в одном предложении!',
      },
    ],
    examples: [
      {
        title: 'Выбор связки контраста по структуре после пропуска',
        task: 'Вставь Although или Despite: "1) ___ the heavy traffic, we arrived on time. 2) ___ the traffic was heavy, we arrived on time."',
        steps: [
          'Смотрим, что идёт сразу после пропуска в первом предложении: the heavy traffic (просто существительное без глагола) -> ставим Despite.',
          'Во втором предложении после пропуска есть подлежащее (the traffic) и глагол (was) -> нужна союза-связка для полной основы -> Although.',
        ],
        answer: '1) Despite; 2) Although.',
      },
      {
        title: 'Исправление двойной ошибки в эссе',
        task: 'Найди и исправь 2 ошибки: "Despite of the high price, however many students bought the course."',
        steps: [
          'Ошибка 1: после despite никогда не ставится предлог of -> убираем of (или заменяем на In spite of).',
          'Ошибка 2: нельзя смешивать два контраста в одном предложении (despite + however) -> убираем however.',
        ],
        answer: 'Despite the high price, many students bought the course.',
      },
    ],
    flash: [
      {
        q: '___ having a busy schedule, she never misses her morning workout. (Although / Despite)',
        a: 'Despite (далее V-ing)',
      },
      {
        q: 'The flight was delayed ___ the snowstorm. (because / because of)',
        a: 'because of (далее существительное)',
      },
      {
        q: 'The data was incomplete. ___, we couldn\'t finish the analysis. (Поэтому)',
        a: 'Therefore / As a result',
      },
      {
        q: '___ it was late, we kept working on the presentation. (Although / In spite of)',
        a: 'Although (далее S + V)',
      },
    ],
  },
];
