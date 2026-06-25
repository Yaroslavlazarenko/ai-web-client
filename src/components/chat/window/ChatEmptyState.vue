<!-- src/components/chat/window/ChatEmptyState.vue -->
<!-- Static placeholder shown in the chat window when the current session has no messages yet. -->
<template>
  <div class="empty-state">
    <div class="empty-content">
      <h3>How can I help you today?</h3>
      <p>Select a model in settings and start typing below.</p>
    </div>
  </div>
</template>

<style scoped lang="scss">
.empty-state {
  margin: auto;
  text-align: center;
  padding: 2.5rem;

  h3 { color: var(--color-text-primary); margin-bottom: 0.5rem; font-weight: 500; }
  p { color: var(--color-text-muted); font-size: 0.9rem; }
}
</style>