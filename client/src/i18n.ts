/** Interface text. English is the key, so untranslated text still reads. */
const RU: Record<string, string> = {
  // library
  'arXiv link or ID': 'Ссылка arXiv или номер',
  Paste: 'Вставить',
  'Add paper': 'Добавить статью',
  'This paper has no HTML version': 'У этой статьи нет HTML-версии',
  'All papers, latest first': 'Все статьи, сначала новые',
  'Reading list': 'Список чтения',
  Setup: 'Настройка',
  'Paste an arXiv link above, or start with one of these': 'Вставьте ссылку arXiv или начните с одной из этих статей',
  'Drag to reorder': 'Перетащите, чтобы изменить порядок',
  'Confirm delete': 'Удалить?',
  'Has notes': 'Есть заметки',
  'to read': 'не начата',
  reading: 'читаю',
  done: 'прочитана',
  'Number on the reading list': 'Номер в списке чтения',
  'Last opened': 'Открывали',
  // reader
  Library: 'Библиотека',
  'Back to library': 'В библиотеку',
  'Text size': 'Размер текста',
  'Focus mode': 'Режим фокуса',
  Notes: 'Заметки',
  'Highlights and lookups': 'Выделения и разговоры',
  Lookup: 'Разговор',
  'Back to where you were': 'Вернуться назад',
  Highlight: 'Выделить',
  'Drill down': 'Разобраться',
  'Remove highlight': 'Убрать выделение',
  'Open reference': 'Открыть источник',
  'In your library': 'Уже в библиотеке',
  'Add to library': 'Добавить в библиотеку',
  'No readable arXiv version found': 'Читаемой версии на arXiv не нашлось',
  // conversation
  'Saving to Notion': 'Сохраняю в Notion',
  'Saved to Notion — open': 'Сохранено, открыть в Notion',
  'Save to Notion': 'Сохранить в Notion',
  Delete: 'Удалить',
  Close: 'Закрыть',
  'What to read next': 'Что читать дальше',
  'Asked what to read next': 'Вопрос: что читать дальше',
  Thinking: 'Думает',
  'Something went wrong': 'Что-то пошло не так',
  'Notion is no longer connected. Connect it again in setup.': 'Notion больше не подключён. Подключите его снова в настройке.',
  Message: 'Сообщение',
  'Leave empty to explain selection': 'Оставьте пустым, чтобы получить объяснение',
  'Explain selection': 'Объяснить выделенное',
  Send: 'Отправить',
  // notes
  Saving: 'Сохраняю',
  'Hide questions': 'Скрыть вопросы',
  'Show questions': 'Показать вопросы',
  'Finished — tap to reopen': 'Прочитана, нажмите, чтобы вернуть',
  'Mark paper as finished': 'Отметить прочитанной',
  'Start writing…': 'Начните писать…',
  // setup
  'Read arXiv papers and select anything you don’t follow to get it explained in place.':
    'Читайте статьи arXiv и выделяйте непонятное: объяснение появится прямо в тексте.',
  Language: 'Язык',
  'Explanations come in this language. Papers stay in English.': 'На этом языке будут объяснения. Сами статьи остаются на английском.',
  'Who explains': 'Кто объясняет',
  Agent: 'Агент',
  'Your agent': 'Ваш агент',
  'Checking that {name} answers…': 'Проверяю, отвечает ли {name}…',
  '{name} answers, using the account it is already signed in to.': '{name} отвечает. Используется аккаунт, в который он уже вошёл.',
  'No agent found on the computer running Paper Reader. Install Claude Code, Codex, Antigravity, OpenCode or another agent that speaks ACP, sign in to it, then restart Paper Reader.':
    'На компьютере с Paper Reader не нашлось агента. Установите Claude Code, Codex, Antigravity, OpenCode или другой агент с поддержкой ACP, войдите в него и перезапустите Paper Reader.',
  '{name} did not answer. Open it in a terminal on the computer running Paper Reader and make sure it is signed in, or pick another model.':
    '{name} не ответил. Откройте его в терминале на компьютере с Paper Reader и проверьте, что вход выполнен, или выберите другую модель.',
  '{name} did not answer. Open it in a terminal on the computer running Paper Reader and make sure it is signed in.':
    '{name} не ответил. Откройте его в терминале на компьютере с Paper Reader и проверьте, что вход выполнен.',
  'The Paper Reader server did not answer.': 'Сервер Paper Reader не ответил.',
  Model: 'Модель',
  'Check again': 'Проверить снова',
  'About you': 'О вас',
  'Optional. What do you already know well? Explanations will compare new ideas to it.':
    'По желанию. Что вы уже хорошо знаете? Объяснения будут сравнивать новое с этим.',
  'Backend developer, comfortable with databases and basic statistics. New to machine learning.':
    'Бэкенд-разработчик, знаю базы данных и основы статистики. В машинном обучении новичок.',
  'Conversations can be saved to your Notion with the cloud button.': 'Разговоры можно сохранять в Notion кнопкой с облаком.',
  'Stop using Notion': 'Отключить Notion',
  'Optional. Keep conversations in Notion. Notion asks for your permission, then two private databases appear there: Papers and Lookups.':
    'По желанию. Сохраняйте разговоры в Notion. Notion спросит разрешение, а потом в нём появятся две закрытые базы: Papers и Lookups.',
  'Notion did not connect. Try again.': 'Notion не подключился. Попробуйте ещё раз.',
  'Connect Notion': 'Подключить Notion',
  'Connecting…': 'Подключаю…',
  'Your answers were not saved. Try again.': 'Ответы не сохранились. Попробуйте ещё раз.',
  'Start reading': 'Начать читать',
  Save: 'Сохранить',
  Checking: 'Проверяю',
  Connected: 'Подключено',
};

/** Languages offered in setup. Explanations can come in any of them; the interface has English and Russian. */
export const LANGUAGES = ['en', 'ru', 'uk', 'kk', 'de', 'es', 'fr', 'it', 'pt', 'pl', 'tr', 'zh', 'ja', 'ko'];
export const ownName = (code: string) => {
  const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
  return name[0].toLocaleUpperCase(code) + name.slice(1);
};

/** The browser's language when it is one we offer. */
export const guess = () => LANGUAGES.find((l) => navigator.language.toLowerCase().split('-')[0] === l) ?? 'en';

let language = localStorage.getItem('language') ?? guess();
document.documentElement.lang = isRussian() ? 'ru' : 'en';

export function isRussian() {
  return language.split('-')[0] === 'ru';
}
export function setLanguage(code: string) {
  language = code;
  localStorage.setItem('language', code);
  document.documentElement.lang = isRussian() ? 'ru' : 'en';
}

export const t = (text: string, name = '') => ((isRussian() && RU[text]) || text).replace('{name}', name);
