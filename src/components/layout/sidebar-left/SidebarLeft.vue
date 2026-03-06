<script setup lang="ts">
import SidebarHeader from './SidebarHeader.vue';
import SidebarSessions from './SidebarSessions.vue';
import SidebarStorage from './SidebarStorage.vue';
</script>

<template>
  <aside class="sidebar-left">

    <div class="top-section">
      <SidebarHeader />
      <SidebarSessions />
    </div>

    <SidebarStorage />

  </aside>
</template>

<style scoped lang="scss">
.sidebar-left {
  width: 100%;
  background-color: #171717;
  border-right: 1px solid #2a2a2a;
  display: flex;
  flex-direction: column;
  height: 100%;
  flex-shrink: 0;
  color: #ececec;
  overflow: hidden;

  .top-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
}
</style>