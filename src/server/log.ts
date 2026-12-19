export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

export interface Logger {
  info(msg: string, fields?: LogFields): void;
  warn(msg: string, fields?: LogFields): void;
  error(msg: string, fields?: LogFields): void;
}

export function createLogger(
  options: {
    write?: (line: string) => void;
    now?: () => Date;
  } = {},
): Logger {
  const write =
    options.write ??
    ((line: string) => {
      process.stdout.write(line + "\n");
    });
  const now = options.now ?? (() => new Date());

  const log = (level: LogLevel, msg: string, fields?: LogFields): void => {
    write(JSON.stringify({ ...fields, time: now().toISOString(), level, msg }));
  };

  return {
    info: (msg, fields) => log("info", msg, fields),
    warn: (msg, fields) => log("warn", msg, fields),
    error: (msg, fields) => log("error", msg, fields),
  };
}
