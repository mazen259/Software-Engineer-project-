const el = id => document.getElementById(id);
const cairoClock = new Intl.DateTimeFormat('en-GB', {timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
function cairoNow() {
  return Object.fromEntries(cairoClock.formatToParts(new Date()).map(part => [part.type,part.value]));
}
function dateKey(offset) {
  const d = dayDate(offset);
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
let slotRequest = 0;
async function refreshSlots() {
  const request = ++slotRequest;
  const date = dateKey(state.dayOffset);
  el('slotGrid').textContent = 'Loading available hours…';
  state.slot = null;
  renderSummary();
  const {data,error} = await db.rpc('taken_slots',{p_field:state.fieldId,p_date:date});
  if (request !== slotRequest || current !== 'booking') return;
  if (error) { el('slotGrid').textContent = 'Could not load availability. Select the day to retry.'; return; }
  state.takenHours = data;
  renderSlots();
}
function bookingView(row) {
  const f = fieldById(row.field_id);
  return {ref:row.id, fieldName:f.name, area:f.area, img:f.img, name:row.player, total:row.total,
    dateLabel:row.play_date, timeLabel:fmtHour(row.slot)+' – '+fmtHour(row.slot+1),
    payLabel:'Cash at the field', status:row.status};
}
async function loadBookings() {
  const owner = state.user?.id;
  if (!owner) return;
  el('bookingList').textContent='Loading bookings…';
  el('noBookings').style.display='none';
  const {data,error} = await db.from('bookings').select('*').eq('user_id',owner).order('created_at',{ascending:false});
  if (owner !== state.user?.id) return;
  if (error) { el('bookingList').textContent='Could not load bookings. Reopen My bookings to retry.'; return; }
  state.bookings=data.map(bookingView);
  renderBookings();
}
el('payNow').onclick = async function () {
  const d = state.draft;
  if (!d || this.disabled) return;
  const owner=state.user?.id;
  this.disabled=true;
  try {
    const {data,error}=await db.from('bookings').insert({field_id:d.fieldId,play_date:d.playDate,
      slot:d.slot,player:d.name,phone:d.phone,notes:d.notes}).select().single();
    if (owner !== state.user?.id) return;
    if (error) {
      toast(error.code==='23505' ? 'That hour has already been booked. Choose another.' : 'Could not confirm. Check My bookings before retrying.');
      go('booking'); return;
    }
    state.lastBooking=bookingView(data);
    state.draft=null;
    go('confirmation');
  } finally { this.disabled=false; }
};
el('bookingList').onclick=async function(event) {
  const button=event.target.closest('[data-cancel]');
  if (!button) return;
  const booking=state.bookings[Number(button.dataset.cancel)];
  button.disabled=true;
  const {error,data}=await db.from('bookings').update({status:'cancelled'}).eq('id',booking.ref).select('id');
  toast(!error && data.length ? 'Booking cancelled.' : 'Could not cancel. Cancellation closes 6 hours before kickoff.');
  await loadBookings();
};
function syncUser(user) {
  if ((user?.id || null) === (state.user?.id || null)) return;
  state.user=null; state.bookings=[]; state.lastBooking=null; state.draft=null;
  ['bName','bPhone','bNotes'].forEach(id => el(id).value='');
  el('bookingList').replaceChildren();
  if (user) {
    setUser(String(user.user_metadata?.name || user.email || 'Player'), String(user.user_metadata?.role || 'Player'));
    state.user.id=user.id;
  } else {
    el('whoLabel').textContent='';
    el('authButtons').style.display='';
    el('logoutBtn').style.display='none';
    go('home');
  }
}
db.auth.onAuthStateChange((_event,session)=>syncUser(session?.user));
el('logoutBtn').onclick=async () => { const {error}=await db.auth.signOut(); if(error) toast(error.message); };
for (const register of [false,true]) {
  const form=el(register?'registerForm':'loginForm');
  form.onsubmit=async event=>{
    event.preventDefault();
    if (!form.reportValidity()) return;
    const email=el(register?'regEmail':'loginEmail').value.trim();
    const password=el(register?'regPass':'loginPass').value;
    const result=register ? await db.auth.signUp({email,password,options:{data:{
      name:el('regName').value.trim(),role:el('regRole').value,phone:el('regPhone').value.trim()
    }}}) : await db.auth.signInWithPassword({email,password});
    if(result.error) { toast(result.error.message); return; }
    form.reset();
    if(result.data.session) { syncUser(result.data.user); go(state.fieldId?'booking':'search'); }
    else { toast('Check your email to confirm your account.'); go('login'); }
  };
}
