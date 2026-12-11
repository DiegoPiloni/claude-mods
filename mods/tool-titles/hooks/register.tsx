import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Titles } from '../types'

const titles = atom({ plugin: 'tool-titles', key: 'titles' } as const, {} as Titles)

// Keys of the tool.call event that are not the tool's own arguments.
const ENVELOPE = new Set(['tool', 'tool_use_id', 'consent', 'agentId', 'requestMeta'])
const KEEP = 300

// Rows that already asked Haiku for a title in this load of the module.
const asked = new Set<string>()

const clean = (text: string) =>
  (text.trim().split('\n')[0] ?? '').replace(/^["'`*\s]+|["'`*\s.]+$/g, '').slice(0, 90)

type Engine = EngineInterface

const save = ($: Engine, id: string, title: string) =>
  update($, titles, (m): Titles => {
    const next: Titles = {}
    for (const k of Object.keys(m).slice(-(KEEP - 1))) next[k] = m[k] as string
    next[id] = title
    return next
  })

const argsOf = (input: unknown): Record<string, unknown> => {
  const args: Record<string, unknown> = {}
  if (typeof input === 'object' && input !== null)
    for (const [k, v] of Object.entries(input)) if (!ENVELOPE.has(k)) args[k] = v
  return args
}

const askHaiku = ($: Engine, id: string, tool: string, args: Record<string, unknown>) => {
  if (asked.has(id)) return Promise.resolve(undefined)
  asked.add(id)
  return $.model
    .complete({
      model: 'haiku',
      maxTokens: 40,
      timeoutMs: 6000,
      system: 'You write short titles for tool calls an AI coding agent makes. Reply with the title only: one line, at most 10 words, plain English, start with a verb, no quotes, no final period.',
      prompt: `Tool: ${tool}\nInput: ${JSON.stringify(args).slice(0, 2500)}`,
    })
    .then(r => (r.isAnswered && r.text.trim() ? save($, id, clean(r.text)) : undefined))
    .catch(() => undefined)
}

const onTerminal = async ($: Engine) =>
  (await $.session.surfaces().catch((): readonly string[] => [])).includes('terminal')

// A title for a row: the saved one, the row's own description (saved too,
// for rows that never pass through tool.call, such as REPL scripts), or one
// asked of Haiku, which redraws the row when it lands.
const titleFor = async ($: Engine, id: string, tool: string, input: unknown) => {
  const saved = (await read($, titles))[id]
  if (saved) return saved
  const args = argsOf(input)
  const given = typeof args.description === 'string' ? clean(args.description) : ''
  if (given) {
    void save($, id, given)
    return given
  }
  void askHaiku($, id, tool, args)
  return undefined
}

export const register: Register = on => {

  on('tool.call', async ($, e, next) => {
    const id = e.tool_use_id
    // Commands a REPL script runs (ids "repl_…") draw no row a mod can title.
    if (!id || id.startsWith('repl_')) return next(e)
    // Titles show in the terminal only. With no terminal, do not ask Haiku.
    if (!(await onTerminal($))) return next(e)

    const args = argsOf(e)
    // A description the model already wrote costs nothing: use it.
    const given = typeof args.description === 'string' ? args.description : ''
    const titling = given ? save($, id, clean(given)) : askHaiku($, id, e.tool, args)

    // The tool runs at the same time as the title request.
    const ran = await next(e)
    await titling
    return ran
  }).catch(($, e, next) => next(e)) // a failed title never blocks the tool

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    // Terminal Claude Code only: Claude Desktop and other surfaces keep their own row.
    if (e.surface !== 'terminal') return next(e)

    // A Poll call (the wait after a REPL script) draws only a blank line in the
    // terminal, which can fall between a title and its commands: draw nothing.
    // A Poll that errored or was cut keeps its row.
    if (e.props.tool === 'Poll' && !e.props.isErrored && !e.props.isInterrupted) {
      const { Box } = $.ui.resolve(e)
      return <Box />
    }

    const id = e.props.tool_use_id
    const title = await titleFor($, id, e.props.tool, e.props.input)
    const row = await next(e)

    if (!title) return row

    const { Box, Text } = $.ui.resolve(e)
    const line = <Text color="suggestion" italic>▸ {title}</Text>

    // The terminal draws a REPL row empty and the script's commands as rows
    // of their own below it: show the title with a blank line above, and no
    // pull-up, which would draw the next row over the title.
    if (e.props.tool === 'REPL') {
      return (
        <Box flexDirection="column" marginTop={1}>
          {line}
          {row}
        </Box>
      )
    }

    // A row the engine draws itself opens with a blank margin line. Put the
    // title above that line, then pull the row up by one so no gap stays.
    const isEngineRow = typeof row === 'object' && row !== null && (row as { type?: unknown }).type === 'engine'
    if (isEngineRow) {
      return (
        <Box flexDirection="column" marginTop={1}>
          {line}
          <Box flexDirection="column" marginTop={-1}>{row}</Box>
        </Box>
      )
    }

    // A row a mod draws (such as prismantis) has no margin of its own: add
    // the blank line above the title so it never touches the output above.
    return (
      <Box flexDirection="column" marginTop={1}>
        {line}
        {row}
      </Box>
    )
  })

}
