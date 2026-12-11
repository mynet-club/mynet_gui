export type AiPresetCategoryId = 'llm' | 'coding' | 'multimodal' | 'dev'

export interface AiPresetCategory {
  id: AiPresetCategoryId
  label: string
}

export interface AiDomainPreset {
  id: string
  name: string
  subtitle: string
  category: AiPresetCategoryId
  domains: string[]
}

export const AI_PRESET_CATEGORIES: AiPresetCategory[] = [
  { id: 'llm', label: '主流大模型' },
  { id: 'coding', label: 'AI 编程与 IDE' },
  { id: 'multimodal', label: '多模态与效率' },
  { id: 'dev', label: '开发者平台' }
]

export const AI_DOMAIN_PRESETS: AiDomainPreset[] = [
  {
    id: 'claude',
    name: 'Claude (Anthropic)',
    subtitle: 'claude.ai · anthropic.com · MCP',
    category: 'llm',
    domains: [
      'anthropic.com',
      'claude.ai',
      'claude.com',
      'claude.dev',
      'claudeusercontent.com',
      'claudemcpclient.com',
      'claudemcpcontent.com'
    ]
  },
  {
    id: 'openai',
    name: 'ChatGPT / Sora (OpenAI)',
    subtitle: 'chatgpt.com · openai.com · sora.com',
    category: 'llm',
    domains: [
      'openai.com',
      'chatgpt.com',
      'chat.com',
      'sora.com',
      'oaistatic.com',
      'oaiusercontent.com'
    ]
  },
  {
    id: 'gemini',
    name: 'Gemini / AI Studio (Google AI)',
    subtitle: 'gemini.google.com · aistudio.google.com',
    category: 'llm',
    domains: [
      'gemini.google.com',
      'gemini.google',
      'aistudio.google.com',
      'ai.studio',
      'ai.google.dev',
      'ai.google',
      'generativelanguage.googleapis.com',
      'deepmind.google',
      'deepmind.com',
      'notebooklm.google',
      'notebook.google',
      'labs.google'
    ]
  },
  {
    id: 'xai',
    name: 'Grok (xAI)',
    subtitle: 'grok.com · x.ai',
    category: 'llm',
    domains: ['x.ai', 'grok.com', 'grok.x.ai']
  },
  {
    id: 'perplexity',
    name: 'Perplexity',
    subtitle: 'perplexity.ai · pplx.ai',
    category: 'llm',
    domains: ['perplexity.ai', 'pplx.ai', 'perplexityapi.com']
  },
  {
    id: 'huggingface',
    name: 'Hugging Face',
    subtitle: 'huggingface.co · hf.co · 模型仓库',
    category: 'llm',
    domains: ['huggingface.co', 'hf.co', 'huggingface.tech', 'cdn-lfs.huggingface.co']
  },
  {
    id: 'cursor',
    name: 'Cursor',
    subtitle: 'cursor.com · cursor.sh · cursorapi.com',
    category: 'coding',
    domains: ['cursor.com', 'cursor.sh', 'cursorapi.com']
  },
  {
    id: 'github',
    name: 'GitHub & Copilot',
    subtitle: 'github.com · ghcr.io · githubcopilot.com',
    category: 'coding',
    domains: [
      'github.com',
      'githubusercontent.com',
      'githubassets.com',
      'github.io',
      'github.blog',
      'ghcr.io',
      'githubcopilot.com',
      'copilot.github.com'
    ]
  },
  {
    id: 'windsurf',
    name: 'Windsurf / Codeium',
    subtitle: 'windsurf.com · codeium.com',
    category: 'coding',
    domains: ['windsurf.com', 'codeium.com']
  },
  {
    id: 'replit-tabnine',
    name: 'Replit / Tabnine',
    subtitle: 'replit.com · tabnine.com',
    category: 'coding',
    domains: ['replit.com', 'replit.dev', 'tabnine.com']
  },
  {
    id: 'model-apis',
    name: '海外模型与 API 聚合',
    subtitle: 'OpenRouter · Mistral · Groq · Cohere · Poe',
    category: 'llm',
    domains: [
      'openrouter.ai',
      'mistral.ai',
      'cohere.com',
      'groq.com',
      'together.ai',
      'fireworks.ai',
      'poe.com'
    ]
  },
  {
    id: 'image-ai',
    name: '图像与视频 AI',
    subtitle: 'Midjourney · Stability · Runway · Ideogram',
    category: 'multimodal',
    domains: [
      'midjourney.com',
      'stability.ai',
      'runwayml.com',
      'runway.com',
      'ideogram.ai',
      'leonardo.ai'
    ]
  },
  {
    id: 'audio-video-ai',
    name: '音频与生成视频 AI',
    subtitle: 'Suno · Udio · ElevenLabs · Luma · HeyGen',
    category: 'multimodal',
    domains: [
      'luma.ai',
      'lumalabs.ai',
      'pika.art',
      'heygen.com',
      'suno.com',
      'udio.com',
      'elevenlabs.io'
    ]
  },
  {
    id: 'productivity-ai',
    name: 'AI 协作与翻译',
    subtitle: 'Notion · Figma · DeepL · Grammarly',
    category: 'multimodal',
    domains: ['notion.so', 'notion.site', 'figma.com', 'deepl.com', 'grammarly.com']
  },
  {
    id: 'code-registries',
    name: '代码托管与包仓库',
    subtitle: 'GitLab · npm · PyPI · Docker · Go · Crates',
    category: 'dev',
    domains: [
      'gitlab.com',
      'bitbucket.org',
      'npmjs.com',
      'registry.npmjs.org',
      'pypi.org',
      'pythonhosted.org',
      'docker.com',
      'docker.io',
      'hub.docker.com',
      'pkg.go.dev',
      'proxy.golang.org',
      'crates.io',
      'maven.org'
    ]
  },
  {
    id: 'cloud-dev',
    name: '云部署与后端服务',
    subtitle: 'Vercel · Netlify · Cloudflare · Supabase · Fly.io',
    category: 'dev',
    domains: [
      'vercel.com',
      'vercel.app',
      'netlify.com',
      'cloudflare.com',
      'supabase.com',
      'supabase.co',
      'firebase.com',
      'fly.io',
      'railway.app',
      'render.com',
      'neon.tech'
    ]
  },
  {
    id: 'dev-docs',
    name: '技术文档与社区',
    subtitle: 'Stack Overflow · MDN · Read the Docs',
    category: 'dev',
    domains: [
      'stackoverflow.com',
      'developer.mozilla.org',
      'readthedocs.io',
      'developers.google.com',
      'learn.microsoft.com'
    ]
  }
]

export function normalizeDomainEntry(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^\*\./, '')
    .replace(/^\./, '')
    .replace(/\.$/, '')
}

export function isDomainCovered(target: string, list: string[]): boolean {
  const normTarget = normalizeDomainEntry(target)
  if (!normTarget) return false
  for (const item of list) {
    const normItem = normalizeDomainEntry(item)
    if (!normItem) continue
    if (normTarget === normItem || normTarget.endsWith(`.${normItem}`)) {
      return true
    }
  }
  return false
}

export function presetCloudCoverage(
  preset: AiDomainPreset,
  cloudDomains: string[]
): { covered: number; total: number } {
  const total = preset.domains.length
  let covered = 0
  for (const d of preset.domains) {
    if (isDomainCovered(d, cloudDomains)) covered++
  }
  return { covered, total }
}

export function isPresetEnabled(
  preset: AiDomainPreset,
  cloudDomains: string[],
  customAccel: string[],
  customDirect: string[]
): boolean {
  if (!preset.domains.length) return false
  let anyActive = false
  for (const d of preset.domains) {
    if (isDomainCovered(d, customDirect)) {
      return false
    }
    if (isDomainCovered(d, cloudDomains) || isDomainCovered(d, customAccel)) {
      anyActive = true
    }
  }
  return anyActive
}

export function togglePresetDomains(
  preset: AiDomainPreset,
  enable: boolean,
  cloudDomains: string[],
  customAccel: string[],
  customDirect: string[]
): { customAccel: string[]; customDirect: string[] } {
  const presetSet = new Set(preset.domains.map(normalizeDomainEntry))
  const nextAccel = customAccel.filter((d) => !presetSet.has(normalizeDomainEntry(d)))
  const nextDirect = customDirect.filter((d) => !presetSet.has(normalizeDomainEntry(d)))

  if (enable) {
    for (const d of preset.domains) {
      if (!isDomainCovered(d, cloudDomains) && !isDomainCovered(d, nextAccel)) {
        nextAccel.push(d)
      }
    }
  } else {
    for (const d of preset.domains) {
      if (isDomainCovered(d, cloudDomains) && !isDomainCovered(d, nextDirect)) {
        nextDirect.push(d)
      }
    }
  }

  return { customAccel: nextAccel, customDirect: nextDirect }
}
