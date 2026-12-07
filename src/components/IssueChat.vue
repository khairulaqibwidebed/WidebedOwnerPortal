<template>
  <!-- The tenant's chat with Widebed while a report is in review, drawn by the shared chat (LiveChat.vue) -->
  <LiveChat :source="source" :my-name="myName" title="Chat with Widebed" hint="It closes once your report is accepted or declined." placeholder="Message Widebed" empty="No messages yet. Write to us below." closed-text="This chat closed when your report was answered." />
</template>

<script>
import LiveChat from '@/components/LiveChat.vue';
import { tcall } from '@/lib/tenant.js';
import { stay, getStay } from '@/lib/stay.js';

export default {
  components: { LiveChat },
  props: { issue: { type: Object, required: true } },
  emits: ['out'],
  mounted() { if (!stay.s) getStay().catch(() => {}); },
  computed: {
    // The same name as the account button and side menu
    myName() { return stay.s?.firstName || ''; },
    // The chat source for one request (api/tenant.js issueChat / issueSend / issuePic)
    source() {
      const requestId = this.issue.requestId;
      return {
        key: requestId,
        watch: (onUpdate, onError) => {
          const pics = {};
          let chat = null, stopped = false, picking = false, timer = 0, changed = Date.now();
          const fail = e => { if (stopped) return; if (e.signedOut) return this.$emit('out', e); onError(e); };
          const push = () => !stopped && chat && onUpdate({ canReply: chat.canSend, messages: chat.messages.map(m => ({
            id: m.id, text: m.text, mine: m.from === 'tenant', label: 'Widebed', at: m.at ? new Date(m.at) : null, photo: m.photo, images: pics[m.id] ? [{ data: pics[m.id] }] : [] })) });
          // Each photo is asked for once, one at a time
          const loadPics = async () => {
            if (picking) return;
            picking = true;
            for (let m; !stopped && (m = chat.messages.find(x => x.photo && !(x.id in pics)));) {
              pics[m.id] = '';
              try { pics[m.id] = (await tcall('issuePic', { requestId, messageId: m.id })).data; push(); } catch (e) { if (e.signedOut) fail(e); }
            }
            picking = false;
          };
          const show = c => { if (stopped || c.same) return; chat = c; changed = Date.now(); push(); loadPics(); };
          // Live: asks every 3 seconds, every 10 after two quiet minutes, nothing while the screen is hidden or once closed
          const tick = async () => {
            clearTimeout(timer);
            if (stopped) return;
            if (!chat || document.visibilityState === 'visible') {
              try { show(await tcall('issueChat', { requestId, since: chat?.version })); }
              catch (e) { if (e.signedOut || !chat) fail(e); }   // a missed check is tried again
            }
            clearTimeout(timer);
            if (!stopped && (!chat || chat.canSend)) timer = setTimeout(tick, Date.now() - changed > 120000 ? 10000 : 3000);
          };
          const back = () => { if (document.visibilityState === 'visible' && (!chat || chat.canSend)) tick(); };
          document.addEventListener('visibilitychange', back);
          this.reload = tick; this.show = show;
          tick();
          return () => { stopped = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
        },
        // One message per photo (the first carries the text), one at a time so they keep their order
        send: async (text, photos) => {
          let words = String(text || '').trim();
          const left = [...photos];
          do {
            try { this.show(await tcall('issueSend', { requestId, text: words, image: left[0]?.data || '' })); }
            catch (e) { if (e.signedOut) this.$emit('out', e); throw Object.assign(e, { left: { text: words, photos: left } }); }
            words = ''; left.shift();
          } while (left.length);
        }
      };
    }
  },
  watch: {
    // The issues list is checked every few seconds; the chat is only asked for again when it shows something new
    'issue.chatAt'() { this.reload?.(); },
    'issue.status'() { this.reload?.(); }
  }
};
</script>
