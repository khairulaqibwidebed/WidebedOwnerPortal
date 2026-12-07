<template>
  <!-- Sign-in and account set-up pages. Phones and half-screen: a dark Widebed photo behind and a white card on top.
       Desktop: two columns, the photo on the left and the form on the right, so it fits one screen. -->
  <div class="auth">
    <aside class="auth-art">
      <img :src="kind === 'tenant' ? '/img/bg-tenant.webp' : '/img/signin-owner.webp'" alt="" aria-hidden="true" />
      <div class="auth-art-text">
        <div class="a-brand"><img src="/logo-mark.png" alt="" /><b>Widebed</b></div>
        <div class="a-copy">
          <h2>{{ kind === 'tenant' ? 'Your stay, made easy.' : 'Your home, looked after.' }}</h2>
          <p>{{ kind === 'tenant' ? 'Your dates, your door code and cleaning in one place.' : 'See your units, bookings, payments and repairs in one place.' }}</p>
        </div>
      </div>
    </aside>
    <div class="auth-side">
      <section class="auth-card">
        <div class="auth-top" v-if="$slots.top"><slot name="top" /></div>
        <div class="auth-head" v-if="title">
          <img src="/logo-mark.png" alt="Widebed" />
          <span class="tag coral" v-if="badge">{{ badge }}</span>
          <h1>{{ title }}</h1>
          <p class="soft" v-if="sub">{{ sub }}</p>
        </div>
        <slot />
      </section>
    </div>
  </div>
</template>
<script>
export default { props: { kind: { type: String, default: 'owner' }, title: String, sub: String, badge: String } };
</script>
