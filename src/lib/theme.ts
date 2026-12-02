import { ref } from 'vue'

export type Theme = 'light' | 'dark'

const KEY = 'wsgre-theme'
const query = matchMedia('(prefers-color-scheme: dark)')

/** 隐私模式下 localStorage 会抛错，读不到偏好就当没选过。 */
function saved(): Theme | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw === 'light' || raw === 'dark' ? raw : null
  } catch {
    return null
  }
}

function systemTheme(): Theme {
  return query.matches ? 'dark' : 'light'
}

function paint(next: Theme): void {
  document.documentElement.dataset.theme = next
  document.querySelector<HTMLMetaElement>('#theme-color')?.setAttribute('content', next === 'dark' ? '#0d1117' : '#f3f5f9')
}

export const theme = ref<Theme>(saved() ?? systemTheme())

paint(theme.value)

/** 没手动选过就跟着系统走，选过之后以选择为准。 */
query.addEventListener('change', (ev) => {
  if (saved()) return
  theme.value = ev.matches ? 'dark' : 'light'
  paint(theme.value)
})

export function toggleTheme(): void {
  const next: Theme = theme.value === 'dark' ? 'light' : 'dark'
  theme.value = next
  paint(next)
  try {
    localStorage.setItem(KEY, next)
  } catch {
    // 存不下来只影响下次打开，本次切换照常生效
  }
}
