<!-- src/components/modals/CategoryModal.vue -->
<script setup lang="ts">
/**
 * CategoryModal — modal dialog for creating, renaming, and styling chat categories/folders.
 */
import { ref, watch } from 'vue';
import { useUIStore } from '../../stores/ui';
import { useSessionStore } from '../../stores/sessions';
import BaseModal from '../ui/BaseModal.vue';
import BaseInput from '../ui/BaseInput.vue';
import BaseButton from '../ui/BaseButton.vue';
import { FolderPlus, Folder, Trash2 } from 'lucide-vue-next';

const ui = useUIStore();
const sessionStore = useSessionStore();

const categoryName = ref('');
const selectedColor = ref('#3b82f6');
const isSubmitting = ref(false);

const colorPresets = [
  '#3b82f6', // Blue
  '#10b981', // Emerald
  '#8b5cf6', // Violet
  '#f59e0b', // Amber
  '#ef4444', // Red
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#f97316', // Orange
  '#84cc16', // Lime
  '#6366f1'  // Indigo
];

watch(() => ui.isCategoryModalOpen, (isOpen) => {
  if (isOpen) {
    if (ui.editingCategory) {
      categoryName.value = ui.editingCategory.name || '';
      selectedColor.value = ui.editingCategory.color || '#3b82f6';
    } else {
      categoryName.value = '';
      selectedColor.value = colorPresets[Math.floor(Math.random() * colorPresets.length)];
    }
  }
}, { immediate: true });

const handleClose = () => {
  ui.isCategoryModalOpen = false;
  ui.editingCategory = null;
  categoryName.value = '';
};

const handleSave = async () => {
  if (!categoryName.value.trim()) return;
  isSubmitting.value = true;
  try {
    if (ui.editingCategory) {
      await sessionStore.renameCategory(ui.editingCategory.id, categoryName.value.trim(), selectedColor.value);
    } else {
      const newId = await sessionStore.createCategory(categoryName.value.trim(), selectedColor.value);
      sessionStore.setActiveCategory(newId);
    }
    handleClose();
  } catch (err: any) {
    ui.showError(`Failed to save category: ${err.message || err}`);
  } finally {
    isSubmitting.value = false;
  }
};

const handleDelete = async () => {
  if (!ui.editingCategory) return;
  if (confirm(`Delete folder "${ui.editingCategory.name}"? Chats in this folder will NOT be deleted, only uncategorized.`)) {
    isSubmitting.value = true;
    try {
      await sessionStore.deleteCategory(ui.editingCategory.id);
      handleClose();
    } catch (err: any) {
      ui.showError(`Failed to delete category: ${err.message || err}`);
    } finally {
      isSubmitting.value = false;
    }
  }
};
</script>

<template>
  <BaseModal 
    :is-open="ui.isCategoryModalOpen" 
    max-width="28rem" 
    @close="handleClose"
  >
    <template #header>
      <div class="modal-title-bar">
        <div class="icon-circle" :style="{ background: `color-mix(in srgb, ${selectedColor} 15%, transparent)`, color: selectedColor }">
          <Folder :size="20" />
        </div>
        <div>
          <h2>{{ ui.editingCategory ? 'Edit Folder' : 'New Folder' }}</h2>
          <p>{{ ui.editingCategory ? 'Rename or change color' : 'Group related chats into a folder' }}</p>
        </div>
      </div>
    </template>

    <template #default>
      <form class="category-form" @submit.prevent="handleSave">
        <div class="form-group">
          <label class="form-label">Folder Name</label>
          <BaseInput 
            v-model="categoryName" 
            placeholder="e.g. Work, Study, Project Apollo" 
            autofocus
            required
          />
        </div>

        <div class="form-group">
          <label class="form-label">Color Tag</label>
          <div class="colors-grid">
            <button 
              v-for="color in colorPresets" 
              :key="color"
              type="button"
              class="color-dot-btn"
              :class="{ selected: selectedColor === color }"
              :style="{ backgroundColor: color }"
              @click="selectedColor = color"
            />
          </div>
        </div>

        <div class="modal-actions">
          <BaseButton 
            v-if="ui.editingCategory" 
            variant="ghost" 
            type="button" 
            class="delete-btn" 
            @click="handleDelete"
            :disabled="isSubmitting"
          >
            <Trash2 :size="16" />
            <span>Delete</span>
          </BaseButton>

          <div class="right-actions">
            <BaseButton variant="ghost" type="button" @click="handleClose" :disabled="isSubmitting">
              Cancel
            </BaseButton>
            <BaseButton 
              variant="primary" 
              type="submit" 
              :disabled="!categoryName.trim() || isSubmitting"
              :loading="isSubmitting"
            >
              {{ ui.editingCategory ? 'Save Changes' : 'Create Folder' }}
            </BaseButton>
          </div>
        </div>
      </form>
    </template>
  </BaseModal>
</template>

<style scoped lang="scss">
.modal-title-bar {
  display: flex;
  align-items: center;
  gap: 0.875rem;

  .icon-circle {
    width: 2.5rem;
    height: 2.5rem;
    border-radius: var(--radius-md);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: all var(--transition-normal);
  }

  h2 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 600;
    color: var(--color-text-primary);
  }

  p {
    margin: 0.125rem 0 0 0;
    font-size: 0.8rem;
    color: var(--color-text-muted);
  }
}

.category-form {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;

  .form-group {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;

    .form-label {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--color-text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.0313rem;
    }
  }

  .colors-grid {
    display: flex;
    flex-wrap: wrap;
    gap: 0.625rem;

    .color-dot-btn {
      width: 2rem;
      height: 2rem;
      border-radius: var(--radius-round);
      border: 0.125rem solid transparent;
      cursor: pointer;
      transition: all var(--transition-normal);
      outline: none;

      &:hover {
        transform: scale(1.15);
      }

      &.selected {
        border-color: #fff;
        box-shadow: 0 0 0 0.125rem var(--accent-color);
        transform: scale(1.15);
      }
    }
  }

  .modal-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 0.5rem;

    .delete-btn {
      color: var(--color-error);
      &:hover {
        background: rgba(var(--accent-rgb), 0.1);
      }
    }

    .right-actions {
      display: flex;
      gap: 0.5rem;
      margin-left: auto;
    }
  }
}
</style>
