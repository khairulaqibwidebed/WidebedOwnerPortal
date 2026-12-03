<template>
  <!-- Tenant Help (Dec 2026): questions and answers only. The answers follow how the portal works today. -->
  <div class="stack lg">
    <div class="page-head"><h1 class="hi">Help</h1><p class="soft">Answers to common questions about your stay.</p></div>
    <section v-for="(g, gi) in faq" :key="g.title" class="stack" style="gap: 8px">
      <span class="soft small" style="font-weight: 700; padding-left: 4px">{{ g.title }}</span>
      <div class="card faq">
        <!-- Each answer slides open and closed smoothly; more than one can be open -->
        <div v-for="(q, i) in g.items" :key="q.q" class="faq-item" :class="{ open: opened[g.title + i] }">
          <button type="button" class="faq-q" :id="'q-' + gi + '-' + i" :aria-expanded="!!opened[g.title + i]" :aria-controls="'a-' + gi + '-' + i" @click="toggle(g.title + i)">
            <span class="bubble sm" v-html="icon(g.icon, 20)"></span><span>{{ q.q }}</span><span class="chev" v-html="icon('chevd', 20)"></span>
          </button>
          <div class="faq-a" :id="'a-' + gi + '-' + i" role="region" :aria-labelledby="'q-' + gi + '-' + i" :aria-hidden="!opened[g.title + i]"><div><p>{{ q.a }}</p></div></div>
        </div>
      </div>
    </section>
    <p class="soft small center">Still need help? Please contact Widebed through the email or WhatsApp where you got your booking no.</p>
  </div>
</template>
<script>
import { icon } from '@/lib/icons.js';
const FAQ = [
  { title: 'Getting in', icon: 'key', items: [
    { q: 'Where is my door passcode?', a: 'On the My stay page. Tap “Tap to show my code” to see it, and it hides again when you leave the page. Please keep it to yourself.' },
    { q: 'Why can’t I see my door passcode yet?', a: 'The passcode shows on your check-in day. If it is not set by then, Widebed will send it to you before you arrive.' },
    { q: 'Until when does the passcode work?', a: 'The My stay page shows the date it works until, under the passcode.' }
  ] },
  { title: 'Cleaning', icon: 'broom', items: [
    { q: 'How do I book a cleaning?', a: 'Open Cleaning, pick a day and a time, choose the type of cleaning, check the price and send. Widebed will confirm it.' },
    { q: 'How do I pay for a cleaning?', a: 'Choose Cash to pay the housekeeper after the cleaning, or QR to pay once Widebed accepts it. For QR, scan the code, pay the exact amount, then add the screenshot of your payment and tap Confirm payment.' },
    { q: 'Can I change or cancel a cleaning?', a: 'Yes, up to 24 hours before it starts. The Cleaning page shows the exact time. A cleaning paid by QR can be moved to another day, but not cancelled.' }
  ] },
  { title: 'Your stay and account', icon: 'home', items: [
    { q: 'When do I get my deposit back?', a: 'After check-out, less any charges, as set out in your booking terms.' },
    { q: 'How long can I use this page?', a: 'Until the date shown at the bottom of the My stay page, shortly after your check-out. Your sign-in opens one day before check-in.' },
    { q: 'I forgot my password. What do I do?', a: 'Please ask Widebed for a new one. Your booking no. stays the same.' },
    { q: 'Is my information safe?', a: 'Only someone with your booking no. and password can see your stay. Please keep your password private and sign out on shared phones.' }
  ] }
];
export default { data() { return { faq: FAQ, opened: {} }; }, methods: { icon, toggle(k) { this.opened[k] = !this.opened[k]; } } };
</script>
