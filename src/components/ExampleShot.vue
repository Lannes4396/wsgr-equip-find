<script setup lang="ts">
withDefaults(defineProps<{ width?: number }>(), { width: 208 })
</script>

<template>
  <svg
    :width="width"
    :height="Math.round(width * 0.44)"
    viewBox="0 0 208 92"
    fill="none"
    aria-hidden="true"
    class="shrink-0"
  >
    <rect x="0.5" y="0.5" width="207" height="91" rx="10" fill="var(--panel-2)" stroke="var(--line)" />
    <path d="M0.5 26.5h207" stroke="var(--line)" />
    <circle cx="14" cy="13.5" r="3" fill="var(--line-2)" />
    <circle cx="25" cy="13.5" r="3" fill="var(--line-2)" />
    <circle cx="36" cy="13.5" r="3" fill="var(--line-2)" />

    <g fill="var(--panel)" stroke="var(--line)">
      <rect x="14" y="38" width="34" height="34" rx="5" />
      <rect x="56" y="38" width="34" height="34" rx="5" />
      <rect x="98" y="38" width="34" height="34" rx="5" />
      <rect x="140" y="38" width="34" height="34" rx="5" />
      <rect x="182" y="38" width="12" height="34" rx="5" />
    </g>

    <g fill="var(--line-2)">
      <rect x="22" y="52" width="18" height="6" rx="3" />
      <rect x="64" y="52" width="18" height="6" rx="3" />
      <rect x="106" y="52" width="18" height="6" rx="3" />
    </g>

    <rect x="13" y="37" width="36" height="36" rx="6" stroke="var(--accent)" stroke-width="1.5" />
    <rect x="97" y="37" width="36" height="36" rx="6" stroke="var(--accent)" stroke-width="1.5" />

    <g>
      <rect x="12" y="34" width="13" height="13" rx="6.5" fill="var(--accent)" />
      <text x="18.5" y="43.4" text-anchor="middle" fill="var(--bg)" font-size="8" font-weight="600">1</text>
      <rect x="96" y="34" width="13" height="13" rx="6.5" fill="var(--accent)" />
      <text x="102.5" y="43.4" text-anchor="middle" fill="var(--bg)" font-size="8" font-weight="600">2</text>
    </g>
  </svg>
</template>
