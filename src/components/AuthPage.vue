<template>
  <!-- Sign-in and account set-up pages: a Widebed photo behind (half transparent) and a white card on top -->
  <div class="auth">
    <div class="auth-bg" aria-hidden="true"><img :src="kind === 'tenant' ? '/img/bg-tenant.jpg' : '/img/signin-owner.jpg'" alt="" /></div>
    <section class="auth-card">
      <div class="auth-top" v-if="$slots.top"><slot name="top" /></div>
      <div class="auth-head" v-if="title">
        <img src="/logo.png" alt="Widebed" />
        <span class="tag coral" v-if="badge">{{ badge }}</span>
        <h1>{{ title }}</h1>
        <p class="soft" v-if="sub">{{ sub }}</p>
      </div>
      <slot />
    </section>
  </div>
</template>
<script>
export default { props: { kind: { type: String, default: 'owner' }, title: String, sub: String, badge: String } };
</script>
