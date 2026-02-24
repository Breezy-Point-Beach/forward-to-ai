'use client'

export const MODELS = [
  { value: 'claude-sonnet-4-6', label: 'Claude Sonnet', provider: 'anthropic' },
  { value: 'claude-opus-4-6', label: 'Claude Opus', provider: 'anthropic' },
  { value: 'gpt-4o', label: 'GPT-4o', provider: 'openai' },
  { value: 'gpt-4o-mini', label: 'GPT-4o Mini', provider: 'openai' },
] as const

type Props = {
  value: string
  onChange: (model: string) => void
}

export default function ModelSelector({ value, onChange }: Props) {
  return (
    <div className="relative shrink-0">
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        className="bg-[#f5f5f5] border border-[#ddd] text-[#666] text-xs px-3 py-1.5 pr-6 rounded cursor-pointer hover:border-[#bbb] transition-colors"
      >
        {MODELS.map(m => (
          <option key={m.value} value={m.value}>{m.label}</option>
        ))}
      </select>
      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[#999] text-xs pointer-events-none">&#x25BE;</span>
    </div>
  )
}
