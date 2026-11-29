// Output of the claude-statusline command, byte for byte, markers included. A cost of the
// wrong type in its input gave it a warning row. Each line ends with its newline, as printed.

/** Printed for a 160-column terminal: every marker. */
export const WIDE = [
  '📁 \x1b[97m.\x1b[0m \x1b[2m│\x1b[0m 🌿 \x1b[92mstatus-line\x1b[0m \x1b[2m│\x1b[0m \x1b[92m+182\x1b[0m \x1b[91m-47\x1b[0m \x1b[2m│\x1b[0m \x1b[96m#42\x1b[0m \x1b[92m✓\x1b[0m\n',
  '\x1b[38;2;140;194;74m★\x1b[0m  \x1b[96m\x1b[1mOpus 5 1M \x1b[2m·\x1b[0m\x1b[96m\x1b[1m high\x1b[0m \x1b[2m│\x1b[0m \x1b[2m5h\x1b[0m \x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[0m \x1b[38;2;140;194;74m5%\x1b[0m \x1b[2mnow\x1b[0m \x1b[2m│\x1b[0m \x1b[2m7d\x1b[0m \x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[0m \x1b[38;2;140;194;74m58%\x1b[0m \x1b[2mnow\x1b[0m\x1b]7777;claude-statusline/1;slot=fable\x07\n',
  '📜 \x1b[48;2;55;55;55;38;2;140;194;74m█▌    \x1b[0m \x1b[38;2;140;194;74m26%\x1b[0m \x1b[2m263.7K\x1b[0m \x1b[2m│\x1b[0m 💾 \x1b[92m93%\x1b[0m \x1b[2mwarm\x1b[0m \x1b[92m\x1b]7777;claude-statusline/1;cache-exp=1795961314\x076m\x1b]7777;claude-statusline/1;end\x07\x1b[0m\x1b[2m/1h\x1b[0m \x1b[91mmiss 1\x1b[0m \x1b[2m(tools)\x1b[0m \x1b[2m│\x1b[0m ⏳ \x1b[95m16m\x1b[0m\n',
  '\x1b]7777;claude-statusline/1;row=warn\x07\x1b[93m❗ cost.total_cost_usd\x1b[0m\n',
].join('')

/** Printed for a 60-column terminal: the budget line cut, its slot marker dropped. */
export const CUT = [
  '📁 \x1b[97m.\x1b[0m \x1b[2m│\x1b[0m 🌿 \x1b[92mstatus-line\x1b[0m \x1b[2m│\x1b[0m \x1b[92m+182\x1b[0m \x1b[91m-47\x1b[0m \x1b[2m│\x1b[0m \x1b[96m#42\x1b[0m \x1b[92m✓\x1b[0m\n',
  '\x1b[38;2;140;194;74m★\x1b[0m  \x1b[96m\x1b[1mOpus 5 1M \x1b[2m·\x1b[0m\x1b[96m\x1b[1m high\x1b[0m \x1b[2m│\x1b[0m \x1b[2m5h\x1b[0m \x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m▀\x1b[0m \x1b[38;2;140;194;74m5%\x1b[0m \x1b[2m│\x1b[0m \x1b[2m7d\x1b[0m \x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;140;194;74;48;2;40;80;130m▀\x1b[38;2;55;55;55;48;2;40;80;130m\x1b[0m…\n',
  '📜 \x1b[48;2;55;55;55;38;2;140;194;74m█▌    \x1b[0m \x1b[38;2;140;194;74m26%\x1b[0m \x1b[2m│\x1b[0m 💾 \x1b[92m93%\x1b[0m \x1b[2mwarm\x1b[0m \x1b[92m\x1b]7777;claude-statusline/1;cache-exp=1795961314\x076m\x1b]7777;claude-statusline/1;end\x07\x1b[0m \x1b[91mmiss 1\x1b[0m \x1b[2m│\x1b[0m ⏳ \x1b[95m16m\x1b[0m\n',
  '\x1b]7777;claude-statusline/1;row=warn\x07\x1b[93m❗ cost.total_cost_usd\x1b[0m\n',
].join('')
