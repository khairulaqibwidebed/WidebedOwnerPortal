<template>
  <!-- During the tutorial the data is made up: nothing is sent, and its links do nothing -->
  <div class="stack lg" @click.capture="holdLinks">
    <!-- Tenant portal, Cleaning (api/tenant.js -> api/_cleaning.js). Dec 2026: asked one question per screen. Rules, prices and payment logic unchanged. -->
    <!-- The title comes in with the page (inside the Loader): a new request opens on its own step title instead, so a title shown
         while loading would vanish the moment the answer arrives. Shown here only with an error. -->
    <div class="page-head" v-if="error && !demo"><h1 class="hi">Cleaning</h1><p class="soft">Ask for a cleaning of your unit during your stay.</p></div>
    <Loader :loading="loading && !demo" :error="demo ? '' : error" :count="2" :rows="3" @retry="load">
      <div v-if="info" class="stack">
        <div class="page-head" v-if="!mode || !info.enabled"><h1 class="hi">Cleaning</h1><p class="soft">Ask for a cleaning of your unit during your stay.</p></div>
        <StaySwitcher v-if="!mode || !info.enabled" />
        <div v-if="msg" class="ok pop" role="status">✓ {{ msg }}</div>

        <!-- The current (or last) request -->
        <!-- 8 Dec 2026 (Khairul, layout B): the last cleaning and the booking steps are apart. With a past cleaning the page shows
             its card and a Book a cleaning button; the calendar steps open only after a tap (Back on step 1 returns here). -->
        <section class="card pad stack" v-if="r && !mode">
          <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">
            <b style="font-size: 17px">{{ r.status === 'done' || r.status === 'cancelled' || r.status === 'rejected' ? 'Your last cleaning' : 'Your cleaning' }}</b>
            <span class="tag" :class="chipOf(r)" style="margin-left: auto">{{ statusText(r) }}</span>
          </div>
          <div class="mini">
            <div><small>Day</small><b>{{ dayText(r.date) }}</b></div>
            <div><small>Time</small><b>{{ r.slotLabel }}{{ r.slotTime ? ' · ' + r.slotTime : '' }}</b></div>
            <div><small>Cleaning</small><b>{{ r.typeLabel }}</b></div>
            <div v-if="r.payMethod"><small>Payment</small><b>{{ payText(r) }}</b></div>
          </div>
          <!-- 8 Dec 2026 (Khairul): the progress runs left to right, joined by a line -->
          <div class="steps hsteps" v-if="['pending', 'assigned', 'done'].includes(r.status)">
            <div v-for="(s, i) in progress" :key="i" class="step" :class="s.state"><i v-html="s.state === 'done' ? icon('check', 15, 3) : String(i + 1)"></i>{{ s.label }}</div>
          </div>
          <p class="soft small" v-if="r.status === 'pending'">Widebed will confirm your cleaning soon.{{ (r.payMethod === 'qr' || r.payMethod === 'bank') && !r.paid ? ` You pay by ${r.payMethod === 'qr' ? 'QR' : 'bank transfer'} once it is accepted.` : '' }}</p>
          <p class="soft small" v-if="r.status === 'assigned' && r.payMethod === 'cash'">Please pay {{ rm(r.amount) }} in cash to the housekeeper after the cleaning.</p>
          <p class="err" v-if="r.rejectReason">Reason: {{ r.rejectReason }}</p>
          <p class="soft small" v-if="r.status === 'rejected' && r.paid">You have already paid, so please pick another day below.</p>
          <p class="soft small" v-if="r.changeUntil && (r.canChange || r.canCancel)">You can {{ r.canCancel ? 'change or cancel' : 'change' }} it until {{ when(r.changeUntil) }}.</p>
          <p class="soft small" v-else-if="['pending', 'assigned'].includes(r.status) && !r.canChange">It starts in less than 24 hours. To change it, please contact Widebed.</p>
          <div v-if="formErr && !mode" class="err pop">{{ formErr }}</div>
          <!-- 8 Dec 2026 (Khairul): once Done, the tenant rates it once (stars, comment, photos). Final once sent. -->
          <!-- 8 Dec 2026 (Khairul, mockup A): the sent review as a tinted quote box; photos open in the Viewer (never a new tab) -->
          <div class="rv" v-if="r.review">
            <div class="rv-head"><b>Your review</b><span class="soft small" v-if="r.review.at">Sent {{ when(r.review.at) }}</span></div>
            <div class="rv-quote">
              <div class="rv-rate"><span class="rv-stars sm" role="img" :aria-label="r.review.stars + ' out of 5 stars'"><span v-for="n in 5" :key="n" class="star" :class="{ on: n <= r.review.stars }" v-html="icon('star', 22, 1.8)"></span></span><span class="rv-pill" v-if="STARS[r.review.stars]">{{ STARS[r.review.stars] }}</span></div>
              <p class="rv-text" v-if="r.review.comment">“{{ r.review.comment }}”</p>
              <div class="rv-pics" v-if="r.review.photos.length">
                <button type="button" v-for="(f, i) in r.review.photos" :key="f.url" class="rv-pic" :aria-label="'View photo ' + (i + 1)" @click="showPhoto(i)"><img :src="f.url + '&w=600'" :alt="'Photo ' + (i + 1)" loading="lazy" /></button>
              </div>
            </div>
          </div>
          <!-- 8 Dec 2026 (Khairul): a button on the card; the review itself is written in a popup -->
          <div class="rv rv-ask" v-else-if="r.canReview">
            <div><b style="font-size: 16px">How was the cleaning?</b><p class="soft small" style="margin: 2px 0 0">Your review helps us improve.</p></div>
            <button type="button" class="btn block" @click="openReview"><span v-html="icon('star', 20, 2)"></span>Rate this cleaning</button>
          </div>
          <div class="btn-row" v-if="r.canChange || r.canCancel">
            <button type="button" class="btn light sm" v-if="r.canChange" :disabled="busy" @click="startChange">{{ r.status === 'rejected' ? 'Pick another day' : 'Change day or time' }}</button>
            <button type="button" class="btn line sm" v-if="r.canCancel" :disabled="busy" @click="ask = true">Cancel cleaning</button>
          </div>
        </section>

        <!-- Paying: only after Widebed accepts. 7 Dec 2026 (Khairul): same payment side as Utility bills (QR or bank transfer, bank
             tiles and a large account no. on phones). The tenant may switch between QR and bank transfer here. -->
        <template v-if="r && r.needsPay && mode !== 'change'">
          <!-- 7 Dec 2026: Accounting rejected the last receipt; pay again and send the right one -->
          <p class="err" v-if="r.payStatus === 'Rejected'">Your last receipt was not accepted{{ r.payRejectReason ? ': ' + r.payRejectReason : '.' }}<br>Please pay again or send the correct receipt.</p>
          <!-- 7 Dec 2026 (Khairul): Cash too (pay the housekeeper after the cleaning); always there, so the tenant is never stuck -->
          <!-- 7 Dec 2026 (Khairul): the way picked, as one row that opens a popup to change it (components/PayMethodSheet.vue). Phones and
               desktop alike (the cards on the page made it jump when the box under them changed size). -->
          <div class="m-way" ref="mWay" v-if="method">
            <span class="label" style="margin: 0">How are you paying?</span>
            <button type="button" class="m-way-btn" aria-haspopup="dialog" :disabled="up.busy || busy" @click="sheet = true">
              <span class="bubble sm" v-html="icon(wayIcon(method), 20)"></span>
              <span class="m-way-txt"><small>Paying by</small><b>{{ wayName(method) }}</b></span>
              <span class="m-way-ch">Change<span v-html="icon('chev', 18)"></span></span></button>
          </div>
          <Teleport to="body"><Transition name="sheet"><PayMethodSheet v-if="sheet" :options="payOptions" :value="method" @pick="pickWay" @close="sheet = false" /></Transition></Teleport>

<div class="m-banks" v-if="method === 'bank' && accounts.length > 1">
            <span class="label" style="margin: 0">Pick the bank you'll pay into</span>
            <div class="bank-tiles" role="radiogroup" aria-label="Bank account to pay into">
              <button v-for="(a, i) in accounts" :key="i" type="button" role="radio" class="bank-tile" :class="{ on: acct === i }" :aria-checked="String(acct === i)" :disabled="up.busy" @click="acct = i">
                <span class="blogo big" :class="{ none: !a.logo }" aria-hidden="true"><img v-if="a.logo" :src="a.logo" alt=""><template v-else>{{ initials(a.bankName) }}</template></span>
                <b>{{ a.bankName || 'Bank account' }}</b>
              </button>
            </div>
          </div>

          <!-- 7 Dec 2026: switching the way swaps the box at once (no gap, so the page does not jump); the new box only fades in -->
          <section class="card pad paybox" v-if="method === 'cash'" key="cash" ref="payBox">
            <div><p class="soft">Pay in cash</p><div class="amount num">{{ rm(r.amount) }}</div><p class="soft small">to the housekeeper after the cleaning</p></div>
            <p class="soft small" style="margin: 0">No receipt to send. The housekeeper takes a photo of the cash when they finish.</p>
            <button type="button" class="btn block" :class="{ 'is-busy': busy }" :disabled="busy" @click="payCash">{{ busy ? 'Saving…' : 'Pay in cash instead' }}</button>
            <div class="err pop" v-if="up.error" style="width: 100%">{{ up.error }}</div>
          </section>
          <section class="card pad paybox" v-else-if="method" :key="method" ref="payBox">
            <div><p class="soft">Please pay</p><div class="amount num">{{ rm(r.amount) }}</div><p class="soft small" v-if="payee">to {{ payee }}</p></div>
            <template v-if="method === 'qr'">
              <div class="qr-box"><img :src="info.pay.qr" alt="Widebed payment QR code" /></div>
              <a class="btn line sm" :href="info.pay.qr" :download="'Widebed-QR' + qrExt"><span v-html="icon('download', 18)"></span>Save QR to my phone</a>
            </template>
            <div class="bank" v-else>
              <div class="accts d-only" v-if="accounts.length > 1" role="radiogroup" aria-label="Bank account to pay into">
                <p class="soft small">Pay into any of these accounts. Tap the one you use.</p>
                <button v-for="(a, i) in accounts" :key="i" type="button" role="radio" class="choice acct-pick" :class="{ on: acct === i }" :aria-checked="String(acct === i)" :disabled="up.busy" @click="acct = i">
                  <span class="blogo" :class="{ none: !a.logo }" aria-hidden="true"><img v-if="a.logo" :src="a.logo" alt=""><template v-else>{{ initials(a.bankName) }}</template></span>
                  <span style="flex: 1; min-width: 0"><b>{{ a.bankName || 'Bank account' }}</b><span class="soft small num">{{ a.accountNo }}</span></span>
                  <span class="tick" v-html="acct === i ? icon('check', 16, 3) : ''"></span></button>
              </div>
              <!-- Phones: the account no. large, with the bank and account name; it slides when another bank is picked -->
              <div class="acct-big">
                <Transition :name="abDir" mode="out-in">
                  <div class="ab-in" :key="acct">
                    <span class="ab-k">{{ bankAcct.bankName ? bankAcct.bankName + ' account no.' : 'Account no.' }}</span>
                    <div class="ab-row"><b class="num">{{ spaced(bankAcct.accountNo) }}</b>
                      <button type="button" class="ab-copy" :class="{ done: copied === 'acct' }" @click="copy(bankAcct.accountNo, 'acct')">{{ copied === 'acct' ? 'Copied' : 'Copy' }}</button></div>
                    <span class="ab-name" v-if="bankAcct.accountName">{{ bankAcct.accountName }}</span>
                  </div>
                </Transition>
              </div>
              <div class="kv d-only" v-if="bankAcct.bankName"><span>Bank</span><span class="acct"><img v-if="bankAcct.logo" class="blogo-sm" :src="bankAcct.logo" alt="">{{ bankAcct.bankName }}</span></div>
              <div class="kv d-only" v-if="bankAcct.accountName"><span>Account name</span><span>{{ bankAcct.accountName }}</span></div>
              <div class="kv d-only"><span>Account no.</span><span class="acct"><b class="num">{{ bankAcct.accountNo }}</b><button type="button" class="cp" :class="{ done: copied === 'acct' }" :aria-label="copied === 'acct' ? 'Copied' : 'Copy account no.'" :title="copied === 'acct' ? 'Copied' : 'Copy'" @click="copy(bankAcct.accountNo, 'acct')" v-html="icon(copied === 'acct' ? 'check' : 'copy', 18, copied === 'acct' ? 2.6 : 1.9)"></button></span></div>
              <div class="kv"><span>Amount</span><span class="acct"><b class="num">{{ amountText }}</b><button type="button" class="cp" :class="{ done: copied === 'amt' }" :aria-label="copied === 'amt' ? 'Copied' : 'Copy amount'" :title="copied === 'amt' ? 'Copied' : 'Copy'" @click="copy(amountText, 'amt')" v-html="icon(copied === 'amt' ? 'check' : 'copy', 18, copied === 'amt' ? 2.6 : 1.9)"></button></span></div>
              <div class="kv" v-if="ref"><span>Reference</span><span class="acct"><b>{{ ref }}</b><button type="button" class="cp" :class="{ done: copied === 'ref' }" :aria-label="copied === 'ref' ? 'Copied' : 'Copy reference'" :title="copied === 'ref' ? 'Copied' : 'Copy'" @click="copy(ref, 'ref')" v-html="icon(copied === 'ref' ? 'check' : 'copy', 18, copied === 'ref' ? 2.6 : 1.9)"></button></span></div>
            </div>
            <ol class="qr-steps">
              <li v-if="method === 'qr'">Scan it with your bank app, or pick the saved QR from your gallery.</li>
              <li v-else>Transfer from your bank app{{ ref ? `, with ${ref} as the reference` : '' }}.</li>
              <li>Pay exactly {{ rm(r.amount) }}.</li>
              <li>Add the receipt or screenshot below, then tap Confirm payment.</li>
            </ol>
            <label class="upload" :class="{ disabled: up.busy }" for="clSlip" style="width: 100%"><span v-html="icon('upload', 24)"></span><b>{{ up.file ? 'Choose a different receipt' : 'Add receipt' }}</b><span class="soft small">Picture or PDF, up to 10 MB</span></label>
            <input id="clSlip" type="file" accept="image/*,application/pdf" hidden :disabled="up.busy" @change="pickSlip" />
            <div class="slip-preview" v-if="up.file"><img v-if="up.preview" :src="up.preview" alt="Your receipt" /><span>{{ up.file.name }}</span></div>
            <button type="button" class="btn block" :class="{ 'is-busy': up.busy, 'up-bar': up.busy }" :style="{ '--p': up.pct / 100 }" :disabled="!up.file || up.busy" @click="confirmPay">{{ up.busy ? `Sending… ${up.pct}%` : 'Confirm payment' }}</button>
            <p class="soft small" v-if="!up.file">Add the receipt of your payment first.</p>
            <div class="err pop" v-if="up.error" style="width: 100%">{{ up.error }}</div>
            <p class="soft small">Once paid, you can still move it to another day, but not cancel it.</p>
          </section>
        </template>

        <!-- 8 Dec 2026 (Khairul): never had a cleaning: an empty card, then the same Book a cleaning button -->
        <section class="card pad empty-cl" v-if="info.enabled && info.canNew && !r && !mode">
          <span class="bubble" v-html="icon('broom', 24)"></span>
          <b>No cleanings yet</b>
          <p class="soft small">Pick a day during your stay. Widebed confirms every cleaning.</p>
        </section>
        <button type="button" class="btn block book-btn" v-if="info.enabled && info.canNew && !mode" @click="startNew"><span v-html="icon('cal', 20)"></span>Book a cleaning</button>

        <div class="card pad" v-if="!info.enabled"><p class="soft">{{ info.reason }}</p></div>

        <!-- Ask for a cleaning (or change the day): one step at a time -->
        <form v-else-if="mode" class="stack" @submit.prevent="send" novalidate>
          <!-- The step's heading (Back, progress, question). Sits on the dark photo when it is the first thing on the page. -->
          <div class="step-head stack" style="gap: 8px">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px">
            <button type="button" class="back" style="background: none; border: 0; padding: 0; cursor: pointer; font: inherit" @click="prev"><span v-html="icon('chevl', 20)"></span>Back</button>
            <div style="display: flex; align-items: center; gap: 10px"><div class="dots" aria-hidden="true"><i v-for="(x, i) in steps" :key="x" :class="{ on: i === step, done: i < step }"></i></div><span class="soft small">Step {{ step + 1 }} of {{ steps.length }}</span></div>
          </div>
          <p class="soft small" v-if="mode === 'change'">Choosing a new day and time. Widebed will confirm it again.{{ r && r.paid ? ' Your payment stays with this cleaning.' : '' }}</p>
          <template v-if="pickable.length">
            <h1 class="hi" v-if="cur === 'day'">Which day should we clean?</h1>
            <div v-else-if="cur === 'time'"><h1 class="hi">What time suits you?</h1><p class="soft">{{ dayText(f.date) }} · <button type="button" class="link-btn" @click="step = 0">change day</button></p></div>
            <div v-else-if="cur === 'type'"><h1 class="hi">What kind of cleaning?</h1><p class="soft">{{ dayText(f.date) }} · {{ slotOf ? slotOf.label : '' }}</p></div>
            <h1 class="hi" v-else-if="cur === 'confirm'">{{ mode === 'change' ? 'Send the new time?' : 'Check and send' }}</h1>
          </template>
          </div>
          <div v-if="!pickable.length" class="card pad"><p class="soft">There are no free days to pick during your stay right now. Please try again later or contact Widebed.</p></div>

          <template v-else>
            <!-- 1. Day -->
            <template v-if="cur === 'day'">
              <section class="card pad stack">
                <div class="cal-bar">
                  <button type="button" class="cal-nav" :disabled="page <= 0" aria-label="Earlier month" @click="page--" v-html="icon('chevl', 20)"></button>
                  <b>{{ monthTitle }}</b>
                  <button type="button" class="cal-nav" :disabled="page >= months.length - 1" aria-label="Later month" @click="page++" v-html="icon('chev', 20)"></button>
                </div>
                <div class="cal-grid"><span class="cal-dow" v-for="w in DOW" :key="w">{{ w }}</span>
                  <template v-for="(c, i) in cells" :key="i">
                    <span v-if="!c"></span>
                    <button v-else type="button" class="cal-day" :class="{ on: f.date === c.d, off: !c.ok }" :disabled="!c.ok" :aria-pressed="String(f.date === c.d)" :aria-label="dayText(c.d)" @click="pickDay(c.d)">{{ +c.d.slice(8, 10) }}</button>
                  </template>
                </div>
                <p class="soft small">Grey days are full or outside your stay.</p>
              </section>
              <div class="card" style="padding: 14px 16px; display: flex; gap: 12px; align-items: center" v-if="f.date"><span class="bubble sm" v-html="icon('cal', 20)"></span><div><span class="soft small">You picked</span><b style="display: block">{{ dayText(f.date) }}</b></div></div>
            </template>

            <!-- 2. Time -->
            <template v-if="cur === 'time'">
              <div class="stack" data-tour="times">
                <button v-for="(s, i) in info.slots" :key="s.id" type="button" class="choice" :class="{ on: f.slotId === s.id }" :disabled="!(freeOf(f.date, s.id) > 0)" :aria-pressed="String(f.slotId === s.id)" @click="f.slotId = s.id">
                  <span class="bubble" :class="i === 0 ? '' : 'amber'" v-html="icon(i === 0 ? 'sun' : 'sunset')"></span>
                  <span><b>{{ s.label }}</b><span class="soft">{{ isCurrent(f.date, s.id) ? 'Your current time' : freeOf(f.date, s.id) > 0 ? (s.time || 'Available') : 'Full' }}</span></span>
                  <span class="tick" v-html="f.slotId === s.id ? icon('check', 16, 3) : ''"></span>
                </button>
              </div>
              <div class="note"><span v-html="icon('info', 20)"></span><span>You can change the day or time up to 24 hours before. Widebed confirms every cleaning.</span></div>
            </template>

            <!-- 3. Type (only when there is more than one) -->
            <template v-if="cur === 'type'">
              <div class="stack" data-tour="types">
                <button v-for="(t, i) in info.types" :key="t.id" type="button" class="choice" :class="{ on: f.typeId === t.id }" :aria-pressed="String(f.typeId === t.id)" @click="f.typeId = t.id" style="align-items: flex-start">
                  <span class="bubble" v-html="icon(i === 0 ? 'broom' : 'sparkle')"></span>
                  <span style="flex: 1"><b>{{ t.label }}</b><span class="soft small" v-if="t.add">{{ t.add > 0 ? `Costs ${rm(t.add)} more than standard.` : `Costs ${rm(-t.add)} less than standard.` }}</span>
                    <b class="num" style="color: var(--accent-ink); margin-top: 6px; font-size: 15px" v-if="info.pay && info.pay.amount != null">{{ rm(Math.max(0, Number(info.pay.amount) + (Number(t.add) || 0))) }}</b></span>
                  <span class="tick" v-html="f.typeId === t.id ? icon('check', 16, 3) : ''"></span>
                </button>
              </div>
            </template>

            <!-- 4. Check and send -->
            <template v-if="cur === 'confirm'">
              <section class="card pad" style="padding-top: 6px; padding-bottom: 6px">
                <div class="kv"><span>Day</span><span>{{ dayText(f.date) }}</span></div>
                <div class="kv"><span>Time</span><span>{{ slotOf ? slotOf.label + (slotOf.time ? ' · ' + slotOf.time : '') : '' }}</span></div>
                <div class="kv" v-if="mode === 'new' && chosenType"><span>Cleaning</span><span>{{ chosenType.label }}</span></div>
                <template v-if="mode === 'new' && total != null">
                  <div class="bill"><div><span>Standard cleaning</span><b>{{ rm(info.pay.amount) }}</b></div><div v-if="chosenType && chosenType.add"><span>{{ chosenType.label }} ({{ chosenType.add > 0 ? 'extra' : 'less' }})</span><b>{{ (chosenType.add > 0 ? '+ ' : '- ') + rm(Math.abs(chosenType.add)) }}</b></div></div>
                  <div class="total"><b>Total</b><b class="num">{{ rm(total) }}</b></div>
                </template>
              </section>
              <template v-if="mode === 'new'">
                <div class="stack pay-ways" style="gap: 10px"><span class="label" style="margin: 0">How will you pay?</span>
                  <button type="button" class="choice" :class="{ on: f.payMethod === 'cash' }" :aria-pressed="String(f.payMethod === 'cash')" @click="f.payMethod = 'cash'" style="padding: 14px"><span class="bubble sm" v-html="icon('cash', 20)"></span><span><b>Cash</b><span class="soft small">Pay the housekeeper after the cleaning</span></span><span class="tick" v-html="f.payMethod === 'cash' ? icon('check', 16, 3) : ''"></span></button>
                  <button type="button" class="choice" :class="{ on: f.payMethod === 'qr' }" :disabled="!(info.pay && info.pay.qrOk)" :aria-pressed="String(f.payMethod === 'qr')" @click="f.payMethod = 'qr'" style="padding: 14px"><span class="bubble sm" v-html="icon('qr', 20)"></span><span><b>QR{{ info.pay && info.pay.qrOk ? '' : ' (not available)' }}</b><span class="soft small">Pay by QR after Widebed accepts it</span></span><span class="tick" v-html="f.payMethod === 'qr' ? icon('check', 16, 3) : ''"></span></button>
                  <button type="button" class="choice" :class="{ on: f.payMethod === 'bank' }" :disabled="!(info.pay && info.pay.bankOk)" :aria-pressed="String(f.payMethod === 'bank')" @click="f.payMethod = 'bank'" style="padding: 14px"><span class="bubble sm" v-html="icon('pay', 20)"></span><span><b>Bank transfer{{ info.pay && info.pay.bankOk ? '' : ' (not available)' }}</b><span class="soft small">Transfer to Widebed's bank account after Widebed accepts it</span></span><span class="tick" v-html="f.payMethod === 'bank' ? icon('check', 16, 3) : ''"></span></button>
                  <p class="soft small">A cleaning paid by QR or bank transfer can be moved to another day, but not cancelled.</p>
                </div>
                <div class="field"><label for="clPhone">Phone number (you can skip this)</label><input id="clPhone" v-model.trim="f.phone" type="tel" inputmode="tel" maxlength="30" placeholder="So our housekeeper can contact you" /></div>
                <div class="field"><label for="clNotes">Anything we should know? (you can skip this)</label><textarea id="clNotes" v-model="f.notes" maxlength="500" rows="3" placeholder="e.g. Please focus on the kitchen"></textarea></div>
                <p class="soft small" v-if="info.note">{{ info.note }}</p>
              </template>
            </template>

            <div v-if="formErr" class="err pop" role="alert">{{ formErr }}</div>
            <!-- At the end of the page, not floating over the calendar -->
            <div class="step-act">
              <button v-if="cur !== 'confirm'" type="button" class="btn block" :disabled="!canNext" @click="next">Next<span v-html="icon('chev', 20)"></span></button>
              <button v-else class="btn block" :class="{ 'is-busy': busy }" :disabled="busy">{{ busy ? 'Sending…' : mode === 'change' ? 'Send new time' : 'Send my request' }}</button>
            </div>
          </template>
        </form>
      </div>
    </Loader>
    <!-- 8 Dec 2026: the review popup (stars, comment, photos). Final once sent. -->
    <Teleport to="body"><Transition name="sheet">
      <div class="cd" v-if="rv.open && r && r.canReview" role="dialog" aria-modal="true" aria-labelledby="rvTitle" @click.self="closeReview" @keydown.esc="closeReview">
        <form class="cd-card rv-card" @submit.prevent="sendReview" novalidate>
          <div><div id="rvTitle" class="cd-title">How was the cleaning?</div><p class="soft small" style="margin: 2px 0 0">{{ dayText(r.date) }} · {{ r.slotLabel }}. You can send your review once.</p></div>
          <div class="rv-stars" role="radiogroup" aria-label="Rating">
            <button v-for="n in 5" :key="n" type="button" role="radio" class="star" :class="{ on: n <= (rv.hover || rv.stars) }" :aria-checked="String(rv.stars === n)" :aria-label="n + (n === 1 ? ' star' : ' stars')" :disabled="rv.busy"
              :ref="n === 1 ? 'firstStar' : undefined" @click="rv.stars = n" @mouseenter="rv.hover = n" @mouseleave="rv.hover = 0" v-html="icon('star', 36, 1.6)"></button>
            <span class="soft small rv-word" v-if="rv.stars">{{ STARS[rv.stars] }}</span>
          </div>
          <div class="field" style="margin: 0"><label for="rvText">Tell us more (you can skip this)</label><textarea id="rvText" v-model="rv.comment" maxlength="500" rows="3" :disabled="rv.busy" placeholder="What went well, or what we missed"></textarea></div>
          <div class="field" style="margin: 0"><span class="label">Photos (you can skip this)</span>
            <div class="shots">
              <div v-for="(p, i) in rv.photos" :key="p.url" class="shot"><img :src="p.url" :alt="'Photo ' + (i + 1)" /><button type="button" :disabled="rv.busy" :aria-label="'Remove photo ' + (i + 1)" @click="dropShot(i)" v-html="icon('x', 16, 2.5)"></button></div>
              <label v-if="rv.photos.length < 5" class="shot add" :class="{ disabled: rv.busy }"><span v-html="icon('image', 24)"></span><span>Add</span><input type="file" accept="image/*" multiple hidden :disabled="rv.busy" @change="pickShots" /></label>
            </div>
            <p class="soft small" style="margin: 0">Up to 5 photos.</p>
          </div>
          <div v-if="rv.error" class="err pop" role="alert">{{ rv.error }}</div>
          <div class="cd-act">
            <button type="button" class="btn secondary" :disabled="rv.busy" @click="closeReview">Cancel</button>
            <button class="btn" :class="{ 'is-busy': rv.busy, 'up-bar': rv.busy }" :style="{ '--p': rv.pct / 100 }" :disabled="rv.busy || !rv.stars">{{ rv.busy ? `Sending… ${rv.pct}%` : 'Send review' }}</button>
          </div>
        </form>
      </div>
    </Transition></Teleport>
    <Teleport to="body"><Transition name="sheet"><Viewer v-if="view" :items="view.items" :start="view.start" @close="view = null" /></Transition></Teleport>
    <Teleport to="body"><Transition name="sheet"><ConfirmDialog v-if="ask" title="Cancel this cleaning?" text="Widebed will be told straight away." ok-label="Cancel cleaning" cancel-label="Keep it" busy-label="Cancelling…" :busy="busy" @cancel="ask = false" @confirm="cancel" /></Transition></Teleport>
  </div>
</template>

<script>
import StaySwitcher from '@/components/StaySwitcher.vue';
import { fakeProgress } from '@/lib/progress.js';
import Loader from '@/components/Loader.vue';
import PayMethodSheet from '@/components/PayMethodSheet.vue';
import ConfirmDialog from '@/components/ConfirmDialog.vue';
import Viewer from '@/components/Viewer.vue';
import { tcall, bookingRef } from '@/lib/tenant.js';
import { live } from '@/lib/live.js';
import { keepDraft, takeDraft } from '@/lib/drafts.js';
import { rm, dateTime } from '@/lib/format.js';
import { scene } from '@/lib/tour.js';
import { sampleCleaning } from '@/data/sample-cleaning.js';
import { icon } from '@/lib/icons.js';
import { shrink, within, put } from '@/lib/photo-upload.js';

// Weeks start on Monday, the same as the booking calendar (Dec 2026)
const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOWL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const STATUS = { pending: 'Waiting for Widebed', assigned: 'Accepted', done: 'Done', rejected: 'Not accepted', cancelled: 'Cancelled' };
const addD = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const blank = () => ({ date: '', slotId: '', typeId: '', payMethod: 'cash', phone: '', notes: '' });
const STARS = ['', 'Poor', 'Not great', 'OK', 'Good', 'Excellent'];
// 8 Dec 2026: the review form (stars, comment, photos); folder = the Drive folder the server gave for the photos
const blankReview = () => ({ open: false, stars: 0, hover: 0, comment: '', photos: [], folder: null, busy: false, pct: 0, error: '' });

export default {
  components: { StaySwitcher, Loader, ConfirmDialog, PayMethodSheet, Viewer },
  data() { return { DOW, STARS, rv: blankReview(), view: null, loading: true, error: '', real: null, mode: '', f: blank(), page: 0, step: 0, busy: false, formErr: '', msg: '', ask: false, method: '', acct: 0, abDir: 'ab-next', copied: '', sheet: false, up: { busy: false, pct: 0, error: '', file: null, preview: '' }, rm }; },
  computed: {
    scene: () => scene(),
    demo() { return !!this.scene; },
    // What the page shows: the tenant's cleaning, or the sample one while the tutorial runs
    info() { return this.demo ? sampleCleaning(this.scene) : this.real; },
    // Price for the chosen type: the unit's base price + the type's price (never below RM0)
    chosenType() { return (this.info?.types || []).find(x => x.id === this.f.typeId) || null; },
    total() {
      const base = this.info?.pay?.amount;
      if (base == null) return null;
      const t = (this.info.types || []).find(x => x.id === this.f.typeId);
      return Math.max(0, Math.round((Number(base) + (Number(t?.add) || 0)) * 100) / 100);
    },
    r() { return this.info?.request || null; },
    // { date: { slotId: free } } and the days with at least one free session
    free() { return Object.fromEntries((this.info?.days || []).map(x => [x.date, x.slots])); },
    pickable() { return (this.info?.days || []).filter(x => Object.keys(x.slots).some(s => this.freeOf(x.date, s) > 0)).map(x => x.date); },
    months() { const d = this.info?.days || []; if (!d.length) return []; const out = []; for (let m = d[0].date.slice(0, 7); m <= d[d.length - 1].date.slice(0, 7); m = addD(m + '-28', 7).slice(0, 7)) out.push(m); return out; },
    monthTitle() { const m = this.months[this.page]; return m ? `${MONTH[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : ''; },
    cells() {
      const m = this.months[this.page]; if (!m) return [];
      const start = m + '-01', out = Array((new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7).fill(null), ok = new Set(this.pickable);
      for (let d = start; d.slice(0, 7) === m; d = addD(d, 1)) out.push({ d, ok: ok.has(d) });
      return out;
    },
    // Dec 2026: one question per screen. New request: day, time, type (only when there is a choice), check and send. Change: day, time, send.
    steps() { return this.mode === 'change' ? ['day', 'time', 'confirm'] : ['day', 'time', ...((this.info?.types || []).length > 1 ? ['type'] : []), 'confirm']; },
    cur() { return this.steps[Math.min(this.step, this.steps.length - 1)]; },
    canNext() { return this.cur === 'day' ? !!this.f.date : this.cur === 'time' ? !!this.f.slotId : this.cur === 'type' ? !!this.f.typeId : true; },
    slotOf() { return (this.info?.slots || []).find(s => s.id === this.f.slotId) || null; },
    // Where the request is: asked -> confirmed -> (paid by QR or bank transfer) -> cleaning day
    progress() {
      const r = this.r; if (!r) return [];
      const qr = r.payMethod === 'qr' || r.payMethod === 'bank', st = r.status, acc = st === 'assigned' || st === 'done';
      const way = r.payMethod === 'bank' ? 'bank transfer' : 'QR';
      const out = [{ label: 'You asked for a cleaning', state: 'done' }, { label: acc ? 'Widebed accepted it' : 'Widebed confirms it', state: acc ? 'done' : 'now' }];
      if (qr) out.push({ label: r.paid ? `Paid by ${way}` : r.needsPay ? 'Pay' : `Pay by ${way}`, state: r.paid ? 'done' : acc ? 'now' : '' });
      out.push({ label: st === 'done' ? 'Cleaned' : `We clean on ${this.dayText(r.date).split(',')[0]}`, state: st === 'done' ? 'done' : acc && (!qr || r.paid) ? 'now' : '' });
      return out;
    },
    // 7 Dec 2026: the ways in the phone popup
    payOptions() { return [{ id: 'cash', label: 'Cash', sub: "Pay the housekeeper after the cleaning", icon: 'cash' }, { id: 'qr', label: 'QR', sub: "Scan with your bank or e-wallet app", icon: 'qr', disabled: !this.canQr }, { id: 'bank', label: 'Bank transfer', sub: "Transfer to Widebed's bank account", icon: 'pay', disabled: !this.canBank }]; },
    qrExt() { return /^data:image\/jpe?g/.test(this.info?.pay?.qr || '') ? '.jpg' : '.png'; },
    // 7 Dec 2026: paying after it is accepted, by QR or bank transfer (the branch's accounts, same as Utility bills)
    canQr() { return !!this.info?.pay?.qr; },
    canBank() { return !!this.info?.pay?.accounts?.length; },
    accounts() { return this.info?.pay?.accounts || []; },
    bankAcct() { return this.accounts[this.acct] || this.accounts[0] || {}; },
    payee() { return this.method === 'bank' ? this.bankAcct.accountName || this.info?.pay?.accountName || '' : this.info?.pay?.accountName || ''; },
    amountText() { return (Number(this.r?.amount) || 0).toFixed(2); },
    ref() { return bookingRef(); }
  },
  // The account box slides the way the picked tile is (a later bank from the right, an earlier one from the left)
  watch: {
    scene: { immediate: true, handler(now, before) { if (now) this.showScene(now); else if (before) this.endScene(); } },
    acct(n, o) { this.abDir = n >= o ? 'ab-next' : 'ab-prev'; },
    // The cleaning can no longer be reviewed (sent from another device, or a new request): the popup closes
    'r.canReview'(ok) { if (!ok && this.rv.open) { this.rv.busy = false; this.closeReview(); } }

  },
  mounted() {
    // The choices and the step are kept over a reload (lib/drafts.js). The payment screenshot is not.
    this.dropDraft = keepDraft('cleaning', () => (!this.demo && this.mode && !this.busy && this.f.date ? { mode: this.mode, step: this.step, f: { ...this.f } } : null), () => this.busy || this.up.busy);
    this.load();
    // Near-live: after every live check (about every 10 s) the cleaning is asked for again quietly (lib/live.js)
    this.$watch(() => live.at, () => this.quiet());
  },
  unmounted() { this.dropDraft?.(); if (this.up.preview) URL.revokeObjectURL(this.up.preview); clearTimeout(this.copyT); this.clearShots(); document.body.style.overflow = ''; },
  methods: {
    dayText(d) { return d ? `${DOWL[new Date(d + 'T00:00:00Z').getUTCDay()]}, ${+d.slice(8, 10)} ${MONTH[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}` : ''; },
    when: dateTime,
    // " (+RM 50.00)" after a type that costs more or less than the base (2 Dec 2026)
    addLabel(t) { const a = Number(t.add) || 0; return a ? ` (${a > 0 ? '+' : '-'}${rm(Math.abs(a))})` : ''; },
    statusText(r) { return r.status === 'assigned' && r.needsPay ? 'Accepted: please pay' : STATUS[r.status] || r.status; },
    chipOf(r) { return r.status === 'done' || (r.status === 'assigned' && !r.needsPay) ? 'green' : r.status === 'pending' || r.needsPay ? 'amber' : ''; },
    payText(r) {
      const a = r.amount != null ? rm(r.amount) + ' · ' : '';
      if (r.payMethod === 'cash') return a + 'Cash after the cleaning';
      const way = r.payMethod === 'bank' ? 'bank transfer' : 'QR';
      if (r.payStatus === 'Rejected') return a + 'Receipt not accepted, please pay again';   // 7 Dec 2026: the reason shows above the payment
      if (!r.paid) return a + (r.payMethod === 'bank' ? 'Bank transfer' : 'QR') + ', after it is accepted';
      return a + (r.payStatus === 'Checked' ? 'Paid by ' + way : 'Paid by ' + way + ', being checked');
    },
    // 2 Dec 2026: when changing, the cleaning's own day and time can't be picked again (rejected ones may pick it)
    isCurrent(d, s) { const r = this.r; return this.mode === 'change' && !!r && ['pending', 'assigned'].includes(r.status) && r.date === d && r.slotId === s; },
    freeOf(d, s) { return this.isCurrent(d, s) ? 0 : this.free[d]?.[s] || 0; },
    pickDay(d) { this.f.date = d; if (!(this.freeOf(d, this.f.slotId) > 0)) this.f.slotId = ''; },
    // The tutorial fills in the form and opens each step's screen itself, so Next and Back both work
    showScene(name) {
      Object.assign(this, { formErr: '', msg: '', ask: false, sheet: false, mode: '', step: 0, page: 0, acct: 0, method: name === 'pay' ? 'qr' : '' });
      this.rv = blankReview(); this.f = blank();
      if (!['day', 'time', 'type', 'send'].includes(name)) return;
      this.mode = 'new';
      this.f = { ...blank(), date: this.pickable[0], slotId: 'am', typeId: 'std' };
      this.page = this.months.indexOf(this.f.date.slice(0, 7));
      this.step = this.steps.indexOf(name === 'send' ? 'confirm' : name);
    },
    // Back to the tenant's own cleaning
    endScene() {
      Object.assign(this, { mode: '', step: 0, page: 0, acct: 0, method: '', f: blank() });
      if (this.real) this.apply(this.real);
    },
    holdLinks(e) { if (this.demo && e.target.closest('a')) e.preventDefault(); },
    apply(info) {
      this.real = info;
      if (this.demo) return;               // the sample is on screen: leave it as it is
      // The booking steps open only after Book a cleaning (and stay open over a quiet refresh)
      this.mode = info.enabled && info.canNew && this.mode === 'new' ? 'new' : '';
      this.f = blank(); this.page = 0; this.step = 0;
      if (info.types?.length === 1) this.f.typeId = info.types[0].id;
      // Paying: start on the way they chose when asking (or the other one if that is not set up); keep a valid bank pick
      const want = info.request?.payMethod;
      if (!info.request?.needsPay) this.method = '';
      else if (!this.method || (this.method !== 'cash' && !(this.method === 'qr' ? this.canQr : this.canBank))) this.method = want === 'bank' && this.canBank ? 'bank' : want === 'qr' && this.canQr ? 'qr' : this.canQr ? 'qr' : this.canBank ? 'bank' : 'cash';
      if (this.acct >= this.accounts.length) this.acct = 0;
    },
    async load() {
      this.loading = true; this.error = '';
      try { this.apply(await tcall('cleaning')); if (!this.demo) this.putBack(takeDraft('cleaning')); }
      catch (e) { if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); this.error = e.message; }
      finally { this.loading = false; }
    },
    // A saved draft is checked against what is free now; anything no longer possible goes back to that step
    putBack(d) {
      if (!d?.f || !this.info.enabled) return;
      if (d.mode === 'change' ? !this.r?.canChange : !this.info.canNew) return;
      this.mode = d.mode === 'change' ? 'change' : 'new';
      const f = { ...blank(), ...this.f, ...d.f };
      if (!this.pickable.includes(f.date)) { f.date = ''; f.slotId = ''; }
      else if (!(this.freeOf(f.date, f.slotId) > 0)) f.slotId = '';
      if (!(this.info.types || []).some(t => t.id === f.typeId)) f.typeId = this.info.types?.length === 1 ? this.info.types[0].id : '';
      if ((f.payMethod === 'qr' && !this.info.pay?.qrOk) || (f.payMethod === 'bank' && !this.info.pay?.bankOk)) f.payMethod = 'cash';
      this.f = f;
      const missing = this.steps.findIndex(s => (s === 'day' && !f.date) || (s === 'time' && !f.slotId) || (s === 'type' && !f.typeId));
      this.step = Math.max(0, Math.min(Number(d.step) || 0, this.steps.length - 1, missing < 0 ? Infinity : missing));
      this.page = Math.max(0, this.months.indexOf(f.date.slice(0, 7)));
      if (d.f.date && (!f.date || !f.slotId)) this.formErr = 'The time you picked is no longer free. Please choose again.';
    },
    // A quiet refresh never takes away what the tenant is doing: while they pick a day, time or type, pay or confirm a cancel,
    // only the data under the form changes (free days, status), and a day or time that was just taken is cleared with a note.
    // Otherwise the page redraws as on opening.
    async quiet() {
      if (this.loading || this.busy || this.up.busy || !this.real) return;
      try {
        const info = await tcall('cleaning');
        if (JSON.stringify(info) === JSON.stringify(this.real)) return;
        if (this.demo) return this.apply(info);
        const doing = this.ask || this.up.file || this.rv.open || this.rv.busy || (this.mode && (this.step > 0 || this.f.date || this.f.slotId || this.mode === 'change'));
        if (!doing) return this.apply(info);
        this.real = info;
        if (this.mode && this.f.date && !this.pickable.includes(this.f.date)) { this.f.date = ''; this.f.slotId = ''; this.step = 0; this.formErr = 'The day you picked was just taken. Please choose another.'; }
        else if (this.mode && this.f.slotId && !(this.freeOf(this.f.date, this.f.slotId) > 0)) { this.f.slotId = ''; this.step = Math.min(this.step, this.steps.indexOf('time')); this.formErr = 'The time you picked was just taken. Please choose another.'; }
      } catch { /* signed out or offline: the next full load handles it */ }
    },
    startChange() { if (this.demo) return; this.f = blank(); this.page = 0; this.step = 0; this.formErr = ''; this.msg = ''; this.mode = 'change'; },
    next() { this.formErr = ''; if (this.canNext) { this.step = Math.min(this.step + 1, this.steps.length - 1); window.scrollTo({ top: 0, behavior: 'smooth' }); } },
    prev() { if (this.demo) return; this.formErr = ''; if (this.step > 0) this.step--; else { this.mode = ''; window.scrollTo({ top: 0, behavior: 'smooth' }); } },
    startNew() {
      if (this.demo) return;
      this.f = blank(); if (this.info.types?.length === 1) this.f.typeId = this.info.types[0].id;
      this.page = 0; this.step = 0; this.formErr = ''; this.msg = ''; this.mode = 'new';
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    icon,
    // 7 Dec 2026: the phone payment-method popup
    wayName(m) { return { cash: 'Cash', qr: 'QR', bank: 'Bank transfer' }[m] || ''; },
    wayIcon(m) { return { cash: 'cash', qr: 'qr', bank: 'pay' }[m] || 'pay'; },
    // Picked in the popup: the box under it changes while the popup still covers the page, then the page shows the method row
    // near the top with the new box under it (only moves if the row is not already there)
    pickWay(id) {
      this.sheet = false;
      if (id === this.method) return;
      this.method = id;
      this.$nextTick(() => {
        const el = this.$refs.mWay; if (!el) return;
        const top = el.getBoundingClientRect().top;
        if (top >= 60 && top <= window.innerHeight * 0.4) return;
        const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: Math.max(0, window.scrollY + top - 80), behavior: reduce ? 'auto' : 'smooth' });
      });
    },
    async run(action, body, done) {
      this.busy = true; this.formErr = ''; this.msg = '';
      try { this.apply(await tcall(action, body)); this.msg = done; window.scrollTo({ top: 0, behavior: 'smooth' }); return true; }
      catch (e) {
        if (e.signedOut) { this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } }); return false; }
        this.formErr = e.message; if (e.status === 409) this.load();
        return false;
      } finally { this.busy = false; }
    },
    send() {
      if (this.demo) return;
      const f = this.f;
      if (!f.date) return (this.formErr = 'Please choose a day.');
      if (!f.slotId) return (this.formErr = 'Please choose a time.');
      if (this.mode === 'change') return this.run('cleaningChange', { date: f.date, slotId: f.slotId }, 'New time sent. Widebed will confirm it.');
      if (!f.typeId) return (this.formErr = 'Please choose the type of cleaning.');
      if (!f.payMethod) return (this.formErr = 'Please choose how you will pay.');
      return this.run('cleaningRequest', { ...f }, 'Cleaning requested. Widebed will confirm it soon.');
    },
    // ---------- the review (8 Dec 2026) ----------
    // The review's photos on top of the page (components/Viewer.vue)
    showPhoto(i) {
      const list = this.r?.review?.photos || [];
      this.view = { items: list.map((f, n) => ({ name: 'Photo ' + (n + 1), mimeType: 'image/jpeg', url: f.url + '&w=1600', download: f.url + '&dl=1' })), start: i };
    },
    // The popup keeps what was typed if it is closed and opened again (until the page is left or the review is sent)
    openReview() { if (this.demo) return; this.rv.open = true; this.rv.error = ''; document.body.style.overflow = 'hidden'; this.$nextTick(() => { const b = this.$refs.firstStar; (Array.isArray(b) ? b[0] : b)?.focus?.(); }); },
    closeReview() { if (this.rv.busy) return; this.rv.open = false; this.rv.hover = 0; document.body.style.overflow = ''; },
    clearShots() { this.rv.photos.forEach(p => URL.revokeObjectURL(p.url)); this.rv.photos = []; this.rv.folder = null; },
    pickShots(e) {
      const files = [...(e.target.files || [])]; e.target.value = '';
      this.rv.error = '';
      for (const file of files) {
        if (!file.type.startsWith('image/')) { this.rv.error = 'Photos only, please.'; continue; }
        if (this.rv.photos.length >= 5) { this.rv.error = 'Up to 5 photos.'; break; }
        this.rv.photos.push({ file, url: URL.createObjectURL(file), sent: false });
      }
    },
    // Taking off a photo that already reached Drive (a send that failed half way): start a new folder, so it is left out
    dropShot(i) {
      const [p] = this.rv.photos.splice(i, 1);
      URL.revokeObjectURL(p.url);
      if (p.sent) { this.rv.folder = null; this.rv.photos.forEach(x => (x.sent = false)); }
    },
    async sendReview() {
      const rv = this.rv;
      if (rv.busy) return;
      if (!rv.stars) return (rv.error = 'Please pick 1 to 5 stars.');
      rv.busy = true; rv.error = ''; this.msg = '';
      const bar = fakeProgress(n => (rv.pct = n));
      try {
        // One photo at a time, straight to Drive; the ones already sent are not sent again on a retry
        for (const p of rv.photos) {
          if (p.sent) continue;
          const file = await within(20000, 'Preparing the photo', shrink(p.file));
          const s = await within(45000, 'Opening Drive', tcall('cleaningReviewPhoto', { name: file.name, mimeType: file.type, size: file.size, ...rv.folder }));
          await put(s.uploadUrl, file);
          rv.folder = { month: s.month, sig: s.sig };
          p.sent = true;
        }
        const info = await tcall('cleaningReview', { stars: rv.stars, comment: rv.comment, ...(rv.photos.length ? rv.folder : null) });
        await bar.done();
        this.clearShots(); this.rv = blankReview(); document.body.style.overflow = '';
        this.apply(info);
        this.msg = 'Thank you for your review.';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        rv.error = e.message; if (e.status === 409) this.load();
      } finally { bar.stop(); rv.busy = false; }
    },
    async cancel() { if (this.demo) return; await this.run('cleaningCancel', {}, 'Cleaning cancelled.'); this.ask = false; },
    // Keep the picked screenshot (with a preview) until Confirm payment
    pickSlip(e) {
      const file = e.target.files?.[0]; e.target.value = '';
      const u = this.up; if (!file) return;
      u.error = '';
      if (!/^image\//.test(file.type) && file.type !== 'application/pdf') return (u.error = 'Choose a picture or PDF of your payment.');
      if (file.size > 10 * 1024 * 1024) return (u.error = 'That file is too big (10 MB at most).');
      if (u.preview) URL.revokeObjectURL(u.preview);
      u.file = file; u.preview = /^image\//.test(file.type) ? URL.createObjectURL(file) : '';
    },
    // 514422433606 -> 5144 2243 3606 (only plain digits; Copy still copies the number as it is)
    spaced(n) { const s = String(n || ''); return /^\d+$/.test(s) ? s.replace(/(\d{4})(?=\d)/g, '$1 ') : s; },
    // The bank's first letters, shown when it has no logo: Maybank Berhad -> MB
    initials(s) { return String(s || '').replace(/\b(berhad|bhd|bank)\b/gi, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'B'; },
    async copy(text, which) {
      try { await navigator.clipboard.writeText(text); this.copied = which; clearTimeout(this.copyT); this.copyT = setTimeout(() => { this.copied = ''; }, 1800); }
      catch { /* no clipboard: they can still read it */ }
    },
    // 7 Dec 2026: an accepted cleaning not paid yet switches to cash (api/_cleaning.js cleaningCash)
    async payCash() {
      if (this.busy || this.up.busy || this.demo) return;
      this.busy = true; this.up.error = ''; this.msg = '';
      try {
        this.apply(await tcall('cleaningCash', {}));
        if (this.up.preview) URL.revokeObjectURL(this.up.preview);
        this.up.file = null; this.up.preview = '';
        this.msg = 'Done. Please pay the housekeeper in cash after the cleaning.';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (e) {
        if (e.signedOut) return this.$router.replace({ path: '/t/login', query: { note: e.code || 'signin' } });
        this.up.error = e.message; if (e.status === 409) this.load();
      } finally { this.busy = false; }
    },
    // Receipt (QR or bank transfer) straight to Drive (the server opens the upload), then the payment is recorded
    async confirmPay() {
      const u = this.up, file = u.file; if (!file || u.busy || this.demo) return;
      const method = this.method, account = this.acct;
      if (!method) return (u.error = 'Choose how you paid: QR or bank transfer.');
      u.error = ''; u.busy = true;
      const bar = fakeProgress(n => (u.pct = n));
      try {
        const s = await tcall('cleaningSlip', { name: file.name, mimeType: file.type, size: file.size });
        await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest();
          x.open('PUT', s.uploadUrl);
          x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error('The upload failed. Please try again.')));
          x.onerror = () => reject(new Error('The upload failed. Check your connection and try again.'));
          x.send(file);
        });
        const info = await tcall('cleaningPaid', { method, account, payId: s.payId, month: s.month, sig: s.sig });
        await bar.done();
        this.apply(info);
        if (u.preview) URL.revokeObjectURL(u.preview);
        u.file = null; u.preview = '';
        this.msg = 'Payment received. Our team will check it.';
      } catch (err) {
        if (err.signedOut) return this.$router.replace({ path: '/t/login', query: { note: err.code || 'signin' } });
        u.error = err.message;
      } finally { bar.stop(); u.busy = false; }
    }
  }
};
</script>

<style scoped>
.hsteps { grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 0; padding: 4px 0; }
.hsteps .step { position: relative; flex-direction: column; gap: 8px; text-align: center; font-size: 14px; line-height: 1.3; }
.hsteps .step i { position: relative; z-index: 1; }
/* the line from one circle to the next; coloured once that step is done */
.hsteps .step:not(:last-child)::after { content: ''; position: absolute; top: 13.5px; left: calc(50% + 21px); right: calc(-50% + 21px); height: 3px; border-radius: 3px; background: #f1ece9; }
.hsteps .step.done:not(:last-child)::after { background: var(--brand); }
@media (max-width: 480px) { .hsteps .step { font-size: 12.5px; } }
/* 8 Dec 2026: the review after a Done cleaning */
.rv { display: grid; gap: 14px; padding-top: 14px; border-top: 1px solid var(--line-2); }
.rv-stars { display: flex; align-items: center; gap: 4px; }
.rv-ask .btn, .book-btn { gap: 8px; }
.empty-cl { display: grid; justify-items: center; gap: 6px; text-align: center; padding-top: 26px; padding-bottom: 26px; }
.empty-cl b { font-size: 17px; }
.empty-cl p { margin: 0; max-width: 320px; }
.rv-card .rv-stars { margin: 2px 0; }
.rv-stars .star { display: inline-grid; place-items: center; padding: 2px; border: 0; background: none; color: #d6cfca; cursor: pointer; transition: transform .15s ease, color .15s ease; -webkit-tap-highlight-color: transparent; }
.rv-stars .star.on { color: #f2a93b; }
.rv-stars .star.on :deep(svg) { fill: currentColor; }
.rv-stars button.star:active:not(:disabled) { transform: scale(.88); }
.rv-stars.sm .star { padding: 0; cursor: default; }
.rv-word { margin-left: 8px; font-weight: 600; }
.rv-text { margin: 0; font-size: 15.5px; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
/* 8 Dec 2026 (mockup A): the sent review */
.rv-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.rv-head b { font-size: 16px; }
.rv-quote { display: grid; gap: 12px; padding: 14px 16px; border-radius: 14px; background: var(--bg, #faf6f3); }
.rv-rate { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rv-pill { padding: 2px 10px; border-radius: 20px; background: #fff1e0; color: #8a5410; font-size: 13px; font-weight: 600; }
.rv-pics { display: flex; flex-wrap: wrap; gap: 10px; }
.rv-pic { width: 84px; height: 84px; padding: 0; border: 0; border-radius: 12px; overflow: hidden; background: var(--tint); cursor: zoom-in; transition: transform .15s ease; }
.rv-pic img { width: 100%; height: 100%; object-fit: cover; display: block; }
.rv-pic:active { transform: scale(.96); }
.rv-pic:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .rv-pic { transition: none; } }
/* Same photo tiles as Issues.vue. KEEP IN STEP. */
.shots { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 8px; }
.shot { position: relative; width: 84px; height: 84px; border-radius: 14px; overflow: hidden; }
.shot img { width: 100%; height: 100%; object-fit: cover; }
.shot button { position: absolute; top: 4px; right: 4px; width: 28px; height: 28px; border: 0; border-radius: 50%; background: rgba(31,35,40,.72); color: #fff; display: flex; align-items: center; justify-content: center; cursor: pointer; }
.shot.add { margin: 0; display: grid; place-content: center; justify-items: center; gap: 4px; background: var(--tint); color: var(--accent-ink); font-size: 13px; cursor: pointer; }
.shot.add.disabled { opacity: .5; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .rv-stars .star { transition: none; } }
.qr-steps { text-align: left; margin: 0; padding-left: 22px; font-size: 14.5px; display: grid; gap: 4px; width: 100%; }
.upload.disabled { opacity: .5; pointer-events: none; }
.choice > span:nth-child(2) { display: grid; gap: 2px; }
/* 7 Dec 2026: the payment side, same as Utility bills (Bills.vue). KEEP IN STEP with Bills.vue. */
.paybox { display: grid; gap: 16px; justify-items: center; text-align: center; }
.bank { width: 100%; text-align: left; }
.accts { display: grid; gap: 8px; margin-bottom: 12px; }
.accts > p { margin: 0; }
.acct-pick { padding: 10px 14px; }
.acct-pick b, .acct-pick .small { display: block; }
.acct { display: inline-flex; align-items: center; gap: 8px; }
.blogo { flex: none; width: 44px; height: 44px; padding: 0; box-sizing: border-box; border-radius: 9px; border: 1px solid var(--line, #e5e7eb); background: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden; margin-right: 10px; }
.blogo img { display: block; max-width: 100%; max-height: 100%; width: auto; height: auto; object-fit: contain; }
.blogo.none { background: #f3f4f6; color: #4b5563; font-size: 12px; font-weight: 700; }
.blogo-sm { width: 22px; height: 22px; object-fit: contain; border-radius: 5px; }
.cp { display: inline-grid; place-items: center; width: 32px; height: 32px; margin: -6px -6px -6px 0; border: 0; border-radius: 10px; background: none; color: var(--accent-ink); cursor: pointer; transition: background .15s, color .15s; }
.cp:hover { background: var(--tint-2); }
.cp.done { color: var(--ok); }
@keyframes bank-pop { 0% { transform: scale(1); } 45% { transform: scale(1.12); } 100% { transform: scale(1); } }
/* 7 Dec 2026: the payment choices (when asking: Cash / QR / Bank transfer; when paying: QR / Bank transfer; the desktop account
   list). Pressing sinks it a little, the ring and tint ease in, the tick pops in with its check, the icon gives a small bounce.
   KEEP IN STEP with Bills.vue. */
.ways .choice, .pay-ways .choice, .acct-pick { transition: box-shadow .25s ease, background .25s ease, transform .15s ease; -webkit-tap-highlight-color: transparent; }
.ways .choice:active:not(:disabled), .pay-ways .choice:active:not(:disabled), .acct-pick:active:not(:disabled) { transform: scale(.985); }
.ways .choice .tick, .pay-ways .choice .tick, .acct-pick .tick { transition: background .2s ease, box-shadow .2s ease; }
.ways .choice.on .tick, .pay-ways .choice.on .tick, .acct-pick.on .tick { animation: way-tick .38s cubic-bezier(.3, 1.6, .5, 1); }
.ways .choice.on .tick :deep(svg), .pay-ways .choice.on .tick :deep(svg), .acct-pick.on .tick :deep(svg) { animation: way-check .3s .08s ease-out both; }
.ways .choice.on .bubble, .pay-ways .choice.on .bubble { animation: bank-pop .35s cubic-bezier(.3, 1.5, .5, 1); }
@keyframes way-tick { 0% { transform: scale(.5); } 60% { transform: scale(1.15); } 100% { transform: scale(1); } }
@keyframes way-check { from { opacity: 0; transform: scale(.4) rotate(-20deg); } to { opacity: 1; transform: none; } }
.paybox { animation: pay-in .2s ease; }
@keyframes pay-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .ways .choice, .pay-ways .choice, .acct-pick, .ways .choice .tick, .pay-ways .choice .tick, .acct-pick .tick { transition: none; }
  .ways .choice:active:not(:disabled), .pay-ways .choice:active:not(:disabled), .acct-pick:active:not(:disabled) { transform: none; }
  .ways .choice.on .tick, .pay-ways .choice.on .tick, .acct-pick.on .tick, .ways .choice.on .tick :deep(svg), .pay-ways .choice.on .tick :deep(svg), .acct-pick.on .tick :deep(svg), .ways .choice.on .bubble, .pay-ways .choice.on .bubble { animation: none; }
  .paybox { animation: none; }
}
@media (prefers-reduced-motion: reduce) { .bank-tile, .acct-big { transition: none; } .bank-tile:active:not(:disabled) { transform: none; } .bank-tile.on .blogo { animation: none; } .ab-next-enter-active, .ab-next-leave-active, .ab-prev-enter-active, .ab-prev-leave-active { transition: none; } }
.m-banks, .acct-big { display: none; }
@media (max-width: 640px) {
  .d-only { display: none !important; }
  /* 7 Dec 2026 (Khairul): phones show the ways as one-line cards (icon, name), with a radio dot on the right for the picked one */
  .ways { display: grid; gap: 8px !important; }
  .ways .choice { gap: 12px; padding: 12px 14px !important; min-height: 52px; border-radius: 14px; }
  .ways .choice .soft { display: none; }
  .ways .choice .bubble { width: 32px; height: 32px; }
  .ways .choice b { font-size: 15.5px; }
  .ways .choice .tick { width: 22px; height: 22px; }
  .ways .choice .tick :deep(svg) { display: none; }
  .ways .choice.on .tick::after { content: ''; width: 9px; height: 9px; border-radius: 50%; background: #fff; animation: way-tick .3s cubic-bezier(.3, 1.6, .5, 1); }
  .m-banks { display: grid; gap: 10px; }
  .bank-tiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .bank-tile { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 14px 8px; border: 0; border-radius: 18px; background: #fff; box-shadow: 0 0 0 1.5px #eee3dd; color: var(--ink); font: inherit; font-size: 14px; text-align: center; cursor: pointer; }
  .bank-tile.on { background: #fff1ec; box-shadow: 0 0 0 2px var(--accent, #e8603c); }
  .bank-tile .blogo { margin-right: 0; }
  .bank-tile:last-child:nth-child(odd) { grid-column: 1 / -1; flex-direction: row; justify-content: center; gap: 14px; }
  .blogo.big { width: 52px; height: 52px; border-radius: 13px; }
  .acct-big { display: grid; gap: 4px; width: 100%; box-sizing: border-box; padding: 14px; border-radius: 14px; background: #faf6f3; text-align: left; margin-bottom: 6px; overflow: hidden; transition: background .25s; }
  .ab-k { font-size: 12px; color: var(--soft, #5f6670); text-transform: uppercase; letter-spacing: .06em; }
  .ab-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .ab-row b { font-size: 22px; font-weight: 800; letter-spacing: .03em; overflow-wrap: anywhere; }
  .ab-copy { flex: none; height: 42px; padding: 0 16px; border: 0; border-radius: 11px; background: var(--accent, #e8603c); color: #fff; font: inherit; font-weight: 700; cursor: pointer; }
  .ab-copy.done { background: #2f8f5b; }
  .ab-name { font-size: 14px; color: #3d434b; }
  .ab-in { display: grid; gap: 4px; }
  .bank-tile { transition: box-shadow .2s, background .2s, transform .15s; -webkit-tap-highlight-color: transparent; }
  .bank-tile:active:not(:disabled) { transform: scale(.96); }
  .bank-tile.on .blogo { animation: bank-pop .35s cubic-bezier(.3, 1.5, .5, 1); }
  .ab-next-enter-active, .ab-next-leave-active, .ab-prev-enter-active, .ab-prev-leave-active { transition: opacity .16s ease, transform .16s ease; }
  .ab-next-enter-from, .ab-prev-leave-to { opacity: 0; transform: translateX(18px); }
  .ab-next-leave-to, .ab-prev-enter-from { opacity: 0; transform: translateX(-18px); }
}
/* 7 Dec 2026: the way picked, as one row that opens the payment-method popup (every screen size) */
  .m-way { display: grid; gap: 10px; }
  .m-way-btn { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px 14px; min-height: 56px; border: 0; border-radius: 14px; background: #fff; box-shadow: 0 0 0 1.5px #eee3dd; color: var(--ink); font: inherit; text-align: left; cursor: pointer; transition: transform .15s; -webkit-tap-highlight-color: transparent; }
  .m-way-btn:active:not(:disabled) { transform: scale(.985); }
  .m-way-btn:disabled { opacity: .5; cursor: default; }
  .m-way-txt { flex: 1; min-width: 0; display: grid; gap: 1px; }
  .m-way-txt small { font-size: 12.5px; color: var(--mute); }
  .m-way-txt b { font-size: 15.5px; }
  .m-way-ch { display: inline-flex; align-items: center; gap: 2px; font-size: 14px; font-weight: 700; color: var(--accent-ink); }
</style>
