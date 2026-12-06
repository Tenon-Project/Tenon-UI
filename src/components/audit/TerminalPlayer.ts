/**
 * TerminalPlayer — asciinema v2 cast 回放控制器。
 *
 * 解析 asciinema v2 格式录制文件，驱动 xterm.js 终端按时间戳回放。
 * 支持播放/暂停、倍速 (0.5x-4x)、拖动进度条、跳转到指定时间点。
 *
 * asciinema v2 格式：
 *   首行: {"version":2,"width":80,"height":24,"timestamp":1234567890,"env":{...}}
 *   后续: [elapsed_seconds, "o", "output_data"]   — 输出事件
 *         [elapsed_seconds, "r", {"cols":N,"rows":N}] — resize 事件
 */
import { Terminal } from "@xterm/xterm";

export interface CastHeader {
  version: number;
  width: number;
  height: number;
  timestamp: number;
  env?: Record<string, string>;
}

export interface CastEvent {
  time: number;       // 相对开始的秒数
  type: "o" | "r";    // output / resize
  data: string | { cols: number; rows: number };
}

export interface CastFile {
  header: CastHeader;
  events: CastEvent[];
  duration: number;   // 总时长（秒）
}

/**
 * 解析 asciinema v2 cast 文件内容。
 */
export function parseCast(content: string): CastFile | null {
  try {
    const lines = content.split("\n").filter((l) => l.trim());
    if (lines.length === 0) return null;

    const header = JSON.parse(lines[0]) as CastHeader;
    if (header.version !== 2) {
      console.warn("Unsupported cast version:", header.version);
    }

    const events: CastEvent[] = [];
    let maxTime = 0;

    for (let i = 1; i < lines.length; i++) {
      try {
        const event = JSON.parse(lines[i]);
        if (Array.isArray(event) && event.length >= 3) {
          const [time, type, data] = event;
          if (type === "o" || type === "r") {
            events.push({ time, type, data });
            if (time > maxTime) maxTime = time;
          }
        }
      } catch {
        // 跳过无法解析的行
      }
    }

    return { header, events, duration: maxTime };
  } catch (e) {
    console.error("Failed to parse cast file:", e);
    return null;
  }
}

/**
 * 终端回放控制器。
 *
 * 用法：
 *   const player = new TerminalPlayer(terminal, castFile);
 *   player.play();
 *   player.seekTo(10.5);  // 跳转到 10.5 秒
 *   player.setSpeed(2.0);  // 2 倍速
 *   player.pause();
 */
export class TerminalPlayer {
  private terminal: Terminal;
  private cast: CastFile;
  private speed: number = 1.0;
  private playing: boolean = false;
  private currentTime: number = 0;
  private eventIndex: number = 0;
  private timerId: number | null = null;
  private lastTickTime: number = 0;

  onTimeUpdate?: (time: number, duration: number) => void;
  onEnded?: () => void;
  // 回调：当前事件（用于命令高亮联动）
  onEvent?: (event: CastEvent, index: number) => void;

  constructor(terminal: Terminal, cast: CastFile) {
    this.terminal = terminal;
    this.cast = cast;
    this.terminal.resize(cast.header.width, cast.header.height);
  }

  /** 播放。 */
  play(): void {
    if (this.playing) return;
    if (this.currentTime >= this.cast.duration) {
      this.seekTo(0);
    }
    this.playing = true;
    this.lastTickTime = performance.now();
    this.tick();
  }

  /** 暂停。 */
  pause(): void {
    this.playing = false;
    if (this.timerId !== null) {
      cancelAnimationFrame(this.timerId);
      this.timerId = null;
    }
  }

  /** 切换播放/暂停。 */
  toggle(): void {
    if (this.playing) this.pause();
    else this.play();
  }

  /** 跳转到指定时间点（秒）。 */
  seekTo(time: number): void {
    const wasPlaying = this.playing;
    this.pause();
    this.terminal.reset();
    this.currentTime = Math.max(0, Math.min(time, this.cast.duration));

    this.eventIndex = 0;
    for (let i = 0; i < this.cast.events.length; i++) {
      const event = this.cast.events[i];
      if (event.time > this.currentTime) {
        this.eventIndex = i;
        break;
      }
      this.applyEvent(event);
      this.eventIndex = i + 1;
    }

    this.notifyTimeUpdate();
    if (wasPlaying) this.play();
  }

  /** 设置倍速 (0.5x - 4x)。 */
  setSpeed(speed: number): void {
    this.speed = Math.max(0.25, Math.min(8.0, speed));
  }

  /** 获取当前播放时间。 */
  getCurrentTime(): number {
    return this.currentTime;
  }

  /** 获取总时长。 */
  getDuration(): number {
    return this.cast.duration;
  }

  /** 是否正在播放。 */
  isPlaying(): boolean {
    return this.playing;
  }

  /** 销毁播放器。 */
  destroy(): void {
    this.pause();
  }

  private tick = (): void => {
    if (!this.playing) return;

    const now = performance.now();
    const deltaReal = (now - this.lastTickTime) / 1000; // 真实流逝秒数
    this.lastTickTime = now;
    this.currentTime += deltaReal * this.speed;

    while (this.eventIndex < this.cast.events.length) {
      const event = this.cast.events[this.eventIndex];
      if (event.time > this.currentTime) break;
      this.applyEvent(event);
      if (this.onEvent) this.onEvent(event, this.eventIndex);
      this.eventIndex++;
    }

    this.notifyTimeUpdate();

    if (this.currentTime >= this.cast.duration) {
      this.playing = false;
      if (this.onEnded) this.onEnded();
      return;
    }

    this.timerId = requestAnimationFrame(this.tick);
  };

  private applyEvent(event: CastEvent): void {
    if (event.type === "o") {
      this.terminal.write(event.data as string);
    } else if (event.type === "r") {
      const resize = event.data as { cols: number; rows: number };
      try {
        this.terminal.resize(resize.cols, resize.rows);
      } catch {
        // resize 可能失败（尺寸太小等），忽略
      }
    }
  }

  private notifyTimeUpdate(): void {
    if (this.onTimeUpdate) {
      this.onTimeUpdate(this.currentTime, this.cast.duration);
    }
  }
}
