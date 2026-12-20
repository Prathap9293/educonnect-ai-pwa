// AcharyaVana AI live workflows. All writes use database RPCs.
(() => {
 const el = id => document.getElementById(id);
 const node = (tag, text) => { const n = document.createElement(tag); if(text !== undefined) n.textContent = text; return n; };
 const fmt = t => new Date(t).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
 const call = async (name,args) => { const {data,error} = await supabaseClient.rpc(name,args); if(error) throw error; return data; };
 const msg = (target,e) => { target.textContent = e.message || String(e); };
 const button = (label, action) => { const b=node('button',label); b.type='button'; b.className='secondary-btn'; b.onclick=async()=>{ b.disabled=true; try {await action();} catch(e){showToast(e.message || 'Action failed');} finally {b.disabled=false;} }; return b; };
 const section = node('section'); section.className='teacher-panel'; section.hidden=true;
 const heading=node('h2','Admin approval dashboard'); section.append(heading);
 const adminList=node('div'); section.append(adminList); el('profileSection').append(section);
 const slots=node('section'); slots.className='teacher-panel'; slots.hidden=true;
 slots.append(node('h2','My availability (IST)'));
 const form=node('form'); const label=node('label','Start time (India, UTC+05:30)'); const input=node('input'); input.type='datetime-local'; input.required=true; input.className='form-control'; label.append(input); form.append(label);
 const submit=node('button','Publish one-hour slot'); submit.className='primary-btn full'; form.append(submit); slots.append(form);
 const slotList=node('div'); slots.append(slotList); el('profileSection').append(slots);
 let uid=null, role=null, approved=false;
 async function loadAdmin(){
   adminList.textContent='Loading…';
   try { const rows=await call('ec_admin_pending'); adminList.replaceChildren();
     if(!rows.length) adminList.textContent='No pending applications.';
     for(const r of rows){const card=node('article'); card.className='booking-row';
       card.append(node('h3',r.full_name),node('p',r.headline || ''),node('p',r.qualifications || ''),node('p',(r.subjects||[]).join(', ')),node('p',r.bio||''));
       for(const decision of [true,false]) card.append(button(decision?'Approve':'Reject',async()=>{await call('ec_review_teacher',{p_teacher:r.user_id,p_approve:decision}); await loadAdmin();}));
       adminList.append(card);
     }
   } catch(e){msg(adminList,e);}
 }
 async function loadSlots(){
   slotList.textContent='Loading…';
   const {data,error}=await supabaseClient.from('teacher_availability').select('id,starts_at,ends_at,is_booked').eq('teacher_id',uid).gte('starts_at',new Date().toISOString()).order('starts_at');
   if(error){msg(slotList,error);return;} slotList.replaceChildren();
   if(!data.length) slotList.textContent='No upcoming slots.';
   for(const s of data){const row=node('p',fmt(s.starts_at)+(s.is_booked?' · Reserved':' · Available')); if(!s.is_booked) row.append(button('Remove',async()=>{await call('ec_remove_slot',{p_slot:s.id});await loadSlots();})); slotList.append(row);}
 }
 form.onsubmit=async e=>{e.preventDefault(); submit.disabled=true; try {await call('ec_add_slot',{p_start:new Date(input.value+'+05:30').toISOString()}); input.value=''; await loadSlots();}catch(err){showToast(err.message);}finally{submit.disabled=false;}};
 async function sync(){
   if(!supabaseClient)return;
   const {data:{user}}=await supabaseClient.auth.getUser();
   section.hidden=true; slots.hidden=true; uid=user?.id || null; role=null; approved=false;
   if(!uid)return;
   const {data:p}=await supabaseClient.from('profiles').select('role').eq('id',uid).maybeSingle(); role=p?.role;
   if(role==='admin'){section.hidden=false; await loadAdmin();}
   if(role==='teacher'){
     const {data:t}=await supabaseClient.from('teacher_profiles').select('verified').eq('user_id',uid).maybeSingle();
     approved=!!t?.verified; slots.hidden=!approved; if(approved) await loadSlots();
   }
 }
 // Refresh after auth changes and when opening the account page.
 if(supabaseClient){supabaseClient.auth.onAuthStateChange(()=>setTimeout(sync,0)); setTimeout(sync,0);}
 el('authOpenBtn').addEventListener('click',()=>setTimeout(sync,500));
 async function liveBookings(){
   const list=el('bookingList'); list.textContent='Loading bookings…';
   if(!supabaseClient){list.textContent='Service unavailable.';return;}
   const {data:{user}}=await supabaseClient.auth.getUser();
   if(!user){list.textContent='Sign in to view bookings.';el('bookingCount').textContent='0';return;}
   const {data,error}=await supabaseClient.from('bookings').select('id,student_id,teacher_id,subject,starts_at,amount_paise,status').or('student_id.eq.'+user.id+',teacher_id.eq.'+user.id).order('starts_at',{ascending:true});
   if(error){msg(list,error);return;} el('bookingCount').textContent=data.length; list.replaceChildren();
   if(!data.length) list.textContent='No bookings yet.';
   for(const b of data){const row=node('article');row.className='booking-row'; row.append(node('p',b.subject+' · '+fmt(b.starts_at)+' · '+b.status+' · ₹'+b.amount_paise/100));
     if(b.status==='pending'){
       const action=async a=>{await call('ec_booking_action',{p_booking:b.id,p_action:a});await liveBookings();};
       if(b.teacher_id===user.id) row.append(button('Accept',()=>action('accepted')),button('Reject',()=>action('rejected')));
       if(b.student_id===user.id) row.append(button('Cancel',()=>action('cancelled')));
     } list.append(row);
   }
 }
 document.querySelector('[data-page="bookings"]').addEventListener('click',()=>setTimeout(liveBookings,0));
 // Slot selection uses real database slots, never local demo bookings.
 async function openSlots(id){
   const tutor=tutorData.find(t=>t.id===id); if(!tutor)return;
   const {data:{user}}=await supabaseClient.auth.getUser(); if(!user){showToast('Sign in as a student to book.');return;}
   const {data,error}=await supabaseClient.from('teacher_availability').select('id,starts_at').eq('teacher_id',id).eq('is_booked',false).gt('starts_at',new Date().toISOString()).order('starts_at');
   if(error) throw error;
   const dialog=node('dialog'); dialog.className='booking-dialog'; const body=node('div'); dialog.append(body);
   body.append(node('h2','Book '+tutor.name));
   if(!data.length) body.append(node('p','No available slots.'));
   const subject=node('select'); subject.className='form-control'; for(const s of tutor.subjects){const o=node('option',s);o.value=s;subject.append(o);} body.append(node('label','Subject'),subject);
   const select=node('select');select.className='form-control';for(const s of data){const o=node('option',fmt(s.starts_at)+' IST');o.value=s.id;select.append(o);}body.append(node('label','Available slot'),select);
   if(data.length) body.append(button('Request booking',async()=>{await call('ec_book',{p_slot:select.value,p_subject:subject.value});dialog.close();showToast('Booking requested.');navigate('bookings');await liveBookings();}));
   body.append(button('Close',async()=>dialog.close())); dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
 }
 // Add live booking controls after each directory render.
 const grid=el('tutorGrid');
 const enhance=()=>{grid.querySelectorAll('.tutor-card').forEach((card,i)=>{
   const id=card.querySelector('.book-btn')?.dataset.tutorId;
   const tutor=tutorData.find(t=>t.id===id);
   const b=card.querySelector('.book-btn');if(!tutor||!b||b.dataset.live)return;
   b.dataset.live='1';b.disabled=false;b.textContent='View slots';b.onclick=()=>openSlots(tutor.id).catch(e=>showToast(e.message));
 });};
 new MutationObserver(enhance).observe(grid,{childList:true}); enhance();
})();
