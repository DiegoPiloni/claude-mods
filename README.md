# claude-mods

A personal Claude Code plugin marketplace with mods (hooks modules that change the Claude Code interface).

## Mods

### tool-titles

Shows a short plain-English title above each tool call in terminal Claude Code. When the call has a `description`, the mod uses it. When the call has none, Haiku writes a title of at most 10 words.

- Terminal only: Claude Desktop, VS Code and mobile show their normal rows, and the mod does not ask Haiku for titles there.
- REPL scripts: the title shows above the commands of the script.
- Empty Poll rows are hidden in the terminal, so no blank line falls between a title and its commands.

## Install

```
/plugin marketplace add DiegoPiloni/claude-mods
/plugin install tool-titles@claude-mods
```

Then run `/reload-plugins` or start a new session.
