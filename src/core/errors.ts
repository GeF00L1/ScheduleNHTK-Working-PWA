/**
 * Ошибки приложения с понятными пользователю сообщениями на русском языке.
 * Точный порт `lib/core/errors.dart`.
 */

export class AppError extends Error {
  readonly userMessage: string;
  readonly originalMessage?: string;

  constructor(userMessage: string, originalMessage?: string) {
    super(userMessage);
    this.name = 'AppError';
    this.userMessage = userMessage;
    this.originalMessage = originalMessage;
  }
}

export class NetworkError extends AppError {
  constructor(
    message = 'Нет подключения к интернету. Проверьте соединение.',
    originalMessage?: string,
  ) {
    super(message, originalMessage);
    this.name = 'NetworkError';
  }
}

export class SslError extends AppError {
  constructor(
    message = 'Ошибка защищённого соединения (SSL) с сайтом расписания.',
  ) {
    super(message);
    this.name = 'SslError';
  }
}

export class ServerError extends AppError {
  constructor(
    message = 'Сайт колледжа временно недоступен. Попробуйте обновить позже.',
  ) {
    super(message);
    this.name = 'ServerError';
  }
}

export class ParseError extends AppError {
  constructor(
    message = 'Не удалось прочитать страницу расписания. Возможно, сайт колледжа изменился.',
  ) {
    super(message);
    this.name = 'ParseError';
  }
}

export class TimeoutError extends AppError {
  constructor(message = 'Сервер долго не отвечает. Проверьте соединение.') {
    super(message);
    this.name = 'TimeoutError';
  }
}

export function mapException(err: unknown): AppError {
  if (err instanceof AppError) return err;
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('abort') || lower.includes('timeout')) {
    return new TimeoutError();
  }
  if (lower.includes('ssl') || lower.includes('certificate') || lower.includes('tls')) {
    return new SslError();
  }
  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed')
  ) {
    return new NetworkError(
      'Не удалось подключиться к сайту расписания. Проверьте интернет-соединение.',
      raw,
    );
  }
  return new ServerError(`Произошла ошибка загрузки расписания (${raw}).`);
}
