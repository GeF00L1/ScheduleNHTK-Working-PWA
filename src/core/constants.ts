export const AppConstants = {
  /** Официальный сайт расписания колледжа (Punycode для `расписание.нхтк.рф`). */
  scheduleBaseUrl: 'https://xn--80aapkb3algkc.xn--j1afpl.xn--p1ai',

  /** Человекочитаемое доменное имя сайта расписания для отображения в UI. */
  scheduleDisplayHost: 'расписание.нхтк.рф',

  /** Часовой пояс расписания колледжа (UTC+7). */
  scheduleTimezone: 'Asia/Novosibirsk',

  /** Текущая версия приложения (синхронизирована с мобильной версией v1.6.3+12). */
  appVersionName: '1.6.3',
  appBuildNumber: 12,
  appVersion: '1.6.3+12',

  /** Репозитории GitHub проекта. */
  githubOwner: 'GeF00L1',
  githubRepo: 'ScheduleNHTK-Working',
  pwaGithubRepo: 'ScheduleNHTK-Working-PWA',
  githubApiBaseUrl: 'https://api.github.com',
  githubWebRepoUrl: 'https://github.com/GeF00L1/ScheduleNHTK-Working',
  pwaGithubWebRepoUrl: 'https://github.com/GeF00L1/ScheduleNHTK-Working-PWA',
} as const;
