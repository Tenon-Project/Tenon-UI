import {Terminal, ITerminalOptions} from "@xterm/xterm";

export function initTerminal(config: Partial<ITerminalOptions> = {}): Terminal {
  return new Terminal({
    convertEol: true,
    cursorBlink: true,
    macOptionIsMeta: true,
    theme: {
      background: '#272822',
      foreground: '#F8F8F2',
      cursor: '#F8F8F2',
      selectionBackground: 'rgba(248, 248, 242, 0.3)',
      black: '#272822',
      red: '#F92672',
      green: '#A6E22E',
      yellow: '#F4BF75',
      blue: '#66D9EF',
      magenta: '#AE81FF',
      cyan: '#A1EFE4',
      white: '#F8F8F2',
      brightBlack: '#75715E',
      brightRed: '#F92672',
      brightGreen: '#A6E22E',
      brightYellow: '#F4BF75',
      brightBlue: '#66D9EF',
      brightMagenta: '#AE81FF',
      brightCyan: '#A1EFE4',
      brightWhite: '#F8F8F2',
    },
    ...config
  })
}
