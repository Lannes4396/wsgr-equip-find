import { computed } from 'vue'
import bgDark from '@/assets/bg-dark.webp'
import bgLight from '@/assets/bg-light.webp'
import { theme } from './theme'

/** 网页打包背景图 */
export const backdrop = computed(() => ({
  backgroundImage: `url("${theme.value === 'dark' ? bgDark : bgLight}")`,
  backgroundSize: 'cover',
  backgroundPosition: 'center',
}))
