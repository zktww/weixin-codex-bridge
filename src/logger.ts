import fs from "node:fs";
import path from "node:path";

export class Logger {
  constructor(private readonly filePath: string) {}

  info(message: string): void {
    this.write("INFO", message);
  }

  warn(message: string): void {
    this.write("WARN", message);
  }

  error(message: string): void {
    this.write("ERROR", message);
  }

  private write(level: string, message: string): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true, mode: 0o700 });
    const line = `${new Date().toISOString()} ${level} ${message}\n`;
    fs.appendFileSync(this.filePath, line, { encoding: "utf8", mode: 0o600 });
    if (process.env.CODEX_WEIXIN_FOREGROUND === "1") {
      process.stderr.write(line);
    }
  }
}
