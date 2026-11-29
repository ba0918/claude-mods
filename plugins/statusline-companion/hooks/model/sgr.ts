// The colour codes the claude-statusline command writes, behind one switch: with colour off
// every code is empty and painted text is plain.

export const DIM = '2'
export const YELLOW = '93'
export const OK = '38;2;140;194;74'
export const WARN = '38;2;220;200;60'
export const ALERT = '38;2;220;60;60'
export const CRITICAL = `1;${ALERT}`
export const TRACK_FG = '38;2;55;55;55'
export const TRACK_BG = '48;2;55;55;55'
export const ELAPSED_BG = '48;2;40;80;130'

/** `text` painted with the SGR parameters `code`, then reset; plain with colour off. */
export function paint(colour: boolean, code: string, text: string): string {
  return colour ? `\x1b[${code}m${text}\x1b[0m` : text
}

/** Whether a text holds an SGR sequence: the command wrote it with colour on. */
export function hasColour(text: string): boolean {
  return /\x1b\[[0-9;]*m/.test(text)
}
