export type Titles = Record<string, string>

declare module 'claude-code' {
  interface PluginState {
    'tool-titles': { titles: Titles }
  }
}
