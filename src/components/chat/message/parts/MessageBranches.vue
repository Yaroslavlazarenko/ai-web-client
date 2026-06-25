<!-- src/components/chat/message/parts/MessageBranches.vue -->
<script setup lang="ts">
/**
 * MessageBranches — shows the conversation-branch links attached to a message: a "branched
 * from" back-link to the parent session, and forward links to any child sessions branched
 * here. Only renders links whose target session still exists; clicking switches sessions
 * via the chat store.
 */
import { computed } from 'vue';
import { useChatStore } from '../../../../stores/chat';
import BaseButton from '../../../ui/BaseButton.vue';
import { CornerUpLeft, GitBranch } from 'lucide-vue-next';

const props = defineProps<{
  messageId: string;     // This message's id (matched against the session's branchedFrom origin)
  branchedTo?: string[]; // Ids of child sessions that were branched off from this message
}>();

const chat = useChatStore();

const isBranchedFromHere = computed(() => chat.currentSession?.branchedFrom?.messageId === props.messageId);

// The parent session id to return to, but only if that session still exists (else null)
const validBranchBack = computed(() => {
  if (!isBranchedFromHere.value) return null;
  const parentId = chat.currentSession?.branchedFrom?.sessionId;
  if (!parentId) return null;
  return chat.sessions.some(s => s.id === parentId) ? parentId : null;
});

// Forward child-branch ids filtered down to sessions that still exist
const validBranchesForward = computed(() => {
  if (!props.branchedTo) return [];
  return props.branchedTo.filter(id => chat.sessions.some(s => s.id === id));
});

const getSessionTitle = (id: string) => chat.sessions.find(s => s.id === id)?.title || 'Unknown Chat';
const goToSession = (sessionId: string) => chat.switchSession(sessionId);
</script>

<template>
  <div v-if="validBranchBack || validBranchesForward.length > 0" class="branch-links-container">
    <BaseButton v-if="validBranchBack" variant="ghost" size="sm" class="branch-link link-back" @click="goToSession(validBranchBack)">
      <CornerUpLeft :size="14" /> Branched from: {{ getSessionTitle(validBranchBack) }}
    </BaseButton>

    <template v-if="validBranchesForward.length > 0">
      <BaseButton v-for="branchId in validBranchesForward" :key="branchId" variant="ghost" size="sm" class="branch-link link-forward" @click="goToSession(branchId)">
        <GitBranch :size="14" /> View branch: {{ getSessionTitle(branchId) }}
      </BaseButton>
    </template>
  </div>
</template>

<style scoped lang="scss">
.branch-links-container { display: flex; flex-direction: column; align-items: flex-start; gap: 0.5rem; margin-top: 1rem; padding-top: 0.75rem; border-top: 0.0625rem dashed rgba(var(--accent-rgb), 0.1); }
@media print { .branch-links-container { display: none !important; } }
.branch-link { background: var(--color-background-mute) !important; border: 0.0625rem solid var(--color-border) !important; color: var(--color-text-secondary) !important; &:hover { background: var(--color-border) !important; color: var(--color-text-primary) !important; } }
.link-back { border-color: rgba(var(--accent-rgb), 0.2) !important; color: var(--accent-color) !important; &:hover { background: rgba(var(--accent-rgb), 0.1) !important; } }
.link-forward { border-color: rgba(var(--color-secondary-rgb), 0.3) !important; color: var(--color-secondary) !important; &:hover { background: rgba(var(--color-secondary-rgb), 0.15) !important; } }
</style>