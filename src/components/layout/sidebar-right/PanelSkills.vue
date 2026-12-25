<!-- src/components/layout/sidebar-right/PanelSkills.vue -->
<script setup lang="ts">
/**
 * PanelSkills — right-sidebar panel for managing skills (markdown instruction sets
 * injected into the system prompt). Supports built-in and user-added skills with
 * enable/disable toggles, content editing, and file import.
 */
import { ref } from 'vue';
import { useConfigStore, type Skill } from '../../../stores/config';
import BaseSwitch from '../../ui/BaseSwitch.vue';
import BaseButton from '../../ui/BaseButton.vue';
import { Sparkles, Plus, Trash2, FileText, ChevronDown, ChevronRight, Upload } from 'lucide-vue-next';

const config = useConfigStore();

const expandedSkillId = ref<string | null>(null);
const showAddForm = ref(false);
const newSkillName = ref('');
const newSkillContent = ref('');

const toggleExpand = (id: string) => {
  expandedSkillId.value = expandedSkillId.value === id ? null : id;
};

const addSkill = () => {
  if (!newSkillName.value.trim()) return;
  const skill: Skill = {
    id: `skill-${Date.now()}`,
    name: newSkillName.value.trim(),
    content: newSkillContent.value,
    enabled: true,
  };
  config.skills.push(skill);
  newSkillName.value = '';
  newSkillContent.value = '';
  showAddForm.value = false;
};

const removeSkill = (id: string) => {
  const idx = config.skills.findIndex(s => s.id === id);
  if (idx !== -1) config.skills.splice(idx, 1);
};

const importSkillFile = () => {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.md,.txt,text/markdown,text/plain';
  input.multiple = true;
  input.onchange = async () => {
    const files = Array.from(input.files || []);
    for (const file of files) {
      const text = await file.text();
      const name = file.name.replace(/\.(md|txt)$/i, '') || file.name;
      const skill: Skill = {
        id: `skill-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        content: text,
        enabled: true,
      };
      config.skills.push(skill);
    }
  };
  input.click();
};

const formatSize = (content: string) => {
  const bytes = new Blob([content]).size;
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
};
</script>

<template>
  <div class="settings-group">
    <label class="group-label">Skills</label>

    <div class="skills-list">
      <div
        v-for="skill in config.skills"
        :key="skill.id"
        class="skill-card"
      >
        <div class="skill-header">
          <div class="skill-info" @click="toggleExpand(skill.id)">
            <component :is="expandedSkillId === skill.id ? ChevronDown : ChevronRight" :size="14" class="chevron" />
            <FileText :size="14" class="skill-icon" />
            <div class="skill-meta">
              <span class="skill-name">{{ skill.name }}</span>
              <span class="skill-size">{{ formatSize(skill.content) }}</span>
            </div>
          </div>
          <div class="skill-actions">
            <button
              v-if="!skill.builtin"
              class="remove-btn"
              @click.stop="removeSkill(skill.id)"
              title="Remove skill"
            >
              <Trash2 :size="13" />
            </button>
            <BaseSwitch v-model="skill.enabled" size="sm" />
          </div>
        </div>

        <div v-if="expandedSkillId === skill.id" class="skill-body">
          <textarea
            v-if="!skill.builtin"
            v-model="skill.content"
            class="skill-editor"
            rows="8"
            placeholder="Skill instructions (markdown)..."
          />
          <pre v-else class="skill-preview">{{ skill.content.slice(0, 500) }}{{ skill.content.length > 500 ? '...' : '' }}</pre>
        </div>
      </div>
    </div>

    <div v-if="showAddForm" class="add-form">
      <input
        v-model="newSkillName"
        class="skill-input"
        placeholder="Skill name"
        @keyup.enter="addSkill"
      />
      <textarea
        v-model="newSkillContent"
        class="skill-editor"
        rows="6"
        placeholder="Skill instructions (markdown)..."
      />
      <div class="add-form-actions">
        <BaseButton variant="secondary" size="sm" @click="showAddForm = false">Cancel</BaseButton>
        <BaseButton variant="primary" size="sm" @click="addSkill" :disabled="!newSkillName.trim()">Add</BaseButton>
      </div>
    </div>

    <div class="skill-buttons">
      <BaseButton variant="secondary" size="sm" @click="showAddForm = !showAddForm" style="flex: 1;">
        <Plus :size="14" />
        New Skill
      </BaseButton>
      <BaseButton variant="secondary" size="sm" @click="importSkillFile" style="flex: 1;" title="Import .md or .txt skill file">
        <Upload :size="14" />
        Import .md/.txt
      </BaseButton>
    </div>
  </div>
</template>

<style scoped lang="scss">
.settings-group {
  display: flex;
  flex-direction: column;
}

.group-label {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-weight: 600;
  margin-bottom: 0.5rem;
}

.skills-list {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}

.skill-card {
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.skill-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.5rem 0.625rem;
  gap: 0.5rem;
}

.skill-info {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  cursor: pointer;
  flex: 1;
  min-width: 0;
}

.chevron {
  color: var(--color-text-muted);
  flex-shrink: 0;
}

.skill-icon {
  color: var(--accent-color, #b3204d);
  flex-shrink: 0;
}

.skill-meta {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.skill-name {
  font-size: 0.8rem;
  color: var(--color-text-primary);
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.skill-size {
  font-size: 0.65rem;
  color: var(--color-text-muted);
}

.skill-actions {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  flex-shrink: 0;
}

.remove-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0.25rem;
  border: none;
  background: transparent;
  color: var(--color-text-muted);
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: var(--transition-ui);

  &:hover {
    color: var(--color-error);
    background: rgba(var(--color-error-rgb, 255, 107, 107), 0.1);
  }
}

.skill-body {
  padding: 0 0.625rem 0.5rem;
  border-top: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.15);
  animation: slideDown var(--motion-in) var(--ease-out) var(--motion-lead);
}

.skill-editor {
  width: 100%;
  margin-top: 0.5rem;
  padding: 0.5rem;
  background: var(--color-background);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-size: 0.7rem;
  line-height: 1.5;
  resize: vertical;
  outline: none;

  &:focus {
    border-color: var(--accent-color);
  }
}

.skill-preview {
  margin: 0.5rem 0 0;
  padding: 0.5rem;
  background: var(--color-background);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  font-family: 'Fira Code', 'Cascadia Code', monospace;
  font-size: 0.65rem;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
  max-height: 12rem;
  overflow-y: auto;

  &::-webkit-scrollbar { width: 0.25rem; }
  &::-webkit-scrollbar-thumb {
    background: var(--color-border-hover);
    border-radius: var(--radius-lg);
  }
}

.add-form {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
  margin-top: 0.375rem;
  padding: 0.625rem;
  background: var(--color-card);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.3);
  border-radius: var(--radius-lg);
  animation: slideDown var(--motion-in) var(--ease-out) var(--motion-lead);
}

.skill-input {
  width: 100%;
  padding: 0.375rem 0.5rem;
  background: var(--color-background);
  border: 0.0625rem solid rgba(var(--color-text-muted-rgb, 120, 120, 120), 0.2);
  border-radius: var(--radius-md);
  color: var(--color-text-primary);
  font-size: 0.8rem;
  outline: none;

  &:focus {
    border-color: var(--accent-color);
  }

  &::placeholder {
    color: var(--color-text-muted);
  }
}

.add-form-actions {
  display: flex;
  gap: 0.375rem;
  justify-content: flex-end;
}

.skill-buttons {
  display: flex;
  gap: 0.375rem;
  margin-top: 0.375rem;
}

@keyframes slideDown {
  from {
    opacity: 0;
    transform: translateY(-0.25rem);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
